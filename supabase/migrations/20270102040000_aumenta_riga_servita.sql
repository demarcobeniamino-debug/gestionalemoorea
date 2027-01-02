-- "Ne prendono un altro" (es. una seconda bottiglia già portata): si aumenta la quantità di una riga già
-- inviata SENZA mandare niente ai reparti. Tracciato nell'audit. Vale anche il blocco se c'è già
-- uno scontrino o una fattura sul conto (come per il cambio prezzo).
create or replace function public.aumenta_riga(p_riga uuid, p_quantita numeric, p_operatore uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.righe_comanda; c public.comande;
begin
  select * into r from public.righe_comanda where id = p_riga for update;
  if r.id is null then raise exception 'RIGA_NON_TROVATA'; end if;
  select * into c from public.comande where id = r.comanda_id;
  if not privato.mio_locale(c.locale_id) then raise exception 'NON_AUTORIZZATO' using errcode = '42501'; end if;
  if p_quantita is null or p_quantita <= 0 or p_quantita > 99 then raise exception 'QUANTITA_NON_VALIDA'; end if;
  if c.stato in ('chiusa', 'annullata') then raise exception 'CONTO_CHIUSO'; end if;
  if r.stato in ('stornata', 'da_inviare', 'in_attesa_marcia') then raise exception 'RIGA_NON_INVIATA'; end if;
  if r.parent_riga_id is not null or exists (select 1 from public.righe_comanda where parent_riga_id = r.id) then raise exception 'RIGA_DI_MENU'; end if;
  if exists (select 1 from public.documenti where comanda_id = c.id and tipo in ('documento_commerciale', 'fattura')
             and stato in ('emesso', 'in_emissione', 'da_verificare')) then raise exception 'CONTO_CON_SCONTRINO'; end if;
  update public.righe_comanda set quantita = quantita + p_quantita where id = p_riga;
  update public.comande set version = version + 1, updated_at = now() where id = c.id;
  insert into public.audit_log (locale_id, operatore_id, azione, entita, entita_id, prima, dopo)
  values (c.locale_id, p_operatore, 'aumenta_servita', 'righe_comanda', r.id,
    jsonb_build_object('quantita', r.quantita, 'descrizione', r.descrizione),
    jsonb_build_object('quantita', r.quantita + p_quantita));
end $$;
revoke all on function public.aumenta_riga(uuid, numeric, uuid) from public, anon;
grant execute on function public.aumenta_riga(uuid, numeric, uuid) to authenticated;

-- Cambio prezzo: blocco anche se sul conto c'è una fattura al conto.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef('public.cambia_prezzo_riga'::regproc) into src;
  nuovo := replace(src, $a$tipo = 'documento_commerciale'$a$, $b$tipo in ('documento_commerciale', 'fattura')$b$);
  if nuovo = src then raise exception 'cambia_prezzo_riga: testo non trovato'; end if;
  execute nuovo;
end $$;
