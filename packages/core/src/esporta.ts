// Export per il commercialista: corrispettivi giorno per giorno (pagamenti, IVA scorporata, annulli e resi)
// ed elenco dei documenti commerciali. CSV con il punto e virgola e la virgola decimale: si apre così in Excel italiano.
import type { DatiPeriodo } from './report';
import { giornoDiServizio } from './report';
import type { Setup } from './seed';
import type { Documento } from './types';
import { PAGAMENTO_RT } from './types';
import { calcolaFattura } from './fattura';

const n = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const csv = (righe: (string | number)[][]) =>
  '﻿' + righe.map((r) => r.map((x) => { const s = String(x); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n') + '\r\n';
const dataIt = (g: string) => g.split('-').reverse().join('/');

/** Il segno: i resi tolgono, tutto il resto aggiunge. */
const segno = (d: Documento) => (d.tipo === 'reso' ? -1 : 1);

export function esportaCorrispettivi(d: DatiPeriodo, s: Setup, dal: string, al: string) {
  const dentro = (doc: Documento) => { const g = giornoDiServizio(doc.createdAt); return g >= dal && g <= al; };
  const validi = d.documenti.filter((x) => dentro(x) && x.stato === 'emesso' && (x.tipo === 'documento_commerciale' || x.tipo === 'reso'));
  const annullati = d.documenti.filter((x) => dentro(x) && x.tipo === 'documento_commerciale' && x.stato === 'annullato');
  const aliquote = [...new Set(s.aliquote.map((a) => a.percentuale))].sort((a, b) => a - b);

  type Giorno = { scontrini: number; totale: number; resi: number; annulli: number; annulliCents: number; rt: Record<string, number>; iva: Record<number, { imp: number; iva: number }>; pos: Record<string, number>; mance: Record<string, number> };
  // Carte divise per POS (UniCredit, FlatPay…): così si confronta con la chiusura di ogni POS.
  const nomePos = (id?: string) => (!id ? 'Carta (POS non indicato)' : id.startsWith('metodo:') ? id.slice(7) : s.impostazioni?.pos?.find((x) => x.id === id)?.nome ?? id);
  const giorni = new Map<string, Giorno>();
  const g = (k: string) => {
    if (!giorni.has(k)) giorni.set(k, { scontrini: 0, totale: 0, resi: 0, annulli: 0, annulliCents: 0, rt: {}, iva: {}, pos: {}, mance: {} });
    return giorni.get(k)!;
  };
  for (const doc of validi) {
    const x = g(giornoDiServizio(doc.createdAt)); const k = segno(doc);
    if (doc.tipo === 'reso') x.resi += doc.totaleCents; else x.scontrini++;
    x.totale += k * doc.totaleCents;
    // Pagamenti per tipo fiscale; per i contanti conta l'incassato, non il ricevuto (resto).
    const altri = doc.pagamenti.filter((p) => p.tipo !== 'contanti');
    for (const p of altri) x.rt[PAGAMENTO_RT[p.tipo]] = (x.rt[PAGAMENTO_RT[p.tipo]] ?? 0) + k * p.importoCents;
    for (const p of doc.pagamenti.filter((p) => p.tipo === 'carta')) {
      const nome = nomePos(p.posId);
      x.pos[nome] = (x.pos[nome] ?? 0) + k * p.importoCents;
      if (p.manciaCents) x.mance[nome] = (x.mance[nome] ?? 0) + k * p.manciaCents;
    }
    if (doc.pagamenti.some((p) => p.tipo === 'contanti')) x.rt.contanti = (x.rt.contanti ?? 0) + k * Math.max(0, doc.totaleCents - altri.reduce((t, p) => t + p.importoCents, 0));
    try {
      for (const r of calcolaFattura(doc.righe, doc.scontoCents, s.aliquote).riepilogo) {
        const v = x.iva[r.aliquota] ?? { imp: 0, iva: 0 };
        v.imp += k * r.imponibileCents; v.iva += k * r.impostaCents; x.iva[r.aliquota] = v;
      }
    } catch { /* righe di un reparto senza aliquota: restano solo nei totali */ }
  }
  for (const doc of annullati) { const x = g(giornoDiServizio(doc.createdAt)); x.annulli++; x.annulliCents += doc.totaleCents; }
  // Fatture fatte direttamente al conto: incasso vero, ma NON sono corrispettivi (niente scontrino).
  const fattureConto = new Map<string, { n: number; cents: number }>();
  for (const doc of d.documenti.filter((x) => dentro(x) && x.tipo === 'fattura' && x.stato === 'emesso')) {
    const k = giornoDiServizio(doc.createdAt); g(k);
    const v = fattureConto.get(k) ?? { n: 0, cents: 0 }; v.n++; v.cents += doc.totaleCents; fattureConto.set(k, v);
  }

  const tuttiPos = [...new Set([...giorni.values()].flatMap((x) => Object.keys(x.pos)))].sort();
  const conMance = tuttiPos.filter((p) => [...giorni.values()].some((x) => x.mance[p]));
  const testa = ['Data', 'Scontrini', 'Corrispettivi', 'Contanti', 'Elettronico', ...tuttiPos.map((p) => `di cui ${p}`), ...conMance.map((p) => `Mance ${p} (fuori scontrino)`), 'Buoni pasto', 'Non riscosso', ...aliquote.flatMap((a) => [`Imponibile ${a}%`, `IVA ${a}%`]), 'Resi', 'Annulli (n.)', 'Annulli (euro)', 'Fatture al conto (n.)', 'Fatture al conto (euro, fuori corrispettivi)'];
  const corpo = [...giorni.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [
    dataIt(k), x.scontrini, n(x.totale), n(x.rt.contanti ?? 0), n(x.rt.elettronico ?? 0), ...tuttiPos.map((p) => n(x.pos[p] ?? 0)), ...conMance.map((p) => n(x.mance[p] ?? 0)), n(x.rt.ticket ?? 0), n(x.rt.non_riscosso ?? 0),
    ...aliquote.flatMap((a) => [n(x.iva[a]?.imp ?? 0), n(x.iva[a]?.iva ?? 0)]), n(x.resi), x.annulli, n(x.annulliCents), fattureConto.get(k)?.n ?? 0, n(fattureConto.get(k)?.cents ?? 0),
  ]);
  const tot = (f: (x: Giorno) => number) => [...giorni.values()].reduce((t, x) => t + f(x), 0);
  const totali = ['TOTALE', tot((x) => x.scontrini), n(tot((x) => x.totale)), n(tot((x) => x.rt.contanti ?? 0)), n(tot((x) => x.rt.elettronico ?? 0)), ...tuttiPos.map((p) => n(tot((x) => x.pos[p] ?? 0))), ...conMance.map((p) => n(tot((x) => x.mance[p] ?? 0))), n(tot((x) => x.rt.ticket ?? 0)), n(tot((x) => x.rt.non_riscosso ?? 0)),
    ...aliquote.flatMap((a) => [n(tot((x) => x.iva[a]?.imp ?? 0)), n(tot((x) => x.iva[a]?.iva ?? 0))]), n(tot((x) => x.resi)), tot((x) => x.annulli), n(tot((x) => x.annulliCents)),
    [...fattureConto.values()].reduce((t, v) => t + v.n, 0), n([...fattureConto.values()].reduce((t, v) => t + v.cents, 0))];

  const docs = d.documenti.filter((x) => dentro(x) && (x.stato === 'emesso' || x.stato === 'annullato')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const tipoDoc = (x: Documento) => (x.tipo === 'fattura' ? 'Fattura al conto' : x.tipo === 'reso' ? 'Reso' : x.tipo === 'annullo' ? 'Annullo' : x.stato === 'annullato' ? 'Scontrino (annullato)' : 'Scontrino');
  const elenco = [
    ['Data', 'Ora', 'Tipo', 'Numero RT', 'Totale', 'Sconto', 'Pagamenti', 'POS'],
    ...docs.map((x) => {
      const dt = new Date(x.createdAt.replace(/(Z)\d+$/, '$1'));
      return [dt.toLocaleDateString('it-IT'), dt.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), tipoDoc(x),
        x.rtDocNumero ? `${x.rtZNumero}-${String(x.rtDocNumero).padStart(4, '0')}` : '', n(segno(x) * x.totaleCents), n(x.scontoCents),
        x.pagamenti.map((p) => `${p.tipo === 'carta' ? `carta ${nomePos(p.posId)}` : p.descrizione && !p.descrizione.startsWith('caparra:') ? p.descrizione : p.tipo} ${n(p.importoCents)}${p.manciaCents ? ` (+ mancia ${n(p.manciaCents)})` : ''}`).join(' + '),
        [...new Set(x.pagamenti.filter((p) => p.tipo === 'carta').map((p) => nomePos(p.posId)))].join(', ')];
    }),
  ];
  return { corrispettivi: csv([testa, ...corpo, totali]), documenti: csv(elenco), giorni: giorni.size };
}
