-- Gli stati da mandare a Table Flow (seduto, comanda, completata, no-show) avvisano subito la cassa,
-- che li invia senza aspettare il giro successivo.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'prenotazioni_uscita') then
    alter publication supabase_realtime add table public.prenotazioni_uscita;
  end if;
end $$;
