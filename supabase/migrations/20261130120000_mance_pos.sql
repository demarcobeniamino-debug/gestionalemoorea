-- Mance e POS: ogni pagamento con carta ricorda su quale POS è passato e la mancia lasciata.
-- La mancia NON è nello scontrino (non è un corrispettivo): l'importo del pagamento resta quello del conto,
-- la mancia è a parte. Sul POS passa conto + mancia.
alter table public.pagamenti add column if not exists pos_id text;
alter table public.pagamenti add column if not exists mancia_cents integer not null default 0 check (mancia_cents >= 0);
create index if not exists pagamenti_pos on public.pagamenti (locale_id, pos_id) where pos_id is not null;

-- Le funzioni che scrivono i pagamenti salvano anche POS e mancia.
do $$
declare src text; nuovo text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'incassa';
  nuovo := replace(src,
    $a$insert into public.pagamenti (locale_id, documento_id, tipo, tipo_rt, importo_cents, descrizione)
    values (v_locale, d.id, p->>'tipo', p->>'tipoRt', (p->>'importoCents')::int, nullif(p->>'descrizione', ''));$a$,
    $b$insert into public.pagamenti (locale_id, documento_id, tipo, tipo_rt, importo_cents, descrizione, pos_id, mancia_cents)
    values (v_locale, d.id, p->>'tipo', p->>'tipoRt', (p->>'importoCents')::int, nullif(p->>'descrizione', ''),
      nullif(p->>'posId', ''), greatest(coalesce((p->>'manciaCents')::int, 0), 0));$b$);
  if nuovo = src then raise exception 'incassa: testo da sostituire non trovato'; end if;
  execute nuovo;

  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'importa_offline';
  nuovo := replace(src,
    $a$insert into public.pagamenti (locale_id, documento_id, tipo, tipo_rt, importo_cents, descrizione)
        values (p_locale, (d->>'id')::uuid, x->>'tipo', x->>'tipo_rt', (x->>'importo_cents')::int, x->>'descrizione');$a$,
    $b$insert into public.pagamenti (locale_id, documento_id, tipo, tipo_rt, importo_cents, descrizione, pos_id, mancia_cents)
        values (p_locale, (d->>'id')::uuid, x->>'tipo', x->>'tipo_rt', (x->>'importo_cents')::int, x->>'descrizione',
          nullif(x->>'pos_id', ''), greatest(coalesce((x->>'mancia_cents')::int, 0), 0));$b$);
  if nuovo = src then raise exception 'importa_offline: testo da sostituire non trovato'; end if;
  execute nuovo;
end $$;
