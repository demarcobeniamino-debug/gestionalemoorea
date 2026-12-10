import { describe, expect, it } from 'vitest';
import { seedMoorea } from './seed';
import { preparaPreconto, preparaProforma } from './operazioni';
import { anteprima } from './ticket';
import type { Comanda, Documento, RigaComanda } from './types';

const s = seedMoorea();
const tav = s.tavoli[0];
const art = s.articoli.find((a) => a.attivo !== false)!;
const c = (extra: Partial<Comanda> = {}) => ({ id: 'c1', numero: 1, tavoloId: tav.id, coperti: 2, operatore: 'Aldo', stato: 'aperta', ...extra }) as unknown as Comanda;
const righe = [{ id: 'r1', comandaId: 'c1', articoloId: art.id, descrizione: 'Piatto', quantita: 2, prezzoUnitarioCents: 2000, aliquotaId: 'iva10', varianti: [], stato: 'inviata' }] as unknown as RigaComanda[];
// 2 × 20,00 + coperto 2 × 2,00 = 44,00

describe('sconto sul preconto', () => {
  it('mostra lo sconto in euro e il totale scontato, quote comprese', () => {
    const { ticket } = preparaPreconto(s, c({ sconto: { cents: 400, etichetta: '€ 4,00', da: 'autorizzato da Clelia' } }), righe, '2026-12-10T20:00:00Z', 2);
    const testo = anteprima(ticket, 48).map((x) => x.testo).join('\n');
    expect(testo).toMatch(/Sconto € 4,00/);
    expect(testo).toMatch(/-4,00/);
    expect(testo).toMatch(/40,00/);
    expect(testo).toMatch(/Alla romana \(2\)\s+20,00/);
  });
  it('sconto in percentuale', () => {
    const testo = anteprima(preparaPreconto(s, c({ sconto: { pct: 10, etichetta: '10%', da: 'x' } }), righe, '2026-12-10T20:00:00Z').ticket, 48).map((x) => x.testo).join('\n');
    expect(testo).toMatch(/-4,40/);
  });
});

describe('proforma del resto', () => {
  it('dopo un pagamento parziale chiude solo quello che resta', () => {
    const doc = { id: 'd1', comandaId: 'c1', tipo: 'documento_commerciale', stato: 'emesso', righe: [], scontoCents: 0, totaleCents: 2000 } as unknown as Documento;
    const p = preparaProforma(s, c(), righe, [doc], 'Offerto', '2026-12-10T20:00:00Z', 'Clelia', false);
    expect(p.totaleCents ?? (p as any).documento?.totaleCents).toBe(2400);
  });
});
