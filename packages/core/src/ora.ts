// Orario del locale: la cassa ragiona sempre con l'ora italiana, anche su un telefono in Kazakistan.
export const FUSO = 'Europe/Rome';

const FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: FUSO, hourCycle: 'h23', weekday: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const SETTIMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export interface PartiOra { anno: number; mese: number; giorno: number; ore: number; minuti: number; secondi: number; settimana: number }

/** Anno, mese (1-12), giorno, ore… di un istante, come li legge un orologio in Italia. */
export function partiRoma(d: Date | string | number = new Date()): PartiOra {
  const x = d instanceof Date ? d : new Date(d);
  const p: Record<string, string> = {};
  for (const { type, value } of FMT.formatToParts(x)) p[type] = value;
  return { anno: +p.year, mese: +p.month, giorno: +p.day, ore: +p.hour % 24, minuti: +p.minute, secondi: +p.second, settimana: SETTIMANA[p.weekday] ?? 0 };
}

const scarto = (d: Date) => { const p = partiRoma(d); return Date.UTC(p.anno, p.mese - 1, p.giorno, p.ore, p.minuti, p.secondi) - Math.floor(d.getTime() / 1000) * 1000; };

/** L'istante che in Italia si legge anno/mese/giorno ore:minuti (i giorni in più scavallano il mese da soli). */
export function daRoma(anno: number, mese: number, giorno: number, ore = 0, minuti = 0): Date {
  const g = Date.UTC(anno, mese - 1, giorno, ore, minuti);
  const s1 = scarto(new Date(g));
  const r = new Date(g - s1);
  const s2 = scarto(r);
  return s2 === s1 ? r : new Date(g - s2);
}

export const inizioGiornoRoma = (d: Date | string | number = new Date()) => { const p = partiRoma(d); return daRoma(p.anno, p.mese, p.giorno); };
export const piuGiorniRoma = (d: Date, n: number) => { const p = partiRoma(d); return daRoma(p.anno, p.mese, p.giorno + n); };
const due = (n: number) => String(n).padStart(2, '0');
/** "2026-12-07" in Italia. */
export const isoGiornoRoma = (d: Date | string | number = new Date()) => { const p = partiRoma(d); return `${p.anno}-${due(p.mese)}-${due(p.giorno)}`; };
/** "20:15" in Italia. */
export const oraRoma = (d: Date | string | number = new Date()) => { const p = partiRoma(d); return `${due(p.ore)}:${due(p.minuti)}`; };
