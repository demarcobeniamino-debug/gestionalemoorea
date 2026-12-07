-- Sconto scelto al conto (TheFork, cliente, manuale): resta sulla comanda finché tutte le quote sono pagate.
alter table public.comande add column if not exists sconto jsonb;
