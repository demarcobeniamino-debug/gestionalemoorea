-- Caparra agganciata al conto: resta salvata anche se si torna in sala, e si può legare già alla prenotazione.
-- comanda_id: il conto a cui è collegata (finché è aperta). prenotazione_id: all'apertura del tavolo con quella
-- prenotazione la caparra si aggancia da sola al conto.
alter table public.caparre add column if not exists comanda_id uuid references public.comande(id) on delete set null;
alter table public.caparre add column if not exists prenotazione_id uuid references public.prenotazioni(id) on delete set null;
create index if not exists caparre_comanda_idx on public.caparre (comanda_id) where comanda_id is not null;
create index if not exists caparre_prenotazione_idx on public.caparre (prenotazione_id) where prenotazione_id is not null;

create or replace function privato.caparre_al_conto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.prenotazione_id is not null and new.stato in ('aperta', 'preconto') then
    update public.caparre k set comanda_id = new.id, updated_at = now()
     where k.locale_id = new.locale_id and k.prenotazione_id = new.prenotazione_id and k.stato = 'aperta'
       and (k.comanda_id is null or not exists (
         select 1 from public.comande c where c.id = k.comanda_id and c.stato in ('aperta', 'preconto')));
  end if;
  return new;
end $$;

drop trigger if exists comande_caparre on public.comande;
create trigger comande_caparre after insert or update of prenotazione_id on public.comande
  for each row execute function privato.caparre_al_conto();
