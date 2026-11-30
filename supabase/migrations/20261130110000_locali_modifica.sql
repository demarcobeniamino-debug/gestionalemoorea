-- Le impostazioni del locale (POS, promozioni, menu fissi, metodi di pagamento) si salvano
-- in locali.impostazioni, ma la tabella aveva solo la regola di lettura: l'aggiornamento
-- toccava 0 righe senza errore. Ora chi è del locale può aggiornarlo, come le altre tabelle.
create policy locali_membri_modifica on public.locali for update to authenticated
  using (privato.mio_locale(id)) with check (privato.mio_locale(id));
