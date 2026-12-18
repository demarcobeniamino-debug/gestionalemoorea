-- Data di gestione e una riga per ogni Z.
-- Prima: una sola riga di chiusura per giorno (la seconda Z sovrascriveva i totali ma teneva l'ora della prima).
-- Ora: ogni chiusura fiscale ha la sua riga, legata al suo lavoro di stampa e al suo numero Z.
-- La "data di gestione" è il giorno del primo scontrino non ancora chiuso da uno Z (se c'è), altrimenti oggi.

create or replace function public.giorno_di(p_locale uuid, p_quando timestamptz)
returns date language sql stable set search_path to '' as $$
  select ((p_quando at time zone l.fuso_orario) - l.ora_cambio_giornata)::date from public.locali l where l.id = p_locale;
$$;

alter table public.chiusure add column if not exists lavoro_id uuid unique references public.print_jobs(id) on delete set null;
alter table public.chiusure drop constraint if exists chiusure_locale_id_giorno_servizio_stampante_id_key;

-- Ultimo Z andato a buon fine e scontrini emessi dopo.
create or replace function public.giornata_gestione(p_locale uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_z timestamptz; v_primo timestamptz; v_n int; v_cents bigint; v_oggi date;
begin
  if not privato.mio_locale(p_locale) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  v_oggi := public.giorno_servizio(p_locale);
  select max(created_at) into v_z from public.print_jobs
    where locale_id = p_locale and tipo = 'chiusura_fiscale' and stato = 'stampato';
  select min(created_at), count(*), coalesce(sum(totale_cents), 0) into v_primo, v_n, v_cents
    from public.documenti
    where locale_id = p_locale and tipo in ('documento_commerciale', 'reso') and stato in ('emesso', 'annullato')
      and (v_z is null or created_at > v_z);
  return jsonb_build_object(
    'oggi', v_oggi,
    'gestione', coalesce(public.giorno_di(p_locale, v_primo), v_oggi),
    'ultimaZ', v_z,
    'scontriniAperti', v_n,
    'incassoAperto', v_cents);
end $$;
grant execute on function public.giornata_gestione(uuid) to authenticated;

create or replace function public.chiusura_giornaliera(p_locale uuid, p_stampante uuid, p_key text, p_operatore uuid, p_xml text, p_totali jsonb)
 returns uuid language plpgsql set search_path to '' as $function$
declare v_giorno date; v_job uuid;
begin
  if not privato.mio_locale(p_locale) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  select id into v_job from public.print_jobs where locale_id = p_locale and idempotency_key = p_key;
  if v_job is not null then return v_job; end if;
  v_giorno := (public.giornata_gestione(p_locale)->>'gestione')::date;
  insert into public.print_jobs (locale_id, stampante_id, tipo, payload, idempotency_key)
  values (p_locale, p_stampante, 'chiusura_fiscale', jsonb_build_object('xml', p_xml), p_key)
  returning id into v_job;
  insert into public.chiusure (locale_id, giorno_servizio, totali, stampante_id, operatore_id, lavoro_id)
  values (p_locale, v_giorno, p_totali, p_stampante, p_operatore, v_job);
  return v_job;
end $function$;

-- Il numero Z va sulla riga di quel lavoro (prima andava su "la chiusura di oggi").
do $$
declare def text;
begin
  def := pg_get_functiondef('public.esito_lavoro'::regproc);
  def := replace(def,
    'where locale_id = j.locale_id and stampante_id = j.stampante_id and giorno_servizio = public.giorno_servizio(j.locale_id);',
    'where lavoro_id = j.id;');
  if position('where lavoro_id = j.id;' in def) = 0 then raise exception 'esito_lavoro: testo non trovato'; end if;
  execute def;
end $$;

-- Sistemo lo storico: la riga esistente di ogni giorno va con l'ultimo Z di quel giorno (i suoi totali sono quelli);
-- gli altri Z ricevono una riga loro, con scontrini e incasso ricalcolati dagli scontrini compresi.
with ultimo as (
  select distinct on (c.id) c.id cid, pj.id jid, pj.created_at, pj.esito
  from public.chiusure c join public.print_jobs pj
    on pj.locale_id = c.locale_id and pj.tipo = 'chiusura_fiscale' and pj.stato = 'stampato'
   and public.giorno_di(pj.locale_id, pj.created_at) = c.giorno_servizio
  where c.lavoro_id is null
  order by c.id, pj.created_at desc)
update public.chiusure c set lavoro_id = u.jid, created_at = u.created_at, rt_z_numero = (u.esito->>'z')::int
from ultimo u where c.id = u.cid;

insert into public.chiusure (locale_id, giorno_servizio, totali, stampante_id, lavoro_id, rt_z_numero, created_at)
select z.locale_id,
  coalesce(public.giorno_di(z.locale_id, d.primo), public.giorno_di(z.locale_id, z.created_at)),
  jsonb_build_object('scontrini', coalesce(d.n, 0), 'incasso_cents', coalesce(d.cents, 0), 'ricostruita', true),
  z.stampante_id, z.id, (z.esito->>'z')::int, z.created_at
from (
  select pj.*, lag(pj.created_at) over (partition by pj.locale_id order by pj.created_at) prec
  from public.print_jobs pj where pj.tipo = 'chiusura_fiscale' and pj.stato = 'stampato'
) z
left join lateral (
  select min(created_at) primo, count(*) n, sum(totale_cents) cents from public.documenti
  where locale_id = z.locale_id and tipo = 'documento_commerciale' and stato in ('emesso', 'annullato')
    and created_at < z.created_at and (z.prec is null or created_at >= z.prec)) d on true
where not exists (select 1 from public.chiusure c where c.lavoro_id = z.id);
