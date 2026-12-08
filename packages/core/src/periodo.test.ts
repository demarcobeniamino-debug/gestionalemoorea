import { describe, expect, it } from 'vitest';
import { istantiPeriodo, periodoDa, periodoPrecedente } from './periodo';

describe('periodi dei report', () => {
  it('scorciatoie e confronto', () => {
    expect(periodoDa('settimana', '2026-12-09')).toEqual({ dal: '2026-12-07', al: '2026-12-09' });
    expect(periodoDa('mese_scorso', '2026-12-09')).toEqual({ dal: '2026-11-01', al: '2026-11-30' });
    expect(periodoPrecedente({ dal: '2026-12-07', al: '2026-12-09' })).toEqual({ dal: '2026-12-04', al: '2026-12-06' });
    expect(periodoPrecedente(periodoDa('mese', '2026-12-09'))).toEqual({ dal: '2026-11-01', al: '2026-11-09' });
    expect(periodoPrecedente({ dal: '2026-11-01', al: '2026-11-30' })).toEqual({ dal: '2026-10-01', al: '2026-10-30' });
    expect(periodoPrecedente(periodoDa('mese', '2026-03-31'))).toEqual({ dal: '2026-02-01', al: '2026-02-28' });
    const t = istantiPeriodo({ dal: '2026-12-08', al: '2026-12-08' });
    expect([t.da.toISOString(), t.a.toISOString()]).toEqual(['2026-12-08T04:00:00.000Z', '2026-12-09T04:00:00.000Z']);
  });
});
