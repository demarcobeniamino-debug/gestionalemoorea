-- Un conto già pagato in parte si chiude da solo anche quando il totale scende dopo (storno di un piatto o meno coperti).
-- (Applicata in produzione il 9/12; testo completo nella cronologia migrazioni di Supabase.)
create or replace function privato.chiudi_se_pagata(p_comanda uuid) returns void
language plpgsql set search_path = '' as $$
declare v_pagato int; v_chiusa uuid;
begin
  select coalesce(sum(totale_cents + sconto_cents), 0) into v_pagato
    from public.documenti where comanda_id = p_comanda and stato = 'emesso' and tipo = 'documento_commerciale';
  if v_pagato > 0 and v_pagato >= public.totale_comanda(p_comanda) then
    update public.comande set stato = 'chiusa', chiusa_at = now()
      where id = p_comanda and stato in ('aperta','preconto') returning id into v_chiusa;
    if v_chiusa is not null then perform privato.scarica_vendita(v_chiusa); end if;
  end if;
end $$;

create or replace function privato.riga_stornata_chiude() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stato = 'stornata' and old.stato is distinct from 'stornata' then perform privato.chiudi_se_pagata(new.comanda_id); end if;
  return new;
end $$;
drop trigger if exists righe_stornata_chiude on public.righe_comanda;
create trigger righe_stornata_chiude after update of stato on public.righe_comanda
  for each row execute function privato.riga_stornata_chiude();

create or replace function privato.coperti_chiude() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.coperti < old.coperti and new.stato in ('aperta','preconto') then perform privato.chiudi_se_pagata(new.id); end if;
  return new;
end $$;
drop trigger if exists comande_coperti_chiude on public.comande;
create trigger comande_coperti_chiude after update of coperti on public.comande
  for each row execute function privato.coperti_chiude();
