import { describe, expect, it } from 'vitest';
import { categorieCibo, scontoTheFork, totaleCibo } from './thefork';
import type { RigaComanda } from './types';

const setup = {
  categorie: [
    { id: 'ant', nome: 'Antipasti', portataPredefinita: 1 }, { id: 'dol', nome: 'Dolci', portataPredefinita: 9 },
    { id: 'caf', nome: 'Caffè e tisane', portataPredefinita: 9 }, { id: 'vin', nome: 'Vini', portataPredefinita: 0 },
  ],
  articoli: [{ id: 'a', categoriaId: 'ant' }, { id: 'd', categoriaId: 'dol' }, { id: 'c', categoriaId: 'caf' }, { id: 'v', categoriaId: 'vin' }],
  impostazioni: {},
} as any;
const r = (articoloId: string | null, cents: number, q = 1, extra: Partial<RigaComanda> = {}) =>
  ({ id: Math.random().toString(), articoloId, prezzoUnitarioCents: cents, quantita: q, varianti: [], stato: 'inviata', portata: 1, ...extra }) as unknown as RigaComanda;

describe('TheFork', () => {
  it('sconta solo il cibo: niente vino, caffè, offerti o stornati', () => {
    expect(categorieCibo(setup)).toEqual(['ant', 'dol']);
    const righe = [r('a', 1400, 2), r('d', 800), r('c', 200, 2), r('v', 4000), r('a', 1400, 1, { omaggio: true }), r(null, 1000)];
    expect(totaleCibo(setup, righe)).toBe(2800 + 800 + 1000);
    expect(scontoTheFork(setup, righe, 30)).toBe(1380);
  });
});
