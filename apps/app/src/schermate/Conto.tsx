import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bank, CheckCircle, CreditCard, HandHeart, Money, Percent, Plus, Printer, Ticket, Trash, Warning } from '@phosphor-icons/react';
import { EliminaConto, Proforma } from './ChiudiSenzaIncasso';
import { PannelloPagamento } from './Pagamento';
import { FatturaCreata } from './Fattura';
import { FoglioAggiungiAlConto } from './AggiungiAlConto';
import { type RigaComanda, nomeConto, percentualiTheFork, scontoTheFork, totaleCibo, restiSeparato, calcolaConto, dividiAllaRomana, euro, importoRiga, nomeCliente, type Cliente, type Documento, type Fattura, type ScontoConto, type Pagamento, type TipoPagamento } from '@gr/core';
import { nuovaChiave, useApp, useAzione, useDati } from '../dati/contesto';
import { Testata } from '../ui/Testata';
import { Foglio, Icona, Pulsante, Spinner, useConferma } from '../ui/primitivi';
import { FoglioRigaInviata } from './Comanda';
import { CampoEuro } from '../ui/campi';

const NOME_METODO: Partial<Record<TipoPagamento, string>> = { contanti: 'Contanti', carta: 'Carta', buono_pasto: 'Buono' };

// S13 + S14 + S15: conto, divisione alla romana, pagamento, scontrino dall'Epson.
export function Conto() {
  const { id = '' } = useParams();
  const { db, toast, operatore } = useApp();
  const { esegui } = useAzione();
  const nav = useNavigate();
  const { comanda, righe, documenti, setup } = useDati((d) => ({ comanda: d.comanda(id), righe: d.righe(id), documenti: d.documenti(id), setup: d.setup() }));
  const [modo, setModo] = useState<'unico' | 'romana' | 'separato'>('unico');
  const [sel, setSel] = useState<Record<string, number>>({});
  const [copSel, setCopSel] = useState<number | null>(null);
  const [persone, setPersone] = useState(Math.max(2, comanda?.coperti || 2));
  // Lo sconto vive sulla comanda: resta uguale fra una quota e l'altra, anche cambiando dispositivo.
  const sconto = comanda?.sconto ?? null;
  const setSconto = (s: ScontoConto | null) => void esegui(() => db.impostaSconto(id, s));
  const [scontoAperto, setScontoAperto] = useState(false);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [senzaIncasso, setSenzaIncasso] = useState<'proforma' | 'elimina' | null>(null);
  // Fattura fatta al conto: il foglio (scarica XML, copia di cortesia) resta aperto anche se il conto si è chiuso.
  const [aggiungi, setAggiungi] = useState(false);
  // Durante la fattura al conto il conto si chiude subito: non si torna in sala finché non si chiude il foglio della fattura.
  const fatturando = useRef(false);
  const [fatturaFatta, setFatturaFatta] = useState<{ fattura: Fattura; cliente: Cliente } | null>(null);
  useEffect(() => {
    if (!comanda?.clienteId) return;
    let v = true; db.cliente(comanda.clienteId).then((c) => v && setCliente(c)).catch(() => undefined); return () => { v = false; };
  }, [comanda?.clienteId, db]);

  const conto = useMemo(() => calcolaConto(righe, comanda?.coperti ?? 0, setup.locale.copertoCents), [righe, comanda, setup]);
  const emessi = documenti.filter((d) => d.stato === 'emesso');
  const [rigaScelta, setRigaScelta] = useState<RigaComanda | null>(null);
  const confermaRiga = useConferma();
  const inCorso = documenti.find((d) => d.stato === 'in_emissione');
  const daVerificare = documenti.find((d) => d.stato === 'da_verificare');
  const ultimoErrore = [...documenti].reverse().find((d) => d.stato === 'errore');

  const quoteEmesse = emessi.filter((d) => d.quota);
  const partiEmesse = emessi.filter((d) => d.parte);
  const romanaBloccata = quoteEmesse.length > 0;
  const separatoBloccato = partiEmesse.length > 0;
  const nQuote = romanaBloccata ? quoteEmesse[0].quota!.di : persone;
  const modoEff = romanaBloccata ? 'romana' : separatoBloccato ? 'separato' : modo;
  // Conto separato: cosa resta da pagare e cosa paga chi è davanti alla cassa adesso.
  const resti = useMemo(() => restiSeparato(righe, comanda?.coperti ?? 0, documenti), [righe, comanda?.coperti, documenti]);
  const copScelti = Math.min(copSel ?? Math.min(1, resti.coperti), resti.coperti);
  const unitario = (r: RigaComanda) => r.prezzoUnitarioCents + r.varianti.reduce((t, v) => t + v.deltaCents, 0);
  const totaleSel = righe.reduce((t, r) => t + Math.round(unitario(r) * Math.min(sel[r.id] ?? 0, resti.righe.get(r.id) ?? 0)), 0) + copScelti * setup.locale.copertoCents;
  const restaSeparato = [...resti.righe.values()].some((q) => q > 0) || resti.coperti > 0;
  // Sconto: sul conto unico e alla romana (si divide il totale già scontato). Separato: vedi scontoParte.
  const theFork = !!(sconto?.soloCibo && sconto.pct);
  const scontoTot = !sconto ? 0 : theFork ? scontoTheFork(setup, righe, sconto.pct!) : sconto.pct ? Math.round((conto.totaleCents * sconto.pct) / 100) : sconto.cents ?? 0;
  const scontoCents = modoEff !== 'separato' ? Math.min(scontoTot, conto.totaleCents) : 0;
  const quote = modoEff === 'romana' ? dividiAllaRomana(conto.totaleCents - scontoCents, nQuote) : [conto.totaleCents - scontoCents];
  const prossima = modoEff === 'romana' ? (Array.from({ length: nQuote }, (_, i) => i + 1).find((i) => !quoteEmesse.some((d) => d.quota!.indice === i)) ?? null)
    : modoEff === 'separato' ? (restaSeparato ? 1 : null) : 1;
  const righeSel = righe.filter((r) => (sel[r.id] ?? 0) > 0).map((r) => ({ ...r, quantita: Math.min(sel[r.id] ?? 0, resti.righe.get(r.id) ?? 0) }));
  // Separato: TheFork e sconto in % valgono sui piatti di chi paga; uno sconto in euro va a chi paga per primo dopo averlo messo
  // (es. arrotondamento), finché non è usato tutto. Uno scontrino non può andare a zero.
  const scontoEuroUsato = partiEmesse.reduce((t, d) => t + d.scontoCents, 0);
  const scontoParteGrezzo = modoEff !== 'separato' || !sconto || totaleSel <= 0 ? 0
    : theFork ? scontoTheFork(setup, righeSel, sconto.pct!)
    : sconto.pct ? Math.round((totaleSel * sconto.pct) / 100)
    : Math.max(0, (sconto.cents ?? 0) - scontoEuroUsato);
  const scontoParte = Math.min(scontoParteGrezzo, Math.max(0, totaleSel - 1));
  const scontoVisto = modoEff === 'separato' ? (sconto ? Math.min(scontoTot, conto.totaleCents) : 0) : scontoCents;
  // Tavolata in cui qualcuno ha già pagato: quanto resta da pagare (per il proforma del resto).
  const pagatoFinora = emessi.filter((d) => d.tipo === 'documento_commerciale' || d.tipo === 'fattura').reduce((t, d) => t + d.totaleCents + d.scontoCents, 0);
  const residuo = Math.max(0, conto.totaleCents - pagatoFinora);
  const daIncassare = modoEff === 'separato' ? totaleSel - scontoParte : prossima ? quote[prossima - 1] : 0;

  useEffect(() => {
    if (comanda?.stato === 'chiusa' && !comanda.proforma && !fatturaFatta && !fatturando.current) {
      toast({ testo: comanda.tavoloId ? 'Conto chiuso. Il tavolo è libero.' : 'Incassato.', tipo: 'ok' });
      nav('/sala', { replace: true });
    }
  }, [comanda?.stato, fatturaFatta]);

  if (fatturaFatta && (!comanda || comanda.stato === 'chiusa')) return (
    <main className="h-full bg-bg"><FatturaCreata fattura={fatturaFatta.fattura} cliente={fatturaFatta.cliente} onChiudi={() => { setFatturaFatta(null); nav('/sala', { replace: true }); }} /></main>
  );
  if (!fatturaFatta && fatturando.current) return <main className="grid h-full place-items-center bg-bg"><Spinner /></main>;
  if (!comanda) return <main className="p-8 text-text"><Link className="underline" to="/sala">Torna alla sala</Link></main>;

  const incassa = (pagamenti: Pagamento[], lotteria?: string, intestatario?: Cliente) => esegui(async () => {
    if (!prossima) return;
    const inc = {
      pagamenti,
      quota: modoEff === 'romana' ? { indice: prossima, di: nQuote } : undefined,
      parte: modoEff === 'separato'
        ? { righe: Object.entries(sel).map(([rid, q]) => ({ id: rid, quantita: Math.min(q, resti.righe.get(rid) ?? 0) })).filter((x) => x.quantita > 0), coperti: copScelti }
        : undefined,
      scontoCents: (modoEff === 'separato' ? scontoParte : scontoCents) || undefined,
      lotteria,
    };
    if (intestatario) {
      fatturando.current = true;
      try {
        const r = await db.incassaConFattura(comanda.id, inc, intestatario, nuovaChiave(), operatore ?? undefined);
        setFatturaFatta({ fattura: r.fattura, cliente: intestatario });
      } finally { fatturando.current = false; }
    } else await db.incassa(comanda.id, inc, nuovaChiave(), operatore ?? undefined);
    setSel({}); setCopSel(null);
  });

  const statoQuota = (i: number): { testo: string; doc?: Documento; tono: 'ok' | 'attivo' | 'errore' | 'attesa' } => {
    const d = documenti.filter((x) => x.quota?.indice === i).at(-1);
    if (d?.stato === 'emesso') return { testo: `${NOME_METODO[d.pagamenti[0]?.tipo] ?? 'Pagata'} · n. ${d.rtDocNumero ?? ''}`, doc: d, tono: 'ok' };
    if (d?.stato === 'in_emissione') return { testo: 'In stampa', doc: d, tono: 'attivo' };
    if (d?.stato === 'da_verificare') return { testo: 'Da verificare', doc: d, tono: 'errore' };
    return { testo: i === prossima ? 'Si paga ora' : 'Da pagare', tono: i === prossima ? 'attivo' : 'attesa' };
  };


  return (
    <div className="flex h-full flex-col bg-bg text-text">
      <Testata indietro={`/comanda/${comanda.id}`} titolo={`Conto · ${nomeConto(setup, comanda)}`} sotto={comanda.tavoloId ? (comanda.coperti ? `${comanda.coperti} coperti` : "bar · senza coperto") : undefined} />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <section aria-label="Dividi il conto" className="flex min-w-0 flex-none flex-col gap-5 p-4 md:flex-1 md:overflow-y-auto md:p-6">
          <div role="radiogroup" aria-label="Come si paga" className="flex w-max gap-1 rounded-pill bg-surface p-1">
            {(['unico', 'romana', 'separato'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={modoEff === m} disabled={romanaBloccata || separatoBloccato}
                onClick={() => setModo(m)} className={`premibile h-11 rounded-pill px-3 text-sm font-semibold disabled:cursor-not-allowed sm:px-5 sm:text-[15px] ${modoEff === m ? 'bg-accent text-on-accent' : 'text-text-muted'}`}>
                {m === 'unico' ? 'Conto unico' : m === 'romana' ? 'Alla romana' : 'Separato'}</button>
            ))}
          </div>

          {modoEff === 'romana' && (
            <>
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-base font-semibold">Persone</span>
                <button type="button" aria-label="Meno persone" disabled={romanaBloccata} onClick={() => setPersone((p) => Math.max(2, p - 1))} className="premibile h-12 w-12 rounded-md bg-surface-2 text-xl font-semibold disabled:opacity-40">−</button>
                <output className="w-8 text-center text-xl font-bold tabular-nums">{nQuote}</output>
                <button type="button" aria-label="Più persone" disabled={romanaBloccata} onClick={() => setPersone((p) => Math.min(30, p + 1))} className="premibile h-12 w-12 rounded-md bg-surface-2 text-xl font-semibold disabled:opacity-40">+</button>
                <span className="text-sm text-text-muted">{euro(quote[0])} a testa{quote.at(-1) !== quote[0] ? `, l’ultima ${euro(quote.at(-1)!)}` : ''}</span>
              </div>
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                {quote.map((q, i) => {
                  const st = statoQuota(i + 1);
                  return (
                    <li key={i} className={`flex flex-col gap-1 rounded-lg border p-3 ${st.tono === 'ok' ? 'border-success' : st.tono === 'attivo' ? 'border-focus bg-surface-2' : st.tono === 'errore' ? 'border-danger' : 'border-border bg-surface'}`}>
                      <span className="text-xs font-semibold text-text-muted">Quota {i + 1}</span>
                      <span className="text-lg font-bold tabular-nums">{euro(q)}</span>
                      <span className={`flex items-center gap-1 text-xs font-bold ${st.tono === 'ok' ? 'text-success' : st.tono === 'errore' ? 'text-danger' : st.tono === 'attivo' ? 'text-focus' : 'text-text-muted'}`}>
                        {st.tono === 'ok' && <CheckCircle size={14} weight="fill" aria-hidden />}{st.testo}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </>
          )}

          {modoEff === 'separato' && (
            <ContoSeparato righe={righe} resti={resti} sel={sel} setSel={setSel} copertoCents={setup.locale.copertoCents}
              copScelti={copScelti} setCopSel={setCopSel} pagate={partiEmesse.length} totaleSel={totaleSel - scontoParte} unitario={unitario} scontato={scontoParte > 0} />
          )}

          <div className="flex flex-1 flex-col rounded-lg bg-surface p-4 md:p-5">
            <div className="mb-2 flex items-center gap-2">
              <h2 className="flex-1 text-sm font-semibold text-text-muted">Riepilogo</h2>
              {!inCorso && !daVerificare && (
                <Pulsante taglia="md" icona={<Plus size={16} weight="bold" aria-hidden />} onClick={() => setAggiungi(true)}>Aggiungi</Pulsante>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {!emessi.length && <p className="-mt-1 mb-1 text-xs text-text-muted">Tocca un piatto per cambiarne il prezzo, toglierlo dal conto o offrirlo.</p>}
              {righe.filter((r) => r.stato !== 'stornata').map((r) => (
                <button key={r.id} type="button" disabled={!!emessi.length} onClick={() => setRigaScelta(r)}
                  aria-label={`${r.quantita} ${r.descrizione}, ${euro(importoRiga(r))}. Tocca per togliere o offrire`}
                  className="premibile -mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-1 text-left text-[15px] tabular-nums enabled:hover:bg-bg disabled:cursor-default">
                  <span>{r.quantita} × {r.descrizione}{r.omaggio ? <span className="ml-1 text-xs font-semibold text-success">offerto</span> : null}</span>
                  <span className="flex items-center gap-2">{euro(importoRiga(r), false)}{!emessi.length && <Trash size={16} weight="bold" aria-hidden className="text-text-muted" />}</span>
                </button>
              ))}
              {comanda.tavoloId && setup.locale.copertoCents > 0 && (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[15px] tabular-nums text-text-muted">
                  {comanda.coperti > 0
                    ? <span>{comanda.coperti} × Coperto</span>
                    : <span className="font-semibold text-success">Bar · senza coperto</span>}
                  <span className="flex items-center gap-2">
                    {!emessi.length && (
                      <span className="flex items-center gap-1" role="group" aria-label="Coperti">
                        <button type="button" aria-label="Un coperto in meno" disabled={comanda.coperti <= 0}
                          onClick={() => void esegui(() => db.cambiaCoperti(comanda.id, comanda.coperti - 1))}
                          className="premibile grid h-11 w-11 place-items-center rounded-md bg-surface-2 text-lg font-bold text-text disabled:opacity-40">−</button>
                        <button type="button" aria-label="Un coperto in più"
                          onClick={() => void esegui(() => db.cambiaCoperti(comanda.id, comanda.coperti + 1))}
                          className="premibile grid h-11 w-11 place-items-center rounded-md bg-surface-2 text-lg font-bold text-text">+</button>
                        {comanda.coperti > 0 && (
                          <button type="button" onClick={() => void esegui(() => db.cambiaCoperti(comanda.id, 0), 'Coperto tolto: è un tavolo bar')}
                            className="premibile ml-1 h-11 rounded-md border border-border px-3 text-sm font-bold text-text">Bar: togli coperto</button>
                        )}
                      </span>
                    )}
                    {conto.copertoCents > 0 && <span>{euro(conto.copertoCents, false)}</span>}
                  </span>
                </div>
              )}
            </div>
            <div className="flex-1" />
            {scontoVisto > 0 && (
              <div className="mt-3 flex justify-between text-[15px] font-semibold text-success tabular-nums">
                <span>Sconto {sconto!.etichetta} <span className="font-normal text-text-muted">· {sconto!.da}</span></span><span>−{euro(scontoVisto, false)}</span>
              </div>
            )}
            {modoEff === 'separato' && scontoParte > 0 && (
              <p className="mt-1 text-sm text-text-muted tabular-nums">Chi paga ora: −{euro(scontoParte, false)}{theFork || sconto?.pct ? ' sui suoi piatti' : ' (sconto in euro su questo conto)'}.</p>
            )}
            <div className="mt-4 flex items-baseline justify-between border-t border-border pt-3 tabular-nums">
              <span className="font-semibold">Totale</span><span className="text-xl font-bold">{euro(conto.totaleCents - scontoVisto)}</span>
            </div>
            {(!emessi.length || (modoEff === 'separato' && !inCorso)) && (
              <button type="button" onClick={() => (sconto ? setSconto(null) : setScontoAperto(true))}
                className="premibile mt-3 flex h-touch items-center justify-center gap-2 rounded-md border border-border text-sm font-semibold">
                <Percent size={18} weight="bold" aria-hidden />{sconto ? 'Togli lo sconto' : 'Sconto'}
              </button>
            )}
            {/* Preconto anche da qui: esce con lo sconto impostato (e alla romana con le quote). */}
            {!emessi.length && (
              <button type="button" disabled={!righe.some((r) => r.stato !== 'stornata')}
                onClick={() => void esegui(() => db.preconto(comanda.id, nuovaChiave(), modoEff === 'romana' ? nQuote : undefined), sconto ? 'Preconto con lo sconto in stampa' : 'Preconto in stampa')}
                className="premibile mt-2 flex h-touch items-center justify-center gap-2 rounded-md border border-border text-sm font-semibold disabled:opacity-40">
                <Printer size={18} weight="bold" aria-hidden />Preconto{modoEff === 'romana' ? ` (${nQuote} quote)` : ''}
              </button>
            )}
            {!emessi.length && !sconto && totaleCibo(setup, righe) > 0 && (
              <div className="mt-2 flex gap-2" role="group" aria-label="Sconto TheFork">
                {percentualiTheFork(setup).map((p) => (
                  <button key={p} type="button"
                    onClick={() => setSconto({ pct: p, soloCibo: true, etichetta: `TheFork ${p}%`, da: 'solo cibo, bevande e coperto esclusi' })}
                    className="premibile flex h-touch flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#00665c] px-2 text-[13px] font-bold text-white sm:text-sm">
                    TheFork −{p}%<span className="font-normal opacity-80 tabular-nums">−{euro(scontoTheFork(setup, righe, p), false)}</span>
                  </button>
                ))}
              </div>
            )}
            {!emessi.length && !sconto && cliente && cliente.scontoPct > 0 && (
              <button type="button" onClick={() => setSconto({ pct: cliente.scontoPct, etichetta: `${cliente.scontoPct}%`, da: `cliente ${nomeCliente(cliente)}` })}
                className="premibile mt-2 flex h-touch items-center justify-center gap-2 rounded-md bg-surface-2 text-sm font-semibold text-accent">
                <Percent size={18} weight="bold" aria-hidden />Sconto abituale di {nomeCliente(cliente)}: {cliente.scontoPct}%
              </button>
            )}
            {cliente && (cliente.piva || cliente.codiceFiscale) && (
              <p className="mt-2 text-center text-xs text-text-muted">Vuole la fattura? Dopo lo scontrino: Cassa → “Fattura” accanto allo scontrino.</p>
            )}
          </div>
        </section>

        <aside aria-label="Pagamento" className="flex w-full flex-none flex-col gap-3 border-t border-border bg-surface p-4 md:w-[440px] md:overflow-y-auto md:border-l md:border-t-0 md:p-5">
          {daVerificare && (
            <div role="alert" className="flex gap-2.5 rounded-lg bg-danger p-3 text-sm font-semibold text-on-danger">
              <Warning size={20} weight="fill" className="flex-none" aria-hidden />
              <span>Lo scontrino potrebbe essere già uscito. Guarda la carta dell’Epson: se è uscito, non ristamparlo.</span>
            </div>
          )}
          {ultimoErrore && !inCorso && !daVerificare && (
            <div role="alert" className="rounded-lg border border-danger p-3 text-sm font-semibold text-danger">{ultimoErrore.errore}</div>
          )}
          <PannelloPagamento comanda={comanda} cliente={cliente} daIncassare={daIncassare}
            etichetta={modoEff === 'romana' && prossima ? `Quota ${prossima}` : modoEff === 'separato' ? `Separato · conto ${partiEmesse.length + 1}` : 'Da incassare'}
            inStampa={!!inCorso} bloccato={!prossima || !!inCorso || !!daVerificare || righe.length === 0 || (modoEff === 'separato' && totaleSel <= 0)} onIncassa={incassa} />
          {emessi.length > 0 && residuo > 0 && !inCorso && !daVerificare && (
            <Pulsante taglia="lg" icona={<HandHeart size={20} weight="bold" aria-hidden />} onClick={() => setSenzaIncasso('proforma')}>
              Chiudi il resto senza incasso (proforma · {euro(residuo, false)})
            </Pulsante>
          )}
          {!emessi.length && !inCorso && !daVerificare && (
            <div className="grid grid-cols-2 gap-2">
              <Pulsante taglia="lg" icona={<HandHeart size={20} weight="bold" aria-hidden />} disabled={!righe.some((r) => r.stato !== 'stornata')}
                onClick={() => setSenzaIncasso('proforma')}>Proforma</Pulsante>
              <Pulsante taglia="lg" className="text-danger" icona={<Trash size={20} weight="bold" aria-hidden />}
                onClick={() => setSenzaIncasso('elimina')}>Elimina conto</Pulsante>
            </div>
          )}
        </aside>
      </div>
      <Foglio aperto={!!senzaIncasso} onChiudi={() => setSenzaIncasso(null)}
        titolo={senzaIncasso === 'proforma' ? (emessi.length ? 'Chiudi il resto come proforma' : 'Chiudi come proforma') : 'Eliminare questo conto?'}>
        {senzaIncasso === 'proforma' && <Proforma comandaId={comanda.id} totaleCents={emessi.length ? residuo : conto.totaleCents} onFatto={() => setSenzaIncasso(null)} />}
        {senzaIncasso === 'elimina' && <EliminaConto comandaId={comanda.id} inviate={righe.filter((r) => !['da_inviare', 'in_attesa_marcia', 'stornata'].includes(r.stato)).length} onFatto={() => setSenzaIncasso(null)} />}
      </Foglio>
      <FoglioSconto aperto={scontoAperto} totaleCents={conto.totaleCents} onChiudi={() => setScontoAperto(false)}
        onApplica={(sc) => { setSconto(sc); setScontoAperto(false); }} />
      <FoglioRigaInviata riga={rigaScelta ? righe.find((x) => x.id === rigaScelta.id) ?? null : null} onChiudi={() => setRigaScelta(null)} conferma={confermaRiga.chiedi} />
      {confermaRiga.ui}
      <FoglioAggiungiAlConto aperto={aggiungi} comandaId={comanda.id} onChiudi={() => setAggiungi(false)} />
      {fatturaFatta && <FatturaCreata fattura={fatturaFatta.fattura} cliente={fatturaFatta.cliente} onChiudi={() => setFatturaFatta(null)} />}
    </div>
  );
}

const puoScontare = (ruolo?: string) => ruolo === 'responsabile' || ruolo === 'admin';

/** Sconto in percentuale o in euro. Se chi è collegato non è responsabile, serve il PIN di un responsabile. */
function FoglioSconto({ aperto, totaleCents, onChiudi, onApplica }: {
  aperto: boolean; totaleCents: number; onChiudi: () => void;
  onApplica: (s: { cents?: number; pct?: number; etichetta: string; da: string }) => void;
}) {
  const { db, operatore } = useApp();
  const [pct, setPct] = useState<number | null>(10);
  const [cents, setCents] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const serveAutorizzazione = !puoScontare(operatore?.ruolo);
  const valore = cents ?? (pct ? Math.round((totaleCents * pct) / 100) : 0);
  const etichetta = cents != null ? euro(cents) : `${pct}%`;

  const conferma = async () => {
    if (!valore || valore <= 0) return setErrore('Scegli lo sconto.');
    if (valore >= totaleCents) return setErrore('Lo sconto non può azzerare il conto.');
    let da = operatore?.nome ?? '';
    if (serveAutorizzazione) {
      const r = await db.login(pin);
      if (!r || !puoScontare(r.ruolo)) { setPin(''); return setErrore('Serve il PIN di un responsabile.'); }
      da = r.nome;
    }
    setErrore(null); setPin('');
    // Una percentuale resta percentuale: col separato vale sui piatti di ognuno.
    onApplica(cents != null ? { cents: valore, etichetta, da: `autorizzato da ${da}` } : { pct: pct!, etichetta, da: `autorizzato da ${da}` });
  };

  return (
    <Foglio aperto={aperto} onChiudi={() => { setErrore(null); setPin(''); onChiudi(); }} titolo="Sconto sul conto">
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Percentuale">
        {[5, 10, 15, 20, 25, 30, 50].map((p) => (
          <button key={p} type="button" aria-pressed={pct === p && cents == null} onClick={() => { setPct(p); setCents(null); }}
            className={`premibile h-touch min-w-16 rounded-pill px-4 text-base font-bold ${pct === p && cents == null ? 'bg-accent text-on-accent' : 'border border-border bg-bg'}`}>{p}%</button>
        ))}
      </div>
      <CampoEuro etichetta="Oppure un importo" valore={cents} onCambia={setCents} className="mb-4" />
      <p className="mb-4 text-base">Sconto <strong className="tabular-nums">{euro(valore)}</strong> · si paga <strong className="tabular-nums">{euro(Math.max(0, totaleCents - valore))}</strong></p>
      {serveAutorizzazione && (
        <div className="mb-4">
          <p className="mb-2 text-sm font-semibold text-text-muted">PIN del responsabile</p>
          <output className="mb-2 block h-10 rounded-md bg-bg px-3 text-2xl tracking-[0.5em]" aria-label="PIN inserito">{'•'.repeat(pin.length)}</output>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((t, i) => t === '' ? <span key={i} /> : (
              <button key={t} type="button" aria-label={t === 'del' ? 'Cancella' : t}
                onClick={() => setPin((p) => (t === 'del' ? p.slice(0, -1) : (p + t).slice(0, 6)))}
                className="premibile grid h-12 place-items-center rounded-md bg-surface-2 text-xl font-semibold tabular-nums">{t === 'del' ? Icona.cancella : t}</button>
            ))}
          </div>
        </div>
      )}
      {errore && <p role="alert" className="mb-3 text-sm font-semibold text-danger">{errore}</p>}
      <Pulsante variante="primario" taglia="lg" className="w-full" onClick={() => void conferma()}>Applica sconto</Pulsante>
    </Foglio>
  );
}

/** Conto separato: ogni commensale sceglie i suoi piatti (anche 1 di 3) e i suoi coperti, e paga solo quelli. */
function ContoSeparato({ righe, resti, sel, setSel, copertoCents, copScelti, setCopSel, pagate, totaleSel, unitario, scontato }: {
  righe: RigaComanda[]; resti: { righe: Map<string, number>; coperti: number }; sel: Record<string, number>;
  setSel: (f: (x: Record<string, number>) => Record<string, number>) => void; copertoCents: number;
  copScelti: number; setCopSel: (n: number) => void; pagate: number; totaleSel: number; unitario: (r: RigaComanda) => number; scontato?: boolean;
}) {
  const daPagare = righe.filter((r) => (resti.righe.get(r.id) ?? 0) > 0);
  const cambia = (id: string, d: number) => setSel((x) => ({ ...x, [id]: Math.max(0, Math.min((x[id] ?? 0) + d, resti.righe.get(id) ?? 0)) }));
  const tuttoIlResto = () => { setSel(() => Object.fromEntries(daPagare.map((r) => [r.id, resti.righe.get(r.id)!]))); setCopSel(resti.coperti); };
  const passo = 'premibile grid h-11 w-11 flex-none place-items-center rounded-md bg-surface-2 text-xl font-bold disabled:opacity-30';
  if (!daPagare.length && !resti.coperti) return null;
  return (
    <div className="rounded-lg border border-focus bg-surface p-4 md:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">Cosa paga {pagate ? `il prossimo (${pagate} già ${pagate === 1 ? 'pagato' : 'pagati'})` : 'il primo'}</h2>
        <button type="button" onClick={tuttoIlResto} className="premibile text-sm font-semibold text-accent underline-offset-4 hover:underline">Tutto quello che resta</button>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {daPagare.map((r) => {
          const resto = resti.righe.get(r.id)!;
          const q = Math.min(sel[r.id] ?? 0, resto);
          return (
            <li key={r.id} className={`flex items-center gap-3 py-2 ${q ? '' : 'opacity-90'}`}>
              <button type="button" onClick={() => cambia(r.id, q >= resto ? -q : 1)} className="premibile min-w-0 flex-1 text-left">
                <span className="block truncate text-[15px] font-semibold">{r.descrizione}</span>
                <span className="block text-xs text-text-muted tabular-nums">{euro(unitario(r))} cad.{resto !== r.quantita ? ` · restano ${resto} di ${r.quantita}` : resto > 1 ? ` · ${resto} in tutto` : ''}</span>
              </button>
              {resto > 1 ? (
                <>
                  <button type="button" aria-label={`Uno in meno: ${r.descrizione}`} disabled={!q} onClick={() => cambia(r.id, -1)} className={passo}>−</button>
                  <output className="w-6 text-center text-lg font-bold tabular-nums">{q}</output>
                  <button type="button" aria-label={`Uno in più: ${r.descrizione}`} disabled={q >= resto} onClick={() => cambia(r.id, 1)} className={passo}>+</button>
                </>
              ) : (
                <button type="button" role="checkbox" aria-checked={q > 0} aria-label={r.descrizione} onClick={() => cambia(r.id, q ? -1 : 1)}
                  className={`premibile h-11 rounded-pill px-4 text-sm font-semibold ${q ? 'bg-accent text-on-accent' : 'border border-border'}`}>{q ? 'Paga' : 'Scegli'}</button>
              )}
              <span className="w-20 text-right text-[15px] font-semibold tabular-nums">{q ? euro(Math.round(unitario(r) * q), false) : ''}</span>
            </li>
          );
        })}
        {resti.coperti > 0 && copertoCents > 0 && (
          <li className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Coperto</span><span className="block text-xs text-text-muted tabular-nums">{euro(copertoCents)} cad. · restano {resti.coperti}</span></span>
            <button type="button" aria-label="Un coperto in meno" disabled={!copScelti} onClick={() => setCopSel(copScelti - 1)} className={passo}>−</button>
            <output className="w-6 text-center text-lg font-bold tabular-nums">{copScelti}</output>
            <button type="button" aria-label="Un coperto in più" disabled={copScelti >= resti.coperti} onClick={() => setCopSel(copScelti + 1)} className={passo}>+</button>
            <span className="w-20 text-right text-[15px] font-semibold tabular-nums">{copScelti ? euro(copScelti * copertoCents, false) : ''}</span>
          </li>
        )}
      </ul>
      <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3">
        <span className="font-semibold">Paga adesso{scontato ? <span className="ml-1 text-sm font-normal text-success">scontato</span> : null}</span><span className="text-xl font-bold tabular-nums">{euro(totaleSel)}</span>
      </div>
    </div>
  );
}
