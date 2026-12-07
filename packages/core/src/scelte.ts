// Varianti raggruppate per il foglio del cameriere, con le regole di scelta (gusti del gelato, cottura…).
import type { Articolo, Variante } from './types';
import type { Setup } from './seed';

export interface GruppoScelta { nome: string; varianti: Variante[]; obbligatoria: boolean; max?: number }

/** I gruppi di varianti di un articolo: prima quelli obbligatori, poi gli altri nell'ordine in cui compaiono. */
export function gruppiScelta(setup: Pick<Setup, 'varianti' | 'impostazioni'>, a: Pick<Articolo, 'variantiIds'>): GruppoScelta[] {
  const regole = setup.impostazioni?.gruppiVarianti ?? {};
  const mie = setup.varianti.filter((v) => a.variantiIds.includes(v.id));
  const nomi = [...new Set(mie.map((v) => v.gruppo || 'Varianti'))];
  const gruppi = nomi.map((nome) => {
    const r = regole[nome] ?? {};
    return { nome, varianti: mie.filter((v) => (v.gruppo || 'Varianti') === nome), obbligatoria: !!r.obbligatoria, max: r.max && r.max > 0 ? r.max : undefined };
  });
  return [...gruppi.filter((g) => g.obbligatoria), ...gruppi.filter((g) => !g.obbligatoria)];
}

/** Il piatto chiede una scelta prima di entrare in comanda? */
export function richiedeScelta(setup: Pick<Setup, 'varianti' | 'impostazioni'>, a: Pick<Articolo, 'variantiIds'>): boolean {
  return gruppiScelta(setup, a).some((g) => g.obbligatoria);
}

/** Gruppi obbligatori ancora senza scelta. */
export function sceltaMancante(gruppi: GruppoScelta[], scelte: string[]): GruppoScelta[] {
  return gruppi.filter((g) => g.obbligatoria && !g.varianti.some((v) => scelte.includes(v.id)));
}

/** Tocca una variante: con max 1 sostituisce la scelta del gruppo, con un massimo raggiunto non aggiunge. */
export function tocca(gruppi: GruppoScelta[], scelte: string[], id: string): string[] {
  if (scelte.includes(id)) return scelte.filter((x) => x !== id);
  const g = gruppi.find((x) => x.varianti.some((v) => v.id === id));
  if (!g?.max) return [...scelte, id];
  const delGruppo = scelte.filter((x) => g.varianti.some((v) => v.id === x));
  if (g.max === 1) return [...scelte.filter((x) => !delGruppo.includes(x)), id];
  return delGruppo.length >= g.max ? scelte : [...scelte, id];
}
