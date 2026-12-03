-- Menu del sito (mooreafoodclub.it/menu) guidato dalla cassa.
-- La cassa diventa l'unica fonte: cosa compare sul sito, traduzioni (it, en, fr, es, ru, pt, da),
-- etichette (TOP, nuovo, senza glutine, vegetariano, vegano, abbattuto), foto, gruppi e piatto del giorno.

alter table public.articoli
  add column if not exists sul_sito boolean not null default false,
  add column if not exists nome_i18n jsonb not null default '{}',     -- {"en":"..."} se il nome cambia per lingua
  add column if not exists nota jsonb not null default '{}',          -- nota sotto il piatto, per lingua
  add column if not exists etichette text[] not null default '{}',    -- top, nuovo, gf, veg, vegan, abbattuto
  add column if not exists profilo text[] not null default '{}',      -- vini: secco, fresco, sapido…
  add column if not exists gruppo_sito text,                          -- es. special, classic, mocktail, wineBianchiAmalfi
  add column if not exists del_giorno date;                           -- piatto del giorno: sul sito solo in quella data

alter table public.articoli drop constraint if exists articoli_etichette_check;
alter table public.articoli add constraint articoli_etichette_check
  check (etichette <@ array['top','nuovo','gf','veg','vegan','abbattuto']::text[]);

alter table public.categorie
  add column if not exists sul_sito boolean not null default false,
  add column if not exists sezione_sito text check (sezione_sito in ('cucina','beverage')),
  add column if not exists nome_i18n jsonb not null default '{}',
  add column if not exists gruppi_sito jsonb not null default '[]';  -- [{"chiave","titolo":{it,en…},"prezzo_cents"}]

-- Testi fissi del menu (introduzione, note, profili dei vini…) per lingua: locali.impostazioni.menu_sito

-- Appoggio temporaneo per l'importazione dal sito attuale (si svuota a fine lavoro).
create table if not exists privato.import_menu_sito (
  id bigint generated always as identity primary key,
  dati jsonb not null,
  creato_at timestamptz not null default now()
);
revoke all on privato.import_menu_sito from public, anon, authenticated;
