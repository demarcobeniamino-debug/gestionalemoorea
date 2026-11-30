-- Walk-in aperti in cassa → Table Flow.
-- Un tavolo aperto in cassa senza prenotazione diventa un walk-in "seduto" anche su Table Flow:
-- in cassa nasce la prenotazione (fonte walkin), la coda di ritorno la crea su Table Flow
-- (POST /api/public/gestionale/walkin) e da lì in poi funziona come le altre (pagato → completata).

alter table public.prenotazioni_uscita alter column ext_id drop not null;
alter table public.prenotazioni_uscita drop constraint if exists prenotazioni_uscita_azione_check;
alter table public.prenotazioni_uscita add constraint prenotazioni_uscita_azione_check
  check (azione in ('crea','seduto','comanda','completata','no_show'));

-- Dopo la creazione su Table Flow: si salva il suo id e si mandano gli stati arrivati nel frattempo.
create or replace function public.walkin_creato(p_uscita uuid, p_ext text) returns void
language plpgsql set search_path = '' as $$
declare u public.prenotazioni_uscita; p public.prenotazioni;
begin
  select * into u from public.prenotazioni_uscita where id = p_uscita for update;
  if u.id is null or u.azione <> 'crea' then return; end if;
  if not privato.mio_locale(u.locale_id) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  update public.prenotazioni_uscita set ext_id = p_ext, inviata_at = now(), errore = null where id = u.id;
  update public.prenotazioni set ext_id = p_ext, updated_at = now() where id = u.prenotazione_id and ext_id is null
    returning * into p;
  if p.id is null then return; end if;
  if exists (select 1 from public.comande c where c.prenotazione_id = p.id
             and exists (select 1 from public.invii_produzione i where i.comanda_id = c.id)) then
    perform privato.accoda_uscita(p.id, 'comanda');
  end if;
  if p.stato = 'terminata' then perform privato.accoda_uscita(p.id, 'completata'); end if;
end $$;
revoke all on function public.walkin_creato(uuid, text) from public, anon;
grant execute on function public.walkin_creato(uuid, text) to authenticated;

-- apri_tavolo: senza prenotazione (nemmeno agganciata) → walk-in nuovo, se il collegamento con Table Flow c'è.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef('public.apri_tavolo(uuid, int, uuid, uuid)'::regprocedure) into src;
  nuovo := replace(src,
    $a$     order by (p.stato = 'arrivata') desc, abs(extract(epoch from p.inizio_at - now()))
     limit 1;
  end if;$a$,
    $b$     order by (p.stato = 'arrivata') desc, abs(extract(epoch from p.inizio_at - now()))
     limit 1;
    if p_prenotazione is null and exists (select 1 from public.integrazioni i where i.locale_id = v_locale and i.tipo = 'table_flow') then
      begin
        insert into public.prenotazioni (locale_id, nome_ospite, inizio_at, fine_at, coperti, tavolo_id, stato, fonte, tavoli_ext)
        values (v_locale, 'Walk-in', now(), now() + interval '105 minutes', greatest(1, p_coperti), p_tavolo, 'arrivata', 'walkin',
                array[(select numero from public.tavoli where id = p_tavolo)])
        returning id into p_prenotazione;
      exception when exclusion_violation then
        -- Il tavolo è prenotato più tardi da qualcun altro: il walk-in si registra lo stesso, col numero del tavolo.
        insert into public.prenotazioni (locale_id, nome_ospite, inizio_at, fine_at, coperti, tavolo_id, stato, fonte, tavoli_ext)
        values (v_locale, 'Walk-in', now(), now() + interval '105 minutes', greatest(1, p_coperti), null, 'arrivata', 'walkin',
                array[(select numero from public.tavoli where id = p_tavolo)])
        returning id into p_prenotazione;
      end;
      insert into public.prenotazioni_uscita (locale_id, prenotazione_id, ext_id, azione) values (v_locale, p_prenotazione, null, 'crea');
    end if;
  end if;$b$);
  if nuovo = src then raise exception 'apri_tavolo: punto walk-in non trovato'; end if;
  execute nuovo;
end $$;

-- Importazione: il walk-in nato in cassa torna da Table Flow con "id_cassa" → si riconosce, niente doppioni.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef('public.importa_prenotazioni(uuid, jsonb)'::regprocedure) into src;
  nuovo := replace(src,
    $a$select id, stato into v_id, v_locale_stato from public.prenotazioni where locale_id = p_locale and ext_id = r->>'id';$a$,
    $b$select id, stato into v_id, v_locale_stato from public.prenotazioni where locale_id = p_locale and ext_id = r->>'id';
    if v_id is null and coalesce(r->>'id_cassa', '') ~* '^[0-9a-f-]{36}$' then
      update public.prenotazioni set ext_id = r->>'id' where id = (r->>'id_cassa')::uuid and locale_id = p_locale and ext_id is null
        returning id, stato into v_id, v_locale_stato;
    end if;$b$);
  if nuovo = src then raise exception 'importa_prenotazioni: ricerca per ext_id non trovata'; end if;
  execute nuovo;
end $$;
