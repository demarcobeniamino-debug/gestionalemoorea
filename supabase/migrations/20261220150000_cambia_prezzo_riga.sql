-- Prezzo diverso solo per questo conto: cambia la riga, non il listino. Resta traccia in audit_log.
create or replace function public.cambia_prezzo_riga(p_riga uuid, p_prezzo int, p_operatore uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.righe_comanda; c public.comande;
begin
  select * into r from public.righe_comanda where id = p_riga for update;
  if r.id is null then raise exception 'RIGA_NON_TROVATA'; end if;
  select * into c from public.comande where id = r.comanda_id;
  if not privato.mio_locale(c.locale_id) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  if p_prezzo < 0 then raise exception 'PREZZO_NON_VALIDO'; end if;
  if c.stato in ('chiusa', 'annullata') then raise exception 'CONTO_CHIUSO'; end if;
  if r.stato = 'stornata' then raise exception 'RIGA_STORNATA'; end if;
  if exists (select 1 from public.documenti where comanda_id = c.id and tipo = 'documento_commerciale'
             and stato in ('emesso', 'in_emissione', 'da_verificare')) then raise exception 'CONTO_CON_SCONTRINO'; end if;
  update public.righe_comanda set prezzo_unitario_cents = p_prezzo where id = p_riga;
  insert into public.audit_log (locale_id, operatore_id, azione, entita, entita_id, prima, dopo)
  values (c.locale_id, p_operatore, 'cambia_prezzo', 'righe_comanda', r.id,
    jsonb_build_object('prezzo_cents', r.prezzo_unitario_cents, 'descrizione', r.descrizione),
    jsonb_build_object('prezzo_cents', p_prezzo));
end $$;
grant execute on function public.cambia_prezzo_riga(uuid, int, uuid) to authenticated;
