-- Scelta di Benny: la data di gestione cambia da sola alle 5 del mattino, non con lo Z.
-- Così due chiusure nella stessa serata restano nella stessa giornata di gestione.
-- Resta l'avviso se ci sono scontrini di un giorno precedente non ancora chiusi.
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
