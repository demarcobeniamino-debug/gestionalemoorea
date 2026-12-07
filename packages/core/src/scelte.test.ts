import { describe, expect, it } from 'vitest';
import { gruppiScelta, richiedeScelta, sceltaMancante, tocca } from './scelte';

const setup = {
  varianti: [
    { id: 'c', gruppo: 'Gusti', nome: 'cioccolato', deltaCents: 0 },
    { id: 'p', gruppo: 'Gusti', nome: 'pistacchio', deltaCents: 0 },
    { id: 'l', gruppo: 'Gusti', nome: 'limone', deltaCents: 0 },
    { id: 'a', gruppo: 'Aggiunte', nome: '+ amarene', deltaCents: 200 },
    { id: 'x', gruppo: 'Tipo', nome: 'al caffè', deltaCents: 0 },
    { id: 'y', gruppo: 'Tipo', nome: 'al cioccolato', deltaCents: 0 },
  ],
  impostazioni: { gruppiVarianti: { Gusti: { obbligatoria: true, max: 2 }, Tipo: { obbligatoria: true, max: 1 } } },
};

describe('scelte obbligatorie', () => {
  it('gelato: chiede i gusti, massimo 2, le aggiunte restano facoltative', () => {
    const g = gruppiScelta(setup, { variantiIds: ['a', 'c', 'p', 'l'] });
    expect(g.map((x) => x.nome)).toEqual(['Gusti', 'Aggiunte']);
    expect(richiedeScelta(setup, { variantiIds: ['a', 'c'] })).toBe(true);
    expect(richiedeScelta(setup, { variantiIds: ['a'] })).toBe(false);
    expect(sceltaMancante(g, ['a']).map((x) => x.nome)).toEqual(['Gusti']);
    let s = tocca(g, [], 'c'); s = tocca(g, s, 'p'); s = tocca(g, s, 'l');
    expect(s).toEqual(['c', 'p']);
    expect(sceltaMancante(g, s)).toEqual([]);
  });
  it('max 1 si comporta come una scelta secca', () => {
    const g = gruppiScelta(setup, { variantiIds: ['x', 'y'] });
    expect(tocca(g, tocca(g, [], 'x'), 'y')).toEqual(['y']);
  });
});
