-- Tavolate in cui qualcuno ha già pagato: il resto non pagato si può chiudere come proforma.
-- Resta bloccato solo se c'è uno scontrino in stampa o da verificare.
do $$
declare def text;
begin
  def := pg_get_functiondef('public.chiudi_proforma'::regproc);
  if position($q$stato in ('emesso','in_emissione','da_verificare')$q$ in def) = 0 then raise exception 'chiudi_proforma: testo non trovato'; end if;
  def := replace(def, $q$stato in ('emesso','in_emissione','da_verificare')$q$, $q$stato in ('in_emissione','da_verificare')$q$);
  execute def;
end $$;
