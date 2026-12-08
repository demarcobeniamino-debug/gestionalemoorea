// Periodi dei report: giorni di servizio (la serata che finisce dopo mezzanotte conta col giorno in cui è iniziata).
import { daRoma, isoGiornoRoma } from './ora';

export interface Periodo { dal: string; al: string }
export type ChiavePeriodo = 'oggi' | 'ieri' | 'settimana' | '7' | 'mese' | 'mese_scorso' | '30';

const g = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const piuGiorni = (giorno: string, n: number) => { const d = g(giorno); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const giorniDi = (p: Periodo) => Math.round((g(p.al).getTime() - g(p.dal).getTime()) / 86_400_000) + 1;

/** Giorno di servizio adesso (fino alle 5 del mattino è ancora la sera prima). */
export const giornoServizioOggi = (adesso = new Date()) => isoGiornoRoma(new Date(adesso.getTime() - 5 * 3600_000));

export function periodoDa(k: ChiavePeriodo, oggi: string): Periodo {
  const d = g(oggi);
  switch (k) {
    case 'oggi': return { dal: oggi, al: oggi };
    case 'ieri': { const i = piuGiorni(oggi, -1); return { dal: i, al: i }; }
    case 'settimana': return { dal: piuGiorni(oggi, -((d.getUTCDay() + 6) % 7)), al: oggi };
    case '7': return { dal: piuGiorni(oggi, -6), al: oggi };
    case '30': return { dal: piuGiorni(oggi, -29), al: oggi };
    case 'mese': return { dal: `${oggi.slice(0, 7)}-01`, al: oggi };
    case 'mese_scorso': { const fine = piuGiorni(`${oggi.slice(0, 7)}-01`, -1); return { dal: `${fine.slice(0, 7)}-01`, al: fine }; }
  }
}

/** Il periodo con cui confrontare: stessi giorni subito prima (il mese col mese prima, dal 1° allo stesso giorno). */
export function periodoPrecedente(p: Periodo): Periodo {
  const meseIntero = p.dal.endsWith('-01') && p.dal.slice(0, 7) === p.al.slice(0, 7);
  if (meseIntero) {
    const inizio = `${piuGiorni(p.dal, -1).slice(0, 7)}-01`;
    const fineMese = piuGiorni(p.dal, -1);
    const stessoGiorno = `${inizio.slice(0, 7)}-${p.al.slice(8)}`;
    return { dal: inizio, al: stessoGiorno <= fineMese ? stessoGiorno : fineMese };
  }
  const n = giorniDi(p);
  return { dal: piuGiorni(p.dal, -n), al: piuGiorni(p.dal, -1) };
}

/** Istanti di inizio e fine del periodo (dalle 5 del primo giorno alle 5 del giorno dopo l'ultimo, ora italiana). */
export function istantiPeriodo(p: Periodo): { da: Date; a: Date } {
  const [y1, m1, d1] = p.dal.split('-').map(Number);
  const [y2, m2, d2] = p.al.split('-').map(Number);
  return { da: daRoma(y1, m1, d1, 5), a: daRoma(y2, m2, d2 + 1, 5) };
}

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const etichettaGiorno = (giorno: string) => `${Number(giorno.slice(8))} ${MESI[Number(giorno.slice(5, 7)) - 1]}`;
export const etichettaPeriodo = (p: Periodo) => (p.dal === p.al ? etichettaGiorno(p.dal) : `${etichettaGiorno(p.dal)} – ${etichettaGiorno(p.al)}${p.al.slice(0, 4) !== giornoServizioOggi().slice(0, 4) ? ` ${p.al.slice(0, 4)}` : ''}`);
