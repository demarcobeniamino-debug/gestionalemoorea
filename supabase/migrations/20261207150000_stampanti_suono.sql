-- Suono delle stampanti comande all'arrivo di una comanda.
alter table public.stampanti add column if not exists suono text not null default 'nessuno'
  check (suono in ('nessuno', 'bip', 'cassetto'));
