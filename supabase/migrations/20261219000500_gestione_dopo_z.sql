-- Dopo lo Z che ha chiuso gli scontrini di oggi (e senza scontrini nuovi) la data di gestione passa al giorno dopo,
-- come su Passepartout. Uno Z fatto prima del servizio, o il recupero di ieri, non la sposta.
create or replace function public.giornata_gestione(p_locale uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_z timestamptz; v_primo timestamptz; v_n int; v_cents bigint; v_oggi date; v_gest date;
begin
  if not privato.mio_locale(p_locale) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  v_oggi := public.giorno_servizio(p_locale);
  select max(created_at) into v_z from public.print_jobs
    where locale_id = p_locale and tipo = 'chiusura_fiscale' and stato = 'stampato';
  select min(created_at), count(*), coalesce(sum(totale_cents), 0) into v_primo, v_n, v_cents
    from public.documenti
    where locale_id = p_locale and tipo in ('documento_commerciale', 'reso') and stato in ('emesso', 'annullato')
      and (v_z is null or created_at > v_z);
  v_gest := case
    when v_primo is not null then public.giorno_di(p_locale, v_primo)
    when v_z is not null and exists (select 1 from public.documenti
      where locale_id = p_locale and tipo = 'documento_commerciale' and stato in ('emesso', 'annullato')
        and created_at <= v_z and created_at >= v_z - interval '30 hours' and public.giorno_di(p_locale, created_at) >= v_oggi) then v_oggi + 1
    else v_oggi end;
  return jsonb_build_object('oggi', v_oggi, 'gestione', v_gest, 'ultimaZ', v_z, 'scontriniAperti', v_n, 'incassoAperto', v_cents);
end $$;
