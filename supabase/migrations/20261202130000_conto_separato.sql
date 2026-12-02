-- Conto separato per piatti: ogni commensale paga quello che ha preso (e i suoi coperti).
-- Lo scontrino riporta i piatti veri; in documenti.parte resta quali righe (e quante) ha pagato,
-- così la cassa sa cosa resta da pagare. Il conto si chiude da solo quando è pagato tutto (come prima).
alter table public.documenti add column if not exists parte jsonb;
comment on column public.documenti.parte is 'Conto separato: {"righe":[{"id":uuid,"quantita":n}],"coperti":n}';

do $$
declare src text; nuovo text;
begin
  -- incassa: nuovo parametro p_parte (in fondo, facoltativo).
  select pg_get_functiondef('public.incassa'::regproc) into src;
  nuovo := replace(src, 'p_righe jsonb, p_pagamenti jsonb, p_xml text)', 'p_righe jsonb, p_pagamenti jsonb, p_xml text, p_parte jsonb DEFAULT NULL::jsonb)');
  nuovo := replace(nuovo,
    $a$insert into public.documenti (locale_id, comanda_id, tipo, stato, totale_cents, sconto_cents, quota_indice, quota_di,
                                stampante_id, operatore_id, idempotency_key)
  values (v_locale, p_comanda, 'documento_commerciale', 'in_emissione', p_totale, coalesce(p_sconto, 0), p_quota_indice, p_quota_di,
          p_stampante, p_operatore, p_key)$a$,
    $b$insert into public.documenti (locale_id, comanda_id, tipo, stato, totale_cents, sconto_cents, quota_indice, quota_di,
                                stampante_id, operatore_id, idempotency_key, parte)
  values (v_locale, p_comanda, 'documento_commerciale', 'in_emissione', p_totale, coalesce(p_sconto, 0), p_quota_indice, p_quota_di,
          p_stampante, p_operatore, p_key, p_parte)$b$);
  if nuovo = src or position('p_parte)' in nuovo) = 0 then raise exception 'incassa: testo non trovato'; end if;
  drop function public.incassa(uuid, uuid, text, uuid, integer, integer, integer, integer, jsonb, jsonb, text);
  execute nuovo;
  revoke all on function public.incassa(uuid, uuid, text, uuid, integer, integer, integer, integer, jsonb, jsonb, text, jsonb) from public, anon;
  grant execute on function public.incassa(uuid, uuid, text, uuid, integer, integer, integer, integer, jsonb, jsonb, text, jsonb) to authenticated;

  -- Cassa senza internet: anche i conti separati fatti offline ricordano le loro righe.
  select pg_get_functiondef('public.importa_offline'::regproc) into src;
  nuovo := replace(src,
    $a$quota_indice, quota_di, documento_origine_id,
        idempotency_key, created_at)$a$,
    $b$quota_indice, quota_di, documento_origine_id,
        idempotency_key, created_at, parte)$b$);
  nuovo := replace(nuovo,
    $a$(d->>'documento_origine_id')::uuid, d->>'idempotency_key', coalesce((d->>'created_at')::timestamptz, now()));$a$,
    $b$(d->>'documento_origine_id')::uuid, d->>'idempotency_key', coalesce((d->>'created_at')::timestamptz, now()), d->'parte');$b$);
  if nuovo = src or position('d->''parte''' in nuovo) = 0 then raise exception 'importa_offline: testo non trovato'; end if;
  execute nuovo;
end $$;
