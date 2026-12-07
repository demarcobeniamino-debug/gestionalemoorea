import { describe, expect, it } from 'vitest';
import { daRoma, inizioGiornoRoma, isoGiornoRoma, oraRoma, partiRoma, piuGiorniRoma } from './ora';

describe('ora italiana', () => {
  it('legge e costruisce gli istanti in ora di Roma, inverno ed estate', () => {
    expect(oraRoma('2026-12-07T19:15:00Z')).toBe('20:15');          // CET +1
    expect(oraRoma('2026-07-07T19:15:00Z')).toBe('21:15');          // CEST +2
    expect(daRoma(2026, 12, 7, 20, 15).toISOString()).toBe('2026-12-07T19:15:00.000Z');
    expect(daRoma(2026, 7, 7, 21, 15).toISOString()).toBe('2026-07-07T19:15:00.000Z');
    expect(isoGiornoRoma('2026-12-07T23:30:00Z')).toBe('2026-12-08');
    expect(inizioGiornoRoma('2026-12-07T19:15:00Z').toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(piuGiorniRoma(daRoma(2026, 3, 28), 1).toISOString()).toBe('2026-03-28T23:00:00.000Z'); // 29/3: cambio ora
    expect(piuGiorniRoma(daRoma(2026, 12, 31), 1).toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(partiRoma('2026-12-07T19:15:00Z').settimana).toBe(1);
  });
});
