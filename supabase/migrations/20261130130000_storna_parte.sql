-- Storno di una parte della riga: 3 cozze, ne tolgo 1. La riga resta con 2 e nasce una riga
-- "stornata" da 1 (con il suo motivo), così conto, report e ticket di storno tornano.
create or replace function public.storna_parte(
  p_riga uuid, p_quantita numeric, p_motivo text, p_operatore uuid, p_key text, p_stampante uuid, p_payload jsonb)
returns void
language plpgsql set search_path = '' as $$
declare r public.righe_comanda;
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'MOTIVO_MANCANTE'; end if;
  select * into r from public.righe_comanda where id = p_riga for update;
  if r.id is null then raise exception 'RIGA_INESISTENTE'; end if;
  if r.stato = 'stornata' then return; end if;
  if p_quantita is null or p_quantita <= 0 then raise exception 'QUANTITA_NON_VALIDA'; end if;
  if p_quantita >= r.quantita or exists (select 1 from public.righe_comanda f where f.parent_riga_id = r.id) then
    perform public.storna_riga(p_riga, p_motivo, p_operatore, p_key, p_stampante, p_payload);
    return;
  end if;
  if exists (select 1 from public.print_jobs where locale_id = r.locale_id and idempotency_key = p_key) then return; end if;
  update public.righe_comanda set quantita = quantita - p_quantita where id = p_riga;
  insert into public.righe_comanda
  select (jsonb_populate_record(null::public.righe_comanda, to_jsonb(r) || jsonb_build_object(
    'id', gen_random_uuid(), 'quantita', p_quantita, 'stato', 'stornata',
    'motivo_storno', p_motivo, 'stornata_da', p_operatore))).*;
  insert into public.audit_log (locale_id, operatore_id, azione, entita, entita_id, prima, dopo)
  values (r.locale_id, p_operatore, 'storno', 'righe_comanda', r.id, to_jsonb(r), jsonb_build_object('motivo', p_motivo, 'quantita', p_quantita));
  if p_stampante is not null and r.stato not in ('da_inviare','in_attesa_marcia') then
    perform public.accoda_lavoro(r.locale_id, p_stampante, 'comanda', p_payload, p_key);
  end if;
end $$;
revoke all on function public.storna_parte(uuid, numeric, text, uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.storna_parte(uuid, numeric, text, uuid, text, uuid, jsonb) to authenticated;
