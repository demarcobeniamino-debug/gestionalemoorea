// Sconto TheFork: una percentuale solo sul cibo. Bevande e coperto restano a prezzo pieno.
import { importoRiga } from './conto';
import type { RigaComanda } from './types';
import type { Setup } from './seed';

/** Le categorie "cibo": quelle scelte nelle impostazioni, altrimenti tutto ciò che non esce subito (bevande) tranne caffè e tisane. */
export function categorieCibo(setup: Pick<Setup, 'categorie' | 'impostazioni'>): string[] {
  const scelte = setup.impostazioni?.theFork?.categorieIds;
  if (scelte?.length) return scelte;
  return setup.categorie.filter((c) => c.portataPredefinita !== 0 && !/caff|tisan/i.test(c.nome)).map((c) => c.id);
}

export function percentualiTheFork(setup: Pick<Setup, 'impostazioni'>): number[] {
  const p = setup.impostazioni?.theFork?.percentuali?.filter((x) => x > 0 && x < 100);
  return p?.length ? p : [20, 30];
}

/** Totale del cibo nel conto (righe offerte e stornate valgono 0). Voci libere: cibo se non sono "subito" (bevande). */
export function totaleCibo(setup: Pick<Setup, 'categorie' | 'impostazioni' | 'articoli'>, righe: RigaComanda[]): number {
  const cat = new Set(categorieCibo(setup));
  return righe.reduce((t, r) => {
    const a = r.articoloId ? setup.articoli.find((x) => x.id === r.articoloId) : null;
    const cibo = a ? cat.has(a.categoriaId) : r.portata !== 0;
    return cibo ? t + importoRiga(r) : t;
  }, 0);
}

export function scontoTheFork(setup: Pick<Setup, 'categorie' | 'impostazioni' | 'articoli'>, righe: RigaComanda[], percentuale: number): number {
  return Math.round((totaleCibo(setup, righe) * percentuale) / 100);
}

/** Lo sconto scelto sul conto, in centesimi, sul totale del tavolo (TheFork solo sul cibo, % sul totale, o importo fisso). */
export function scontoComanda(setup: Pick<Setup, 'categorie' | 'impostazioni' | 'articoli'>, c: { sconto?: import('./types').ScontoConto }, righe: RigaComanda[], totaleCents: number): number {
  const s = c.sconto;
  if (!s) return 0;
  const v = s.soloCibo && s.pct ? scontoTheFork(setup, righe, s.pct) : s.pct ? Math.round((totaleCents * s.pct) / 100) : s.cents ?? 0;
  return Math.max(0, Math.min(v, totaleCents));
}
