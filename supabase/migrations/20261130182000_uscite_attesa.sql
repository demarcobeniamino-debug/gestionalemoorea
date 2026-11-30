-- Coda verso Table Flow: con la sincronizzazione ogni 10 secondi, 20 tentativi finivano in pochi minuti.
-- Ora chi non va a buon fine aspetta sempre di più (10 s per tentativo, al massimo 5 minuti) e si
-- riprova per circa due giorni: un'interruzione di linea non perde più un "tavolo pagato".
create or replace function public.prendi_uscite(p_locale uuid, p_max int default 50)
returns setof public.prenotazioni_uscita
language plpgsql set search_path = '' as $$
begin
  if not privato.mio_locale(p_locale) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  return query
  update public.prenotazioni_uscita u set presa_at = now(), tentativi = u.tentativi + 1
  where u.id in (
    select id from public.prenotazioni_uscita
    where locale_id = p_locale and inviata_at is null and tentativi < 600
      and (presa_at is null or presa_at < now() - least(interval '5 minutes', make_interval(secs => 10 * greatest(tentativi, 1))))
    order by creata_at limit p_max for update skip locked)
  returning u.*;
end $$;
