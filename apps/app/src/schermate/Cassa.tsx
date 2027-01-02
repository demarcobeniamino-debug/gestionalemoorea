// Cassa e statistiche: incasso, coperti, chi vende cosa, scontrini del giorno, annullo e chiusura fiscale.
// Solo per i responsabili.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowCounterClockwise, DownloadSimple, FileText, Receipt, Vault } from '@phosphor-icons/react';
import { FoglioFattura, nomeFile, scaricaFile } from './Fattura';
import { Caparre, Cassetto, Sospesi } from './CassaExtra';
import { InvioScontrini, SituazioneChiusure, SituazioneFatture, useInviiDaGuardare } from './CassaRegistro';
import { etichettaGiorno, etichettaPeriodo, euro, giornoServizioOggi, periodoDa, periodoPrecedente, riepilogo, totaliChiusura, type ChiavePeriodo, type DatiPeriodo, type Documento, type Fattura, type Periodo, type RigaTicket, type TipoPagamento } from '@gr/core';
import { nuovaChiave, useApp, useAzione, useDati } from '../dati/contesto';
import { Testata } from '../ui/Testata';
import { Foglio, Pulsante, Spinner } from '../ui/primitivi';
import { Segmenti } from '../ui/campi';
import { puoGestire } from '../dati/ruoli';
import { nomeGiorno, useGiornata } from '../ui/Giornata';

const PAGAMENTI: Record<TipoPagamento, string> = {
  contanti: 'Contanti', carta: 'Carta', buono_pasto: 'Buoni pasto', prepagata: 'Prepagata', sospeso: 'Sospeso', camera: 'Addebito camera', bonifico: 'Bonifico',
};
const PERIODI: { valore: ChiavePeriodo | 'libero'; testo: string }[] = [
  { valore: 'oggi', testo: 'Oggi' }, { valore: 'ieri', testo: 'Ieri' }, { valore: 'settimana', testo: 'Questa settimana' }, { valore: '7', testo: '7 giorni' },
  { valore: 'mese', testo: 'Questo mese' }, { valore: 'mese_scorso', testo: 'Mese scorso' }, { valore: '30', testo: '30 giorni' }, { valore: 'libero', testo: 'Dal… al…' },
];
/** Variazione percentuale rispetto al periodo prima ("+18%"), o niente se prima non c'era niente. */
const variazione = (ora: number, prima: number | undefined) => {
  if (prima === undefined || prima === 0) return undefined;
  const v = Math.round(((ora - prima) / prima) * 100);
  return { testo: `${v > 0 ? '+' : ''}${v}%`, su: v >= 0 };
};
/** Asse fisso delle ore di servizio (11 → 2 di notte), più eventuali ore fuori orario con incassi. */
const oreServizio = (perOra: { ora: number; incassoCents: number }[]) => {
  const ore = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2];
  for (const x of perOra) if (!ore.includes(x.ora) && x.incassoCents) ore.push(x.ora);
  return ore.map((o) => ({ ora: o, incassoCents: perOra.find((x) => x.ora === o)?.incassoCents ?? 0 }));
};
const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

export function Cassa() {
  const { db, operatore } = useApp();
  const setup = useDati((d) => d.setup());
  const [versione, setVersione] = useState(0);
  useEffect(() => {
    // Ricarica a ogni cambiamento (scontrino emesso, annullo confermato dalla cassa…), al massimo ogni mezzo secondo.
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = db.subscribe(() => { clearTimeout(t); t = setTimeout(() => setVersione((v) => v + 1), 500); });
    return () => { clearTimeout(t); off(); };
  }, [db]);
  const [chiave, setChiave] = useState<ChiavePeriodo | 'libero'>('oggi');
  const oggiServizio = giornoServizioOggi();
  const [libero, setLibero] = useState<Periodo>(() => periodoDa('7', giornoServizioOggi()));
  const periodo = useMemo(() => (chiave === 'libero' ? libero : periodoDa(chiave, oggiServizio)), [chiave, libero, oggiServizio]);
  const oggi = chiave === 'oggi';
  const unGiorno = periodo.dal === periodo.al;
  const prima = useMemo(() => periodoPrecedente(periodo), [periodo]);
  const [datiPrima, setDatiPrima] = useState<DatiPeriodo | null>(null);
  const [dati, setDati] = useState<DatiPeriodo | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [annulla, setAnnulla] = useState<Documento | null>(null);
  const [reso, setReso] = useState<Documento | null>(null);
  const giornata = useGiornata();
  // Se manca una chiusura, "Oggi" mostra tutto quello che lo Z deve ancora chiudere (dalla data di gestione a oggi).
  const daChiudere: Periodo | null = giornata && giornata.gestione < giornata.oggi ? { dal: giornata.gestione, al: giornata.oggi } : null;
  const [chiusura, setChiusura] = useState(false);
  const [fattura, setFattura] = useState<Documento | Documento[] | null>(null);
  // Fatture già fatte, per riscaricare l'XML dalla lista degli scontrini.
  const [fatture, setFatture] = useState<Fattura[]>([]);
  const fatturaDi = (d: Documento) => fatture.find((f) => f.documentoId === d.id && f.stato !== 'annullata');
  const fiscali = setup.locale.fiscali;
  /** Fattura riepilogativa: scontrini scelti. */
  const [scelti, setScelti] = useState<string[] | null>(null);
  const [parametri, setParametri] = useSearchParams();
  useEffect(() => { if (parametri.get('chiusura') === '1') { setChiusura(true); setParametri({}, { replace: true }); } }, [parametri, setParametri]);
  const [scheda, setScheda] = useState<'riepilogo' | 'cassetto' | 'sospesi' | 'caparre' | 'invii' | 'chiusure' | 'fatture'>(parametri.get('scheda') === 'invii' ? 'invii' : 'riepilogo');
  const daGuardare = useInviiDaGuardare();

  const carica = useCallback(async () => {
    try {
      setErrore(null);
      // Oggi: la giornata in corso (come prima). Altri periodi: anche il periodo prima, per il confronto.
      const [d, p] = await Promise.all([oggi ? db.datiPeriodo(daChiudere ?? 1) : db.datiPeriodo(periodo), oggi ? Promise.resolve(null) : db.datiPeriodo(prima)]);
      setDati(d); setDatiPrima(p);
      db.fatture(400).then(setFatture).catch(() => undefined);
    }
    catch (e) { setErrore((e as Error).message); }
  }, [db, oggi, periodo, prima, daChiudere?.dal, daChiudere?.al]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void carica(); }, [carica, versione]);

  const r = useMemo(() => (dati ? riepilogo(dati, setup) : null), [dati, setup]);
  const rp = useMemo(() => (datiPrima ? riepilogo(datiPrima, setup) : null), [datiPrima, setup]);
  const nomePos = (id: string) => (id.startsWith('metodo:') ? id.slice(7) : setup.impostazioni?.pos?.find((p) => p.id === id)?.nome ?? (id ? id : 'Carta (POS non indicato)'));

  const responsabile = puoGestire(operatore?.ruolo);
  if (!responsabile && operatore?.ruolo !== 'cassiere') {
    return (
      <main className="grid h-full place-items-center bg-bg p-6 text-text">
        <div className="max-w-sm text-center">
          <h1 className="mb-2 text-xl font-bold">Solo per i responsabili</h1>
          <p className="mb-6 text-text-muted">Incassi, fatture e chiusura di cassa sono per la cassa e i responsabili.</p>
          <Link to="/sala" className="premibile inline-flex h-touch items-center rounded-md bg-surface-2 px-5 font-semibold">Torna alla sala</Link>
        </div>
      </main>
    );
  }

  const scontrini = (dati?.documenti ?? [])
    .filter((d) => (d.tipo === 'documento_commerciale' && (d.stato === 'emesso' || d.stato === 'annullato')) || (d.tipo === 'reso' && d.stato === 'emesso') || (d.tipo === 'fattura' && d.stato === 'emesso'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const nomeTavolo = (comandaId: string) => {
    const c = dati?.comande.find((x) => x.id === comandaId);
    const t = setup.tavoli.find((x) => x.id === c?.tavoloId); return t ? `Tavolo ${t.numero}` : 'Banco';
  };

  return (
    <div className="flex h-full flex-col bg-bg text-text">
      <Testata titolo="Cassa e statistiche" sotto={oggi ? (giornata ? `Data di gestione: ${nomeGiorno(giornata.gestione)}${daChiudere ? ' · manca la chiusura' : giornata.gestione > giornata.oggi ? ` · ${etichettaGiorno(giornata.oggi)} già chiuso` : ''}` : 'Giornata di servizio in corso') : etichettaPeriodo(periodo)} indietro="/sala" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-6">
          <div role="tablist" aria-label="Sezioni della cassa" className="flex gap-1 overflow-x-auto border-b border-border">
            {([['riepilogo', 'Riepilogo'], ['cassetto', 'Cassetto'], ['sospesi', 'Sospesi'], ['caparre', 'Caparre'], ['invii', 'Invio scontrini'], ['chiusure', 'Chiusure'], ['fatture', 'Fatture']] as const).map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={scheda === k} onClick={() => setScheda(k)}
                className={`relative -mb-px flex h-12 flex-none items-center gap-2 border-b-2 px-4 text-[15px] font-bold transition-colors duration-fast ${scheda === k ? 'border-accent text-text' : 'border-transparent text-text-muted hover:text-text'}`}>
                {t}{k === 'invii' && daGuardare > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-pill bg-danger px-1.5 text-xs text-on-danger" aria-label={`${daGuardare} da guardare`}>{daGuardare}</span>}
              </button>
            ))}
          </div>
          {scheda === 'invii' && <InvioScontrini dati={dati} nomeTavolo={nomeTavolo} responsabile={responsabile} />}
          {scheda === 'cassetto' && <Cassetto contantiIncassati={oggi ? (r?.perPagamento.contanti ?? 0) : 0} />}
          {scheda === 'sospesi' && <Sospesi />}
          {scheda === 'caparre' && <Caparre />}
          {scheda === 'chiusure' && <SituazioneChiusure />}
          {scheda === 'fatture' && <SituazioneFatture />}
          {scheda === 'riepilogo' && <>
          <div className="flex flex-wrap items-center gap-3">
            <div role="radiogroup" aria-label="Periodo" className="flex flex-wrap gap-2">
              {PERIODI.map((x) => (
                <button key={x.valore} type="button" role="radio" aria-checked={chiave === x.valore} onClick={() => setChiave(x.valore)}
                  className={`premibile h-10 rounded-pill px-4 text-sm font-semibold ${chiave === x.valore ? 'bg-accent text-on-accent' : 'border border-border bg-surface'}`}>{x.testo}</button>
              ))}
            </div>
            {chiave === 'libero' && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-semibold text-text-muted">Dal
                  <input type="date" value={libero.dal} max={libero.al} onChange={(e) => e.target.value && setLibero((p) => ({ ...p, dal: e.target.value }))}
                    className="ml-2 h-10 rounded-md border border-border-input bg-bg px-2 text-base text-text" /></label>
                <label className="text-sm font-semibold text-text-muted">al
                  <input type="date" value={libero.al} min={libero.dal} max={oggiServizio} onChange={(e) => e.target.value && setLibero((p) => ({ ...p, al: e.target.value }))}
                    className="ml-2 h-10 rounded-md border border-border-input bg-bg px-2 text-base text-text" /></label>
              </div>
            )}
            <span className="flex-1" />
            {oggi && responsabile && (
              <Pulsante variante="primario" taglia="md" icona={<Vault size={18} weight="bold" aria-hidden="true" />} onClick={() => setChiusura(true)} disabled={!r}>
                Chiusura fiscale
              </Pulsante>
            )}
          </div>

          {errore && <p role="alert" className="rounded-lg border border-danger px-4 py-3">{errore} <button type="button" className="ml-2 underline" onClick={() => void carica()}>Riprova</button></p>}
          {!r ? <div className="grid h-40 place-items-center"><Spinner /></div> : (<>
            <section aria-label="Numeri principali" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-4">
              <Kpi etichetta="Incasso" valore={euro(r.incassoCents)} grande confronto={variazione(r.incassoCents, rp?.incassoCents)} />
              <Kpi etichetta="Coperti" valore={String(r.coperti)} nota={r.coperti ? `${euro(r.aCopertoCents)} a coperto` : undefined} confronto={variazione(r.coperti, rp?.coperti)} />
              <Kpi etichetta="Conti chiusi" valore={String(r.conti)} nota={r.conti ? `${euro(r.contoMedioCents)} di media` : undefined} confronto={variazione(r.contoMedioCents, rp?.contoMedioCents)} confrontoSu="conto medio" />
              {oggi
                ? <Kpi etichetta="Ancora aperti" valore={euro(r.aperti.valoreCents)} nota={`${r.aperti.tavoli} tavoli · ${r.aperti.coperti} coperti`} />
                : <Kpi etichetta="Periodo prima" valore={rp ? euro(rp.incassoCents) : '–'} nota={`${etichettaPeriodo(prima)}${rp ? ` · ${rp.coperti} coperti` : ''}`} />}
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <Pannello titolo="Pagamenti">
                {Object.keys(r.perPagamento).length === 0 ? <Niente /> : (
                  <Barre righe={Object.entries(r.perPagamento).map(([k, v]) => ({ nome: PAGAMENTI[k as TipoPagamento] ?? k, valore: v ?? 0 }))} />
                )}
                <dl className="mt-4 grid grid-cols-2 gap-y-1 border-t border-border pt-3 text-sm">
                  <dt className="text-text-muted">Sconti fatti</dt><dd className="text-right tabular-nums">{euro(r.scontiCents)}</dd>
                  <dt className="text-text-muted">Resi</dt><dd className="text-right tabular-nums">{r.resi} · {euro(r.resiCents)}</dd>
                  <dt className="text-text-muted">Scontrini annullati</dt><dd className="text-right tabular-nums">{r.annullati} · {euro(r.annullatiCents)}</dd>
                  <dt className="text-text-muted">Piatti stornati</dt><dd className="text-right tabular-nums">{r.storni.quantita} · {euro(r.storni.importoCents)}</dd>
                  <dt className="text-text-muted">Proforma (non incassati)</dt><dd className="text-right tabular-nums">{r.proforma.conti} · {euro(r.proforma.valoreCents)}</dd>
                  <dt className="text-text-muted">Conti eliminati</dt><dd className="text-right tabular-nums">{r.eliminati}</dd>
                </dl>
                {r.proforma.elenco.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-sm" aria-label="Proforma">
                    {r.proforma.elenco.map((p) => (
                      <li key={p.comandaId} className="flex items-baseline gap-2">
                        <span className="tabular-nums text-text-muted">{ora(p.quando)}</span>
                        <span className="flex-1 truncate">{nomeTavolo(p.comandaId)} · {p.motivo}{p.nome ? ` · ${p.nome}` : ''}</span>
                        <span className="font-semibold tabular-nums">{euro(p.totaleCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Pannello>
              <Pannello titolo="Per sala">
                {r.perSala.length === 0 ? <Niente /> : <Barre righe={r.perSala.map((s) => ({ nome: s.nome, valore: s.incassoCents, nota: `${s.coperti} cop.` }))} />}
              </Pannello>
              <Pannello titolo="Per cameriere">
                {r.perOperatore.length === 0 ? <Niente /> : <Barre righe={r.perOperatore.map((s) => ({ nome: s.nome, valore: s.incassoCents, nota: `${s.conti} ${s.conti === 1 ? 'conto' : 'conti'}` }))} />}
              </Pannello>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Pannello titolo="Carte per POS">
                {r.perPos.length === 0 ? <Niente /> : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-text-muted"><th className="pb-2 font-semibold">POS</th><th className="pb-2 text-right font-semibold">Pagamenti</th><th className="pb-2 text-right font-semibold">Conti</th><th className="pb-2 text-right font-semibold">Mance</th><th className="pb-2 text-right font-semibold">Sul POS</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {r.perPos.map((x) => (
                        <tr key={x.posId}>
                          <td className="py-2 font-semibold">{nomePos(x.posId)}</td>
                          <td className="py-2 text-right tabular-nums">{x.transazioni}</td>
                          <td className="py-2 text-right tabular-nums">{euro(x.incassoCents)}</td>
                          <td className="py-2 text-right tabular-nums">{x.manciaCents ? euro(x.manciaCents) : '–'}</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{euro(x.incassoCents + x.manciaCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-3 text-xs text-text-muted">“Sul POS” è quello che devi ritrovare nella chiusura di ogni POS. Le mance non sono nello scontrino né nell’incasso.</p>
              </Pannello>
              <Pannello titolo={`Mance con carta${r.mance.totaleCents ? ` · ${euro(r.mance.totaleCents)}` : ''}`}>
                {r.mance.perOperatore.length === 0 ? <Niente /> : <Barre righe={r.mance.perOperatore.map((x) => ({ nome: x.nome, valore: x.manciaCents }))} />}
                <p className="mt-3 text-xs text-text-muted">{r.mance.transazioni} {r.mance.transazioni === 1 ? 'pagamento' : 'pagamenti'} con mancia. Divise per chi ha aperto il conto: da girare al personale (le mance ai dipendenti hanno la tassazione agevolata, chiedi al consulente del lavoro).</p>
              </Pannello>
            </div>

            <Pannello titolo={unGiorno ? 'Incasso per ora' : 'Incasso per giorno'}>
              <Colonne punti={unGiorno
                ? oreServizio(r.perOra).map((x) => ({ etichetta: `${x.ora}`, valore: x.incassoCents }))
                : r.perGiorno.map((x) => ({ etichetta: etichettaGiorno(x.giorno), valore: x.incassoCents }))} />
            </Pannello>

            <div className="grid gap-6 lg:grid-cols-2">
              <Pannello titolo="Piatti più venduti">
                {r.piatti.length === 0 ? <Niente /> : (
                  <ol className="divide-y divide-border text-sm">
                    {r.piatti.slice(0, 12).map((p, i) => (
                      <li key={p.articoloId} className="flex items-center gap-3 py-2">
                        <span className="w-5 text-right font-mono text-text-muted">{i + 1}</span>
                        <span className="flex-1 truncate"><span className="font-semibold">{p.descrizione}</span> <span className="text-text-muted">· {p.categoria}</span></span>
                        <span className="tabular-nums text-text-muted">×{p.quantita}</span>
                        <span className="w-20 text-right font-semibold tabular-nums">{euro(p.importoCents)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </Pannello>
              <Pannello titolo="Per categoria">
                {r.perCategoria.length === 0 ? <Niente /> : <Barre righe={r.perCategoria.map((c) => ({ nome: c.nome, valore: c.importoCents, colore: c.colore, nota: `×${c.quantita}` }))} />}
              </Pannello>
            </div>

            <Pannello titolo={`Scontrini${oggi ? ' di oggi' : ''}`}>
              {scontrini.some((d) => d.stato === 'emesso') && (
                <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
                  {scelti ? (
                    <>
                      <span className="flex-1 text-sm text-text-muted">Scegli gli scontrini dello stesso cliente: una fattura sola per tutti.</span>
                      <Pulsante taglia="md" onClick={() => setScelti(null)}>Annulla</Pulsante>
                      <Pulsante taglia="md" variante="primario" disabled={scelti.length < 2}
                        onClick={() => setFattura(scontrini.filter((d) => scelti.includes(d.id)))}>Fattura su {scelti.length} scontrini</Pulsante>
                    </>
                  ) : (
                    <Pulsante taglia="md" icona={<FileText size={16} weight="bold" aria-hidden="true" />} onClick={() => setScelti([])}>Fattura riepilogativa</Pulsante>
                  )}
                </div>
              )}
              {scontrini.length === 0 ? <Niente testo="Nessuno scontrino emesso." /> : (
                <ul className="divide-y divide-border">
                  {scontrini.slice(0, 200).map((d) => (
                    <li key={d.id} className={`flex items-center gap-3 py-2.5 ${d.stato === 'annullato' ? 'opacity-50' : ''}`}>
                      {scelti && d.stato === 'emesso' && d.tipo !== 'fattura' ? (
                        <input type="checkbox" aria-label={`Scegli lo scontrino ${d.rtDocNumero ?? ''} · ${nomeTavolo(d.comandaId)}`} checked={scelti.includes(d.id)}
                          onChange={(e) => setScelti(e.target.checked ? [...scelti, d.id] : scelti.filter((x) => x !== d.id))} className="h-6 w-6 flex-none accent-[var(--c-accent)]" />
                      ) : <Receipt size={20} weight="duotone" aria-hidden="true" className="flex-none text-text-muted" />}
                      <span className="flex-1">
                        <span className="block font-semibold">
                          {d.tipo === 'fattura' ? 'Fattura al conto' : d.tipo === 'reso' ? 'Reso' : d.rtDocNumero ? `N. ${d.rtZNumero ?? '–'}-${String(d.rtDocNumero).padStart(4, '0')}` : 'Scontrino'}{d.tipo === 'reso' ? (d.rtDocNumero ? ` n. ${d.rtZNumero}-${String(d.rtDocNumero).padStart(4, '0')}` : '') : ` · ${nomeTavolo(d.comandaId)}`}
                        </span>
                        <span className="block text-sm text-text-muted">
                          {unGiorno ? ora(d.createdAt) : new Date(d.createdAt).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          {' · '}{d.pagamenti.map((p) => PAGAMENTI[p.tipo]).join(' + ')}
                          {d.scontoCents ? ` · sconto ${euro(d.scontoCents)}` : ''}
                          {d.tipo === 'fattura' ? ' · senza scontrino, fuori corrispettivi' : ''}
                          {d.stato === 'annullato' ? ' · annullato' : ''}
                        </span>
                      </span>
                      <span className={`font-semibold tabular-nums ${d.stato === 'annullato' ? 'line-through' : ''} ${d.tipo === 'reso' ? 'text-danger' : ''}`}>{d.tipo === 'reso' ? '−' : ''}{euro(d.totaleCents)}</span>
                      {d.stato === 'emesso' && !scelti && fatturaDi(d) && (
                        <Pulsante taglia="md" icona={<DownloadSimple size={16} weight="bold" aria-hidden="true" />}
                          onClick={() => { const f = fatturaDi(d)!; scaricaFile(nomeFile(f, fiscali), f.xml); }}>XML fatt. {fatturaDi(d)!.numero}</Pulsante>
                      )}
                      {d.stato === 'emesso' && d.tipo === 'documento_commerciale' && !scelti && !fatturaDi(d) && (
                        <Pulsante taglia="md" icona={<FileText size={16} weight="bold" aria-hidden="true" />} onClick={() => setFattura(d)}>Fattura</Pulsante>
                      )}
                      {d.stato === 'emesso' && d.tipo === 'documento_commerciale' && responsabile && (
                        <Pulsante taglia="md" onClick={() => setReso(d)}>Reso</Pulsante>
                      )}
                      {d.stato === 'emesso' && d.tipo === 'documento_commerciale' && oggi && responsabile && (
                        <Pulsante taglia="md" icona={<ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />} onClick={() => setAnnulla(d)}>Annulla</Pulsante>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Pannello>
          </>)}
          </>}
        </div>
      </main>
      {fattura && <FoglioFattura documento={fattura} tavolo={Array.isArray(fattura) ? `${fattura.length} scontrini` : nomeTavolo(fattura.comandaId)}
        clienteIdIniziale={Array.isArray(fattura) ? undefined : dati?.comande.find((c) => c.id === fattura.comandaId)?.clienteId}
        onChiudi={() => { setFattura(null); setScelti(null); db.fatture(400).then(setFatture).catch(() => undefined); }} />}
      {reso && <FoglioReso documento={reso} tavolo={nomeTavolo(reso.comandaId)} onChiudi={() => { setReso(null); void carica(); }} />}
      {annulla && <FoglioAnnullo documento={annulla} tavolo={nomeTavolo(annulla.comandaId)} onChiudi={() => { setAnnulla(null); void carica(); }} />}
      {chiusura && r && <FoglioChiusura totali={totaliChiusura(r)} incasso={giornata ? giornata.incassoAperto : r.incassoCents} aperti={r.aperti.tavoli} giornata={giornata} onChiudi={() => { setChiusura(false); void carica(); }} />}
    </div>
  );
}

function FoglioAnnullo({ documento, tavolo, onChiudi }: { documento: Documento; tavolo: string; onChiudi: () => void }) {
  const { db, operatore } = useApp();
  const { esegui, inCorso } = useAzione();
  const [chiave] = useState(nuovaChiave);
  const vai = async () => {
    const ok = await esegui(() => db.annullaDocumento(documento.id, chiave, operatore ?? undefined), 'Annullo inviato alla cassa');
    if (ok) onChiudi();
  };
  return (
    <Foglio aperto onChiudi={onChiudi} titolo="Annullare lo scontrino?" piede={<>
      <span className="flex-1" />
      <Pulsante taglia="md" onClick={onChiudi}>No</Pulsante>
      <Pulsante variante="pericolo" taglia="md" caricamento={inCorso} onClick={() => void vai()}>Sì, annulla {euro(documento.totaleCents)}</Pulsante>
    </>}>
      <p className="text-base">Scontrino del <strong>{tavolo}</strong> delle {ora(documento.createdAt)}, {euro(documento.totaleCents)}.</p>
      <p className="mt-3 text-sm text-text-muted">
        La cassa fiscale stampa un documento di annullo collegato allo scontrino. Si fa solo nella stessa giornata, prima della chiusura.
        Se il cliente deve pagare di nuovo, riapri il conto dalla sala.
      </p>
    </Foglio>
  );
}

/** Reso parziale: il cliente riporta o non ha avuto alcune cose. Documento di reso collegato allo scontrino. */
function FoglioReso({ documento, tavolo, onChiudi }: { documento: Documento; tavolo: string; onChiudi: () => void }) {
  const { db, operatore } = useApp();
  const { esegui, inCorso } = useAzione();
  const [chiave] = useState(nuovaChiave);
  const [qta, setQta] = useState<number[]>(documento.righe.map(() => 0));
  const [rimborso, setRimborso] = useState<'contanti' | 'carta'>(documento.pagamenti.some((p) => p.tipo === 'contanti') ? 'contanti' : 'carta');
  const lordoTot = documento.righe.reduce((t, r) => t + Math.round(r.prezzoUnitarioCents * r.quantita), 0);
  const lordo = documento.righe.reduce((t, r, i) => t + Math.round(r.prezzoUnitarioCents * qta[i]), 0);
  const totale = lordo - (documento.scontoCents && lordoTot ? Math.round((documento.scontoCents * lordo) / lordoTot) : 0);
  const vai = async () => {
    const ok = await esegui(() => db.resoDocumento(documento.id, qta.map((q, i) => ({ indice: i, quantita: q })).filter((x) => x.quantita > 0), rimborso, chiave, operatore ?? undefined), 'Reso inviato alla cassa');
    if (ok) onChiudi();
  };
  return (
    <Foglio aperto onChiudi={onChiudi} titolo="Reso di una parte" piede={<>
      <span className="flex-1 text-base font-semibold">Da rendere <span className="tabular-nums">{euro(totale)}</span></span>
      <Pulsante taglia="md" onClick={onChiudi}>Annulla</Pulsante>
      <Pulsante variante="pericolo" taglia="md" disabled={totale <= 0} caricamento={inCorso} onClick={() => void vai()}>Fai il reso</Pulsante>
    </>}>
      <p className="mb-4 text-sm text-text-muted">Scontrino del {tavolo} delle {ora(documento.createdAt)}, {euro(documento.totaleCents)}. Scegli cosa rendere: la cassa fiscale stampa un documento di reso collegato a questo scontrino.</p>
      <ul className="mb-5 flex flex-col gap-2">
        {documento.righe.map((r, i) => (
          <li key={i} className="flex items-center gap-3 rounded-md bg-bg px-3 py-2">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.descrizione}</span><span className="text-sm text-text-muted">{r.quantita} × {euro(r.prezzoUnitarioCents)}</span></span>
            <button type="button" aria-label={`Meno ${r.descrizione}`} disabled={qta[i] <= 0} onClick={() => setQta(qta.map((q, j) => (j === i ? q - 1 : q)))} className="premibile grid h-10 w-10 place-items-center rounded-md bg-surface-2 text-xl font-semibold disabled:opacity-40">−</button>
            <output className="w-6 text-center text-lg font-bold tabular-nums">{qta[i]}</output>
            <button type="button" aria-label={`Più ${r.descrizione}`} disabled={qta[i] >= r.quantita} onClick={() => setQta(qta.map((q, j) => (j === i ? q + 1 : q)))} className="premibile grid h-10 w-10 place-items-center rounded-md bg-surface-2 text-xl font-semibold disabled:opacity-40">+</button>
          </li>
        ))}
      </ul>
      <Segmenti etichetta="Rimborso" valore={rimborso} onCambia={setRimborso} opzioni={[{ valore: 'contanti', testo: 'In contanti' }, { valore: 'carta', testo: 'Sulla carta' }]} />
    </Foglio>
  );
}

function FoglioChiusura({ totali, incasso, aperti, giornata, onChiudi }: { totali: object; incasso: number; aperti: number; giornata: ReturnType<typeof useGiornata>; onChiudi: () => void }) {
  const { db, operatore } = useApp();
  const { esegui, inCorso } = useAzione();
  const [chiave] = useState(nuovaChiave);
  const vuota = giornata != null && giornata.scontriniAperti === 0;
  const [confermaVuota, setConfermaVuota] = useState(false);
  // Le fatture non passano dal registratore: lo Z non le riporta. Si stampa a parte un riepilogo non fiscale.
  const [fattureGiorno, setFattureGiorno] = useState<Fattura[]>([]);
  const [stampaFatture, setStampaFatture] = useState(true);
  const giorno = giornata?.gestione ?? giornoServizioOggi();
  useEffect(() => { db.fatture(10).then((f) => setFattureGiorno(f.filter((x) => x.data === giorno && x.stato !== 'annullata'))).catch(() => undefined); }, [db, giorno]);
  const totFatture = fattureGiorno.reduce((t, f) => t + f.totaleCents, 0);
  const vai = async () => {
    if (vuota && !confermaVuota) { setConfermaVuota(true); return; }
    const ok = await esegui(() => db.chiusuraFiscale(totali, chiave, operatore ?? undefined), 'Chiusura inviata alla cassa');
    if (ok && fattureGiorno.length && stampaFatture) {
      const righe: RigaTicket[] = [
        { k: 'testo', testo: 'RIEPILOGO FATTURE', allinea: 'centro', grassetto: true, doppiaAltezza: true },
        { k: 'testo', testo: `del ${new Date(giorno + 'T12:00:00').toLocaleDateString('it-IT')}`, allinea: 'centro' },
        { k: 'separatore' },
        ...[...fattureGiorno].sort((a, b) => a.numero - b.numero).map((f) => ({ k: 'coppia' as const, sx: `N. ${f.numero}/${f.anno} ${f.intestatario ?? ''}`.slice(0, 30), dx: euro(f.totaleCents, false) })),
        { k: 'separatore' },
        { k: 'coppia', sx: `TOTALE (${fattureGiorno.length})`, dx: euro(totFatture, false), grassetto: true },
        { k: 'testo', testo: 'Documento non fiscale. Lo Z riporta solo gli scontrini: le fatture fatte al conto non ci sono; quelle fatte da uno scontrino ci sono gia come scontrino.', allinea: 'centro' },
      ];
      await esegui(() => db.stampaNonFiscale({ titolo: 'Riepilogo fatture', righe, taglio: true }, nuovaChiave()));
    }
    if (ok) onChiudi();
  };
  return (
    <Foglio aperto onChiudi={onChiudi} titolo={giornata ? `Chiusura di ${nomeGiorno(giornata.gestione)}` : 'Chiusura fiscale (Z)'} piede={<>
      <span className="flex-1" />
      <Pulsante taglia="md" onClick={onChiudi}>Non ora</Pulsante>
      <Pulsante variante={vuota && confermaVuota ? 'pericolo' : 'primario'} taglia="md" caricamento={inCorso} onClick={() => void vai()}>{vuota && confermaVuota ? 'Sì, chiudi lo stesso' : 'Chiudi la giornata'}</Pulsante>
    </>}>
      {vuota ? (
        <p role="alert" className="rounded-md border border-warning px-3 py-2 text-base">
          <strong>Non c’è nessuno scontrino da chiudere</strong>{giornata?.ultimaZ ? ` dall’ultima chiusura (${new Date(giornata.ultimaZ).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })})` : ''}.
          La chiusura si fa <strong>una volta, a fine serata</strong>: se la fai adesso esce uno Z a zero e quella vera la rifai stasera.
        </p>
      ) : (
        <p className="text-base">{giornata?.scontriniAperti ?? ''} {giornata ? (giornata.scontriniAperti === 1 ? 'scontrino da chiudere' : 'scontrini da chiudere') : 'Incasso della giornata'}: <strong className="tabular-nums">{euro(incasso)}</strong>.</p>
      )}
      {fattureGiorno.length > 0 && (
        <div className="mt-3 rounded-md bg-bg px-3 py-2.5 text-sm">
          <p><strong>{fattureGiorno.length} {fattureGiorno.length === 1 ? 'fattura' : 'fatture'} di oggi · {euro(totFatture)}</strong>. Lo Z riporta solo gli scontrini: le fatture fatte al conto non ci sono, quelle fatte da uno scontrino ci sono già come scontrino.</p>
          <label className="mt-2 flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={stampaFatture} onChange={(e) => setStampaFatture(e.target.checked)} className="h-5 w-5 accent-[var(--c-accent)]" />
            Stampa dopo lo Z il riepilogo delle fatture (non fiscale)
          </label>
        </div>
      )}
      {aperti > 0 && (
        <p role="alert" className="mt-3 rounded-md border border-warning px-3 py-2 text-sm">
          Ci sono ancora <strong>{aperti} tavoli aperti</strong>. Dopo la chiusura i loro scontrini finiranno nella giornata di domani.
        </p>
      )}
      <p className="mt-3 text-sm text-text-muted">
        La cassa fiscale stampa lo Z e invia i corrispettivi all'Agenzia delle Entrate. Si fa una volta al giorno, a fine servizio. Non si può annullare.
      </p>
    </Foglio>
  );
}

function Kpi({ etichetta, valore, nota, grande, confronto, confrontoSu }: {
  etichetta: string; valore: string; nota?: string; grande?: boolean; confronto?: { testo: string; su: boolean }; confrontoSu?: string;
}) {
  return (
    <div className="bg-surface px-4 py-4">
      <p className="flex items-baseline gap-2 text-sm font-semibold text-text-muted">{etichetta}
        {confronto && <span className={`rounded-pill px-2 py-0.5 text-xs font-bold ${confronto.su ? 'bg-[color-mix(in_srgb,var(--c-success)_18%,transparent)] text-success' : 'bg-[color-mix(in_srgb,var(--c-danger)_18%,transparent)] text-danger'}`}
          title="Rispetto al periodo prima">{confronto.testo}{confrontoSu ? ` ${confrontoSu}` : ''}</span>}
      </p>
      <p className={`mt-1 font-bold tabular-nums tracking-tight ${grande ? 'text-3xl tracking-[-0.02em] text-accent' : 'text-2xl'}`}>{valore}</p>
      {nota && <p className="mt-0.5 text-sm text-text-muted">{nota}</p>}
    </div>
  );
}

function Pannello({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="mb-3 text-base font-bold">{titolo}</h2>
      {children}
    </section>
  );
}

const Niente = ({ testo = 'Ancora niente in questo periodo.' }: { testo?: string }) => <p className="py-4 text-sm text-text-muted">{testo}</p>;

function Barre({ righe }: { righe: { nome: string; valore: number; nota?: string; colore?: string }[] }) {
  const max = Math.max(1, ...righe.map((x) => x.valore));
  const ordinate = [...righe].sort((a, b) => b.valore - a.valore);
  return (
    <ul className="flex flex-col gap-2.5">
      {ordinate.map((x) => (
        <li key={x.nome}>
          <div className="mb-1 flex items-baseline gap-2 text-sm">
            <span className="flex-1 truncate font-semibold">{x.nome}</span>
            {x.nota && <span className="text-text-muted">{x.nota}</span>}
            <span className="tabular-nums">{euro(x.valore)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(x.valore / max) * 100}%`, ...(x.colore ? { backgroundColor: x.colore } : {}) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Colonne({ punti }: { punti: { etichetta: string; valore: number }[] }) {
  if (!punti.some((p) => p.valore > 0)) return <Niente />;
  const max = Math.max(1, ...punti.map((p) => p.valore));
  return (
    <div className="flex h-40 items-end gap-1" role="img" aria-label="Grafico degli incassi">
      {punti.map((p) => (
        <div key={p.etichetta} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${p.etichetta}: ${euro(p.valore)}`}>
          <div className="w-full rounded-t-sm bg-accent" style={{ height: `${Math.max(p.valore ? 2 : 0, (p.valore / max) * 100)}%` }} />
          <span className="text-[11px] tabular-nums text-text-muted">{p.etichetta}</span>
        </div>
      ))}
    </div>
  );
}
