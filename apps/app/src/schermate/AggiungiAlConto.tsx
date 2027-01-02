// Aggiungere piatti e bevande direttamente dal conto (caffè, amari, un dolce all'ultimo): niente giro in comanda.
// Quello che si aggiunge parte subito ai reparti (bar/cucina) e finisce nel conto.
import { useMemo, useState } from 'react';
import { MagnifyingGlass, Minus, Plus, X } from '@phosphor-icons/react';
import { euro, menuFisso, richiedeScelta, type Articolo, type RigaVariante, type VoceLibera } from '@gr/core';
import { nuovaChiave, useApp, useAzione, useDati } from '../dati/contesto';
import { Foglio, Pulsante } from '../ui/primitivi';
import { FoglioVarianti } from './Comanda';
import { FoglioVoceLibera } from './VoceLibera';

type Voce = { chiave: string; nome: string; prezzoCents: number; quantita: number; articolo?: Articolo; varianti?: RigaVariante[]; note?: string; libera?: VoceLibera; portata?: number };

export function FoglioAggiungiAlConto({ aperto, comandaId, onChiudi }: { aperto: boolean; comandaId: string; onChiudi: () => void }) {
  const { db, operatore, toast } = useApp();
  const { esegui, inCorso } = useAzione();
  const setup = useDati((d) => d.setup());
  const [cerca, setCerca] = useState('');
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [carrello, setCarrello] = useState<Voce[]>([]);
  const [varianti, setVarianti] = useState<Articolo | null>(null);
  const [libera, setLibera] = useState(false);

  const categorie = useMemo(() => setup.categorie.filter((c) => setup.articoli.some((a) => a.categoriaId === c.id)), [setup]);
  const cat = categoriaId ?? categorie[0]?.id ?? null;
  const q = cerca.trim().toLowerCase();
  const articoli = (q ? setup.articoli.filter((a) => a.nome.toLowerCase().includes(q)) : setup.articoli.filter((a) => a.categoriaId === cat))
    .filter((a) => !menuFisso(setup, a.id));
  const totale = carrello.reduce((t, v) => t + v.prezzoCents * v.quantita, 0);
  const pezzi = carrello.reduce((t, v) => t + v.quantita, 0);

  const metti = (v: Omit<Voce, 'quantita'>) => setCarrello((c) => {
    const i = c.findIndex((x) => x.chiave === v.chiave);
    return i >= 0 ? c.map((x, j) => (j === i ? { ...x, quantita: x.quantita + 1 } : x)) : [...c, { ...v, quantita: 1 }];
  });
  const tocca = (a: Articolo) => {
    if (a.esaurito) return toast({ testo: `${a.nome} è esaurito`, tipo: 'errore' });
    if (richiedeScelta(setup, a)) { setVarianti(a); return; }
    metti({ chiave: a.id, nome: a.nome, prezzoCents: a.prezzoCents, articolo: a });
  };
  const cambia = (chiave: string, d: number) => setCarrello((c) => c.map((x) => (x.chiave === chiave ? { ...x, quantita: x.quantita + d } : x)).filter((x) => x.quantita > 0));
  const chiudi = () => { setCarrello([]); setCerca(''); onChiudi(); };

  const conferma = () => void esegui(async () => {
    for (const v of carrello) {
      if (v.libera) await db.aggiungiRiga(comandaId, { libera: v.libera, quantita: v.quantita, portata: v.portata ?? 0, note: v.note });
      else if (v.articolo) await db.aggiungiRiga(comandaId, { articoloId: v.articolo.id, quantita: v.quantita, varianti: v.varianti, note: v.note,
        portata: setup.categorie.find((c) => c.id === v.articolo!.categoriaId)?.portataPredefinita });
    }
    await db.invia(comandaId, nuovaChiave(), operatore ?? undefined);
    chiudi();
  }, `${pezzi === 1 ? 'Aggiunto' : `Aggiunti ${pezzi} prodotti`} al conto e inviato ai reparti`);

  return (<>
    <Foglio aperto={aperto && !varianti && !libera} onChiudi={chiudi} titolo="Aggiungi al conto" piede={<>
      <span className="flex-1 text-sm text-text-muted">{pezzi ? `${pezzi} da aggiungere · ${euro(totale)}` : 'Tocca un prodotto per aggiungerlo'}</span>
      <Pulsante taglia="md" onClick={chiudi}>Annulla</Pulsante>
      <Pulsante variante="primario" taglia="md" caricamento={inCorso} disabled={!pezzi} onClick={conferma}>Aggiungi e invia</Pulsante>
    </>}>
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <MagnifyingGlass size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca (es. caffè, amaro)" aria-label="Cerca prodotto"
              className="h-touch w-full rounded-md border border-border-input bg-bg pl-9 pr-3 text-base text-text outline-none placeholder:text-text-muted focus:border-focus" />
          </label>
          <Pulsante taglia="md" onClick={() => setLibera(true)}>Voce libera</Pulsante>
        </div>
        {!q && (
          <div role="tablist" aria-label="Categorie" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {categorie.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === cat} onClick={() => setCategoriaId(c.id)}
                className={`premibile h-10 flex-none rounded-pill px-3.5 text-sm font-semibold ${c.id === cat ? 'bg-accent text-on-accent' : 'border border-border text-text'}`}>{c.nome}</button>
            ))}
          </div>
        )}
        <ul className="grid max-h-[38vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {articoli.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => tocca(a)} aria-disabled={a.esaurito}
                className={`premibile flex min-h-[60px] w-full flex-col justify-between rounded-md border border-border bg-surface-2 p-2.5 text-left ${a.esaurito ? 'opacity-40' : ''}`}>
                <span className="line-clamp-2 text-sm font-semibold leading-tight">{a.nome}</span>
                <span className="text-xs tabular-nums text-text-muted">{euro(a.prezzoCents)}</span>
              </button>
            </li>
          ))}
          {!articoli.length && <li className="col-span-full py-6 text-center text-sm text-text-muted">Niente qui. Prova “Voce libera”.</li>}
        </ul>
        {carrello.length > 0 && (
          <ul aria-label="Da aggiungere" className="divide-y divide-border rounded-lg border border-border">
            {carrello.map((v) => (
              <li key={v.chiave} className="flex items-center gap-2 px-3 py-1.5">
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{v.nome}</span>
                  {v.varianti?.length ? <span className="block truncate text-xs text-text-muted">{v.varianti.map((x) => x.nome).join(', ')}</span> : null}</span>
                <button type="button" aria-label={`Uno in meno di ${v.nome}`} onClick={() => cambia(v.chiave, -1)} className="premibile grid h-11 w-11 place-items-center rounded-md bg-surface-2">{v.quantita === 1 ? <X size={16} weight="bold" aria-hidden /> : <Minus size={16} weight="bold" aria-hidden />}</button>
                <output className="w-6 text-center font-bold tabular-nums">{v.quantita}</output>
                <button type="button" aria-label={`Uno in più di ${v.nome}`} onClick={() => cambia(v.chiave, 1)} className="premibile grid h-11 w-11 place-items-center rounded-md bg-surface-2"><Plus size={16} weight="bold" aria-hidden /></button>
                <span className="w-16 text-right text-sm font-semibold tabular-nums">{euro(v.prezzoCents * v.quantita, false)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Foglio>
    <FoglioVarianti articolo={varianti} onChiudi={() => setVarianti(null)} onConferma={(a, extra) => {
      const delta = (extra.varianti ?? []).reduce((t, x) => t + (x.deltaCents ?? 0), 0);
      metti({ chiave: `${a.id}:${JSON.stringify(extra.varianti ?? [])}:${extra.note ?? ''}`, nome: a.nome, prezzoCents: a.prezzoCents + delta, articolo: a, varianti: extra.varianti, note: extra.note });
      setVarianti(null);
    }} />
    <FoglioVoceLibera aperto={aperto && libera} portataIniziale={0} descrizioneIniziale={cerca.trim()} onChiudi={() => setLibera(false)}
      onAggiungi={(v, extra) => {
        setCarrello((c) => [...c, { chiave: `libera:${Date.now()}`, nome: v.descrizione, prezzoCents: v.prezzoCents, quantita: extra.quantita, libera: v, portata: extra.portata, note: extra.note }]);
        setLibera(false);
      }} />
  </>);
}
