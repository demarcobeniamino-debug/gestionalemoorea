// Cassa veloce (bancone, serate con tanta gente): pochi tasti grandi, il conto si fa e si incassa senza mai
// lasciare la schermata. Ogni conto è un conto "al banco" vero (scontrino, magazzino, report come sempre).
// I prodotti sono quelli della categoria "Cassa veloce" (prezzi in Gestione → Articoli).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HandHeart, Minus, Plus, SignOut, Trash } from '@phosphor-icons/react';
import { calcolaConto, euro, type Articolo, type Pagamento } from '@gr/core';
import { nuovaChiave, useApp, useAzione, useDati } from '../dati/contesto';
import { PannelloPagamento } from './Pagamento';
import { Proforma } from './ChiudiSenzaIncasso';
import { Foglio, Pulsante } from '../ui/primitivi';
import { vibra } from '../dati/piattaforma';

const CHIAVE = 'moorea.veloce';
/** Questo dispositivo è in modalità cassa veloce? (all'avvio si apre direttamente qui) */
export const inVeloce = () => { try { return localStorage.getItem(CHIAVE) === '1'; } catch { return false; } };
const impostaVeloce = (si: boolean) => { try { if (si) localStorage.setItem(CHIAVE, '1'); else localStorage.removeItem(CHIAVE); } catch { /* niente */ } };

export function Veloce() {
  const { db, operatore, toast } = useApp();
  const nav = useNavigate();
  const { esegui, inCorso } = useAzione();
  const [id, setId] = useState<string | null>(null);
  const [proforma, setProforma] = useState(false);
  const [paga, setPaga] = useState(false);
  const { setup, comanda, righe } = useDati((d) => ({ setup: d.setup(), comanda: id ? d.comanda(id) : undefined, righe: id ? d.righe(id) : [] }));
  useEffect(() => { impostaVeloce(true); }, []);

  // Prodotti: categoria "Cassa veloce"; se non c'è, le categorie del bar.
  const prodotti = useMemo(() => {
    const cat = setup.categorie.find((c) => /veloce/i.test(c.nome));
    const cats = cat ? [cat] : setup.categorie.filter((c) => /bar|drink|cocktail|birr|bevand/i.test(c.nome));
    const ids = new Set(cats.map((c) => c.id));
    return { colore: cat?.colore, lista: setup.articoli.filter((a) => ids.has(a.categoriaId)) };
  }, [setup]);

  const attive = righe.filter((r) => r.stato !== 'stornata');
  const conto = calcolaConto(righe, 0, 0);
  const quanti = (a: Articolo) => attive.filter((r) => r.articoloId === a.id).reduce((t, r) => t + r.quantita, 0);
  // Un conto chiuso (pagato o proforma) libera la schermata per il prossimo cliente.
  useEffect(() => { if (comanda && (comanda.stato === 'chiusa' || comanda.stato === 'annullata')) { idCorrente.current = null; setId(null); setPaga(false); } }, [comanda]);

  // I tocchi vanno in fila: con tocchi veloci il conto si apre una volta sola e le quantità si sommano
  // (prima ogni tocco veloce apriva un conto al banco nuovo).
  const fila = useRef<Promise<unknown>>(Promise.resolve());
  const idCorrente = useRef<string | null>(null);
  useEffect(() => { idCorrente.current = id; }, [id]);
  const aggiungi = (a: Articolo) => {
    if (a.esaurito || a.prezzoCents <= 0 || !operatore) return;
    void vibra();
    fila.current = fila.current.then(() => esegui(async () => {
      let cid = idCorrente.current;
      if (!cid) { cid = (await db.apriBanco('banco', '', operatore)).id; idCorrente.current = cid; setId(cid); }
      const gia = db.righe(cid).find((r) => r.articoloId === a.id && r.stato === 'da_inviare' && !r.varianti.length && !r.note);
      if (gia) await db.cambiaQuantita(gia.id, gia.quantita + 1);
      else await db.aggiungiRiga(cid, { articoloId: a.id, quantita: 1 });
    }));
  };
  const cambia = (rigaId: string, q: number) => void esegui(() => db.cambiaQuantita(rigaId, q));
  /** Svuota: il conto (mai incassato) si chiude come "eliminato", così non resta un "Banco € 0,00" aperto in sala. */
  const chiudiVuoto = async (cid: string) => { await db.annullaComanda(cid, 'Svuotato in cassa veloce', nuovaChiave(), operatore ?? undefined, false); };
  const svuota = () => void esegui(async () => {
    const cid = idCorrente.current; if (!cid) return;
    await fila.current;
    await chiudiVuoto(cid); idCorrente.current = null; setId(null);
  });
  /** Prima di incassare o chiudere: le righe passano a "inviate" (senza stampe, i prodotti veloci non hanno reparto). */
  const prepara = async () => { if (id && righe.some((r) => r.stato === 'da_inviare')) await db.invia(id, nuovaChiave(), operatore ?? undefined); };
  const incassa = async (pagamenti: Pagamento[], lotteria?: string) => {
    if (!id) return false;
    const ok = await esegui(async () => {
      await prepara();
      await db.incassa(id, { pagamenti, lotteria }, nuovaChiave(), operatore ?? undefined);
    });
    if (ok) { toast({ testo: `Incassato ${euro(conto.totaleCents)}`, tipo: 'ok' }); idCorrente.current = null; setId(null); setPaga(false); }
    return !!ok;
  };
  const apriProforma = () => void esegui(async () => { await prepara(); setProforma(true); });
  const esci = async () => {
    const cid = idCorrente.current;
    if (cid && !db.righe(cid).some((r) => r.stato !== 'stornata')) await chiudiVuoto(cid).catch(() => {});
    impostaVeloce(false); nav('/sala');
  };

  const carrello = (
    <div className="flex flex-none flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 className="text-base font-bold">Conto</h2>
        {attive.length > 0 && <button type="button" onClick={svuota} className="premibile flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-danger"><Trash size={18} weight="bold" aria-hidden />Svuota</button>}
      </div>
      <ul className="max-h-[32vh] overflow-y-auto px-3">
        {!attive.length && <li className="p-6 text-center text-text-muted">Tocca un prodotto per iniziare il conto.</li>}
        {attive.map((r) => (
          <li key={r.id} className="flex items-center gap-2 border-b border-border py-2">
            <button type="button" aria-label={`Togli un ${r.descrizione}`} onClick={() => cambia(r.id, r.quantita - 1)} className="premibile grid h-11 w-11 flex-none place-items-center rounded-md bg-surface-2"><Minus size={18} weight="bold" aria-hidden /></button>
            <span className="w-8 flex-none text-center text-lg font-bold tabular-nums">{r.quantita}</span>
            <button type="button" aria-label={`Aggiungi un ${r.descrizione}`} onClick={() => cambia(r.id, r.quantita + 1)} className="premibile grid h-11 w-11 flex-none place-items-center rounded-md bg-surface-2"><Plus size={18} weight="bold" aria-hidden /></button>
            <span className="min-w-0 flex-1 truncate text-base font-semibold">{r.descrizione}</span>
            <span className="flex-none tabular-nums">{euro(r.prezzoUnitarioCents * r.quantita, false)}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  const pagamento = comanda && attive.length > 0 && (
    <PannelloPagamento comanda={comanda} cliente={null} daIncassare={conto.totaleCents} etichetta="Incassa e stampa scontrino"
      inStampa={!!inCorso} bloccato={!!inCorso} onIncassa={incassa} />
  );

  return (
    <div className="flex h-dvh flex-col bg-bg text-text">
      <header className="flex flex-none items-center gap-3 border-b border-border bg-surface px-4 py-2.5">
        <h1 className="text-xl font-bold">Cassa veloce</h1>
        <span className="text-sm text-text-muted">{operatore?.nome}</span>
        <button type="button" onClick={() => void esci()} className="premibile ml-auto flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold">
          <SignOut size={18} weight="bold" aria-hidden /><span className="hidden sm:inline">Esci dalla cassa veloce</span><span className="sm:hidden" aria-label="Esci dalla cassa veloce">Esci</span>
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className="grid flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto p-3 sm:grid-cols-3 lg:grid-cols-4">
          {prodotti.lista.map((a) => {
            const n = quanti(a);
            const senzaPrezzo = a.prezzoCents <= 0;
            return (
              <button key={a.id} type="button" onClick={() => aggiungi(a)} disabled={a.esaurito || senzaPrezzo}
                aria-label={`${a.nome}, ${senzaPrezzo ? 'prezzo da impostare' : euro(a.prezzoCents)}${n ? `, ${n} nel conto` : ''}`}
                style={n ? { borderColor: prodotti.colore ?? undefined } : undefined}
                className={`premibile relative flex min-h-[108px] flex-col justify-between rounded-lg border-2 bg-surface p-4 text-left disabled:opacity-40 ${n ? '' : 'border-border'}`}>
                <span className="pr-8 text-lg font-bold leading-6">{a.nome}</span>
                <span className="text-base tabular-nums text-text-muted">{a.esaurito ? 'Esaurito' : senzaPrezzo ? 'Prezzo da impostare' : euro(a.prezzoCents)}</span>
                {n > 0 && <span className="absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-pill bg-accent px-2 text-base font-bold text-on-accent">{n}</span>}
              </button>
            );
          })}
          {!prodotti.lista.length && <p className="col-span-full p-6 text-center text-text-muted">Crea in Gestione → Menu la categoria “Cassa veloce” con i prodotti del bancone.</p>}
        </main>
        {/* Tablet e PC: conto e pagamento sempre a destra */}
        <aside className="hidden w-[400px] flex-none flex-col overflow-y-auto border-l border-border bg-surface md:flex">
          {carrello}
          <div className="flex flex-none flex-col gap-2 border-t border-border p-3">
            <Pulsante taglia="md" icona={<HandHeart size={20} weight="bold" aria-hidden />} disabled={!attive.length || !!inCorso} onClick={apriProforma}>Proforma (stampa subito)</Pulsante>
            {pagamento ?? <div className="flex items-baseline justify-between py-2"><span className="text-text-muted">Totale</span><span className="text-[34px] font-bold tabular-nums tracking-[-0.02em]">{euro(conto.totaleCents)}</span></div>}
          </div>
        </aside>
      </div>
      {/* Telefono: barra in basso */}
      <div className="flex flex-none gap-2 border-t border-border bg-surface p-2.5 md:hidden">
        <button type="button" onClick={() => setPaga(true)} disabled={!attive.length} className="premibile flex-1 rounded-md bg-accent px-4 py-3 text-left font-bold text-on-accent disabled:opacity-40">
          Paga · {euro(conto.totaleCents)}<span className="block text-sm font-semibold">{attive.reduce((t, r) => t + r.quantita, 0)} prodotti</span>
        </button>
        <Pulsante taglia="lg" icona={<HandHeart size={20} weight="bold" aria-hidden />} disabled={!attive.length || !!inCorso} onClick={apriProforma}>Proforma</Pulsante>
      </div>
      <Foglio aperto={paga} onChiudi={() => setPaga(false)} titolo={`Conto · ${euro(conto.totaleCents)}`}>
        <div className="flex flex-col gap-3">{carrello}{pagamento}</div>
      </Foglio>
      <Foglio aperto={proforma && !!id} onChiudi={() => setProforma(false)} titolo="Proforma (si stampa subito)">
        {id && <Proforma comandaId={id} totaleCents={conto.totaleCents} veloce onFatto={() => { setProforma(false); idCorrente.current = null; setId(null); }} />}
      </Foglio>
    </div>
  );
}
