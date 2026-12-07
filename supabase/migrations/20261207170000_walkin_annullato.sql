-- Conto annullato di un walk-in (prova, tavolo aperto per errore): il walk-in finisce e non va più su Table Flow.
-- (Applicata in produzione il 7/12; vedi testo completo nella cronologia migrazioni di Supabase.)
create or replace function privato.comanda_chiusa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.prenotazione_id is not null and new.stato = 'chiusa' and old.stato is distinct from 'chiusa' then
    update public.prenotazioni set stato = 'terminata', updated_at = now()
      where id = new.prenotazione_id and stato in ('richiesta','confermata','arrivata');
  end if;
  if new.prenotazione_id is not null and new.stato = 'annullata' and old.stato is distinct from 'annullata'
     and not exists (select 1 from public.comande c where c.prenotazione_id = new.prenotazione_id and c.id <> new.id and c.stato in ('aperta','preconto','chiusa')) then
    update public.prenotazioni set stato = 'terminata', updated_at = now()
      where id = new.prenotazione_id and fonte = 'walkin' and stato = 'arrivata';
    update public.prenotazioni_uscita set inviata_at = now(), errore = 'Conto annullato in cassa: non inviato'
      where prenotazione_id = new.prenotazione_id and azione = 'crea' and inviata_at is null
        and exists (select 1 from public.prenotazioni p where p.id = new.prenotazione_id and p.fonte = 'walkin');
  end if;
  return new;
end $$;
