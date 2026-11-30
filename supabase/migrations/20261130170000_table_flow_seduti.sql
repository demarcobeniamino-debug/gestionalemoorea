-- Table Flow ↔ cassa, tavoli occupati.
-- 1. Chi su Table Flow è "seduto" (walk-in o prenotazione arrivata) compare in cassa come tavolo già aperto,
--    con i suoi coperti (e i tavoli uniti se su Table Flow ne occupa più d'uno).
-- 2. Un tavolo aperto in cassa senza passare dalla prenotazione si aggancia da solo alla prenotazione di quel
--    tavolo, così quando paga si libera anche su Table Flow.
-- 3. Una prenotazione già chiusa in cassa (terminata, non presentata) non torna "seduta" per un'importazione vecchia.

create or replace function privato.siedi_da_table_flow(p_pren uuid) returns void
language plpgsql set search_path = '' as $$
declare p public.prenotazioni; c public.comande; v_altri uuid[];
begin
  select * into p from public.prenotazioni where id = p_pren;
  if p.id is null or p.stato <> 'arrivata' or p.tavolo_id is null then return; end if;
  if coalesce(p.stato_ext, '') not in ('arrivato', 'seduto') then return; end if;
  if p.inizio_at < now() - interval '12 hours' then return; end if;                  -- vecchie: niente
  if exists (select 1 from public.comande where prenotazione_id = p.id) then return; end if;   -- già aperta (o pagata) una volta
  if exists (select 1 from public.comande x where x.stato in ('aperta','preconto')
             and (x.tavolo_id = p.tavolo_id or p.tavolo_id = any(x.tavoli_uniti))) then return; end if;  -- tavolo occupato in cassa
  c := public.apri_tavolo(p.tavolo_id, greatest(1, p.coperti), null, p.id);
  -- Su Table Flow occupa più tavoli: in cassa si uniscono quelli liberi.
  select coalesce(array_agg(t.id), '{}') into v_altri
    from public.tavoli t
   where t.locale_id = p.locale_id and t.attivo and t.numero = any(p.tavoli_ext) and t.id <> p.tavolo_id
     and not exists (select 1 from public.comande x where x.stato in ('aperta','preconto')
                     and (x.tavolo_id = t.id or t.id = any(x.tavoli_uniti)));
  if array_length(v_altri, 1) > 0 then perform public.unisci_tavoli(c.id, v_altri); end if;
exception when others then
  -- Un tavolo che non si apre non deve fermare l'importazione delle altre prenotazioni.
  raise warning 'siedi_da_table_flow %: %', p_pren, sqlerrm;
end $$;
revoke all on function privato.siedi_da_table_flow(uuid) from public, anon;
grant execute on function privato.siedi_da_table_flow(uuid) to authenticated;

-- Importazione: guardia sugli stati chiusi in cassa + apertura dei seduti.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef('public.importa_prenotazioni(uuid, jsonb)'::regprocedure) into src;
  nuovo := replace(src,
    $a$if v_locale_stato in ('arrivata','terminata','mancata') and v_stato in ('confermata','richiesta') then v_stato := v_locale_stato; end if;$a$,
    $b$if v_locale_stato in ('arrivata','terminata','mancata') and v_stato in ('confermata','richiesta') then v_stato := v_locale_stato; end if;
    if v_locale_stato in ('terminata','mancata') and v_stato = 'arrivata' then v_stato := v_locale_stato; end if;$b$);
  if nuovo = src then raise exception 'importa_prenotazioni: guardia non trovata'; end if;
  src := nuovo;
  nuovo := replace(src,
    $a$    n := n + 1;
  end loop;$a$,
    $b$    select id into v_id from public.prenotazioni where locale_id = p_locale and ext_id = r->>'id';
    perform privato.siedi_da_table_flow(v_id);
    n := n + 1;
  end loop;$b$);
  if nuovo = src then raise exception 'importa_prenotazioni: fine ciclo non trovata'; end if;
  execute nuovo;
end $$;

-- Apri tavolo dalla sala senza scegliere la prenotazione: se su quel tavolo c'è qualcuno seduto (o atteso a breve)
-- su Table Flow, la comanda si aggancia a lui.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef('public.apri_tavolo(uuid, int, uuid, uuid)'::regprocedure) into src;
  nuovo := replace(src,
    $a$  v_giorno := public.giorno_servizio(v_locale);$a$,
    $b$  v_giorno := public.giorno_servizio(v_locale);
  if p_prenotazione is null then
    select p.id into p_prenotazione from public.prenotazioni p
     where p.locale_id = v_locale and p.tavolo_id = p_tavolo
       and not exists (select 1 from public.comande x where x.prenotazione_id = p.id)
       and ((p.stato = 'arrivata' and p.inizio_at > now() - interval '12 hours')
         or (p.stato in ('confermata','richiesta') and p.inizio_at between now() - interval '90 minutes' and now() + interval '45 minutes'))
     order by (p.stato = 'arrivata') desc, abs(extract(epoch from p.inizio_at - now()))
     limit 1;
  end if;$b$);
  if nuovo = src then raise exception 'apri_tavolo: punto di aggancio non trovato'; end if;
  execute nuovo;
end $$;
