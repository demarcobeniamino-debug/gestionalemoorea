-- Fattura direttamente al conto, al posto dello scontrino: nessun lavoro per l'RT (la vendita è documentata
-- dalla sola fattura elettronica, quindi non entra nei corrispettivi). Tutto in una transazione:
-- documento 'fattura' + righe + pagamenti + fattura numerata + chiusura del conto se pagato.
create or replace function privato.documento_emesso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record; v_cliente uuid;
begin
  if new.stato = 'emesso' and old.stato is distinct from 'emesso' and new.tipo in ('documento_commerciale', 'fattura') then
    select cliente_id into v_cliente from public.comande where id = new.comanda_id;
    for p in select * from public.pagamenti where documento_id = new.id loop
      if p.tipo in ('sospeso','camera') then
        insert into public.sospesi (locale_id, cliente_id, documento_id, comanda_id, importo_cents, tipo, descrizione)
        values (new.locale_id, v_cliente, new.id, new.comanda_id, p.importo_cents, p.tipo, p.descrizione)
        on conflict (documento_id, tipo) do nothing;
      elsif p.descrizione like 'caparra:%' then
        update public.caparre set stato = 'usata', documento_id = new.id, updated_at = now()
          where id = substring(p.descrizione from 9)::uuid and locale_id = new.locale_id;
      end if;
    end loop;
  end if;
  if new.stato = 'annullato' and old.stato is distinct from 'annullato' then
    update public.sospesi set stato = 'annullato', updated_at = now() where documento_id = new.id and stato = 'aperto';
    update public.caparre set stato = 'aperta', documento_id = null, updated_at = now() where documento_id = new.id;
  end if;
  return new;
end $$;

create or replace function public.incassa_fattura(
  p_comanda uuid, p_key text, p_operatore uuid, p_totale integer, p_sconto integer, p_quota_indice integer, p_quota_di integer,
  p_righe jsonb, p_pagamenti jsonb, p_parte jsonb, p_cliente uuid, p_data date,
  p_imponibile integer, p_iva integer, p_dati jsonb, p_xml text)
returns jsonb language plpgsql set search_path = '' as $$
declare v_locale uuid; d public.documenti; f public.fatture; r jsonb; p jsonb; v_pagato int; v_quote int; v_chiusa uuid;
begin
  select * into d from public.documenti where idempotency_key = p_key and tipo = 'fattura';
  if d.id is not null then
    select * into f from public.fatture where documento_id = d.id and stato <> 'annullata' order by created_at desc limit 1;
    return jsonb_build_object('documento_id', d.id, 'fattura', to_jsonb(f));
  end if;
  select locale_id into v_locale from public.comande where id = p_comanda and stato in ('aperta','preconto') for update;
  if v_locale is null then raise exception 'COMANDA_CHIUSA'; end if;
  if not privato.mio_locale(v_locale) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  if exists (select 1 from public.documenti where comanda_id = p_comanda and stato in ('in_emissione','da_verificare')) then
    raise exception 'SCONTRINO_IN_SOSPESO';
  end if;
  if exists (select 1 from public.righe_comanda where comanda_id = p_comanda and stato = 'da_inviare') then
    raise exception 'RIGHE_NON_INVIATE';
  end if;

  insert into public.documenti (locale_id, comanda_id, tipo, stato, cliente_id, totale_cents, sconto_cents, quota_indice, quota_di,
                                operatore_id, idempotency_key, parte)
  values (v_locale, p_comanda, 'fattura', 'bozza', p_cliente, p_totale, coalesce(p_sconto, 0), p_quota_indice, p_quota_di,
          p_operatore, p_key, p_parte)
  returning * into d;
  for r in select * from jsonb_array_elements(p_righe) loop
    insert into public.righe_documento (documento_id, descrizione, quantita, prezzo_unitario_cents, importo_cents, reparto_rt)
    values (d.id, r->>'descrizione', (r->>'quantita')::numeric, (r->>'prezzoUnitarioCents')::int,
            round((r->>'prezzoUnitarioCents')::int * (r->>'quantita')::numeric)::int, (r->>'repartoRt')::int);
  end loop;
  for p in select * from jsonb_array_elements(p_pagamenti) loop
    if p->>'tipo' in ('sospeso','camera') then raise exception 'FATTURA_SENZA_SOSPESO'; end if;
    if p->>'descrizione' like 'caparra:%' and not exists (
      select 1 from public.caparre where id = substring(p->>'descrizione' from 9)::uuid and locale_id = v_locale and stato = 'aperta') then
      raise exception 'CAPARRA_NON_DISPONIBILE';
    end if;
    insert into public.pagamenti (locale_id, documento_id, tipo, tipo_rt, importo_cents, descrizione, pos_id, mancia_cents)
    values (v_locale, d.id, p->>'tipo', p->>'tipoRt', (p->>'importoCents')::int, nullif(p->>'descrizione', ''),
      nullif(p->>'posId', ''), greatest(coalesce((p->>'manciaCents')::int, 0), 0));
  end loop;

  f := public.emetti_fattura(v_locale, p_cliente, d.id, p_comanda, p_data, p_imponibile, p_iva, p_totale, p_dati, p_xml, p_key || ':f', p_operatore);
  update public.documenti set stato = 'emesso' where id = d.id returning * into d;

  select coalesce(sum(totale_cents + sconto_cents), 0), count(*) filter (where quota_di is not null)
    into v_pagato, v_quote
  from public.documenti where comanda_id = p_comanda and stato = 'emesso';
  if v_pagato >= public.totale_comanda(p_comanda) or (d.quota_di is not null and v_quote >= d.quota_di) then
    update public.comande set stato = 'chiusa', chiusa_at = now()
      where id = p_comanda and stato <> 'chiusa' returning id into v_chiusa;
    if v_chiusa is not null then perform privato.scarica_vendita(v_chiusa); end if;
  end if;
  return jsonb_build_object('documento_id', d.id, 'fattura', to_jsonb(f));
end $$;
revoke all on function public.incassa_fattura(uuid, text, uuid, integer, integer, integer, integer, jsonb, jsonb, jsonb, uuid, date, integer, integer, jsonb, text) from public, anon;
grant execute on function public.incassa_fattura(uuid, text, uuid, integer, integer, integer, integer, jsonb, jsonb, jsonb, uuid, date, integer, integer, jsonb, text) to authenticated;
