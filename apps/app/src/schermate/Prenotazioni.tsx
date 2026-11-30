// Prenotazioni e planning: le prenotazioni di Table Flow viste dalla cassa, per giorno (elenco e mappa oraria
// dei tavoli) e per le prossime due settimane. Si aggiorna da sola quando Table Flow cambia qualcosa.
import { useEffect, useMemo, useState } from 'react';
import { CaretLeft, CaretRight, ForkKnife, Phone, Sun, Moon, WarningCircle } from '@phosphor-icons/react';
import type { Prenotazione } from '@gr/core';
import { useApp, useDati } from '../dati/contesto';
import { Testata } from '../ui/Testata';
import { Foglio, Spinner } from '../ui/primitivi';
import { Segmenti } from '../ui/campi';

type Vista = 'giorno' | 'planning' | 'settimane';
const VISTE: { valore: Vista; testo: string }[] = [{ valore: 'giorno', testo: 'Elenco' }, { valore: 'planning', testo: 'Planning tavoli' }, { valore: 'settimane', testo: 'Prossimi 14 giorni' }];
const STATO: Record<Prenotazione['stato'], { testo: string; classe: string }> = {
  richiesta: { testo: 'Da confermare', classe: 'border border-warning text-warning' },
  confermata: { testo: 'Confermata', classe: 'bg-accent/15 text-accent' },
  arrivata: { testo: 'Seduti', classe: 'bg-success text-on-success' },
  terminata: { testo: 'Andati via', classe: 'bg-surface-2 text-text-muted' },
  mancata: { testo: 'Non venuti', classe: 'bg-danger/15 text-danger' },
  cancellata: { testo: 'Cancellata', classe: 'bg-surface-2 text-text-muted line-through' },
};
const BLOCCO: Record<Prenotazione['stato'], string> = {
  richiesta: 'border-2 border-dashed border-warning bg-warning/15', confermata: 'bg-accent text-on-accent', arrivata: 'bg-success text-on-success',
  terminata: 'bg-surface-2 text-text-muted', mancata: 'bg-danger/30 text-text line-through', cancellata: 'hidden',
};

const inizioGiorno = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const piuGiorni = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const pranzo = (iso: string) => new Date(iso).getHours() < 16;
const nomeGiorno = (d: Date) => {
  const oggi = inizioGiorno(new Date());
  const diff = Math.round((d.getTime() - oggi.getTime()) / 864e5);
  const base = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  return diff === 0 ? `Oggi · ${base}` : diff === 1 ? `Domani · ${base}` : diff === -1 ? `Ieri · ${base}` : base.charAt(0).toUpperCase() + base.slice(1);
};

export function Prenotazioni() {
  const { db } = useApp();
  const tavoli = useDati((d) => d.setup().tavoli);
  // Le prenotazioni della serata cambiano in tempo reale: quando cambiano si rilegge anche il periodo.
  const versione = useDati((d) => d.prenotazioni().map((p) => `${p.id}:${p.stato}:${p.coperti}:${p.inizio}:${p.tavoloId}`).join('|'));
  const [giorno, setGiorno] = useState(() => inizioGiorno(new Date()));
  const [vista, setVista] = useState<Vista>('giorno');
  const [lista, setLista] = useState<Prenotazione[] | null>(null);
  const [scelta, setScelta] = useState<Prenotazione | null>(null);
  const [errore, setErrore] = useState<string | null>(null);

  const [dal, al] = vista === 'settimane' ? [giorno, piuGiorni(giorno, 14)] : [giorno, piuGiorni(giorno, 1)];
  useEffect(() => {
    let vivo = true;
    setErrore(null);
    // Il giorno di servizio va dalle 5 alle 5: i tavoli dopo mezzanotte restano nella serata.
    const da = new Date(dal.getTime() + 5 * 3600_000).toISOString(), a = new Date(al.getTime() + 5 * 3600_000).toISOString();
    db.prenotazioniPeriodo(da, a).then((x) => vivo && setLista(x)).catch((e) => vivo && setErrore((e as Error).message));
    const t = setInterval(() => db.prenotazioniPeriodo(da, a).then((x) => vivo && setLista(x)).catch(() => undefined), 30_000);
    return () => { vivo = false; clearInterval(t); };
  }, [db, dal.getTime(), al.getTime(), versione]); // eslint-disable-line react-hooks/exhaustive-deps

  const attive = (lista ?? []).filter((p) => p.stato !== 'cancellata');
  const numeroTavolo = (p: Prenotazione) => (p.tavoliExt.length ? p.tavoliExt.join('+') : tavoli.find((t) => t.id === p.tavoloId)?.numero ?? '');
  const totali = (xs: Prenotazione[]) => ({ n: xs.length, coperti: xs.reduce((s, p) => s + p.coperti, 0) });
  const vive = attive.filter((p) => p.stato !== 'mancata');

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <Testata titolo="Prenotazioni" sotto="Da Table Flow, aggiornate da sole" indietro="/sala" />
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Giorno prima" onClick={() => setGiorno((g) => piuGiorni(g, -1))} className="premibile grid h-11 w-11 place-items-center rounded-md border border-border"><CaretLeft size={20} weight="bold" aria-hidden /></button>
          <input type="date" aria-label="Scegli il giorno" value={`${giorno.getFullYear()}-${String(giorno.getMonth() + 1).padStart(2, '0')}-${String(giorno.getDate()).padStart(2, '0')}`}
            onChange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) setGiorno(new Date(y, m - 1, d)); }}
            className="h-11 rounded-md border border-border-input bg-bg px-3 text-base text-text [color-scheme:dark]" />
          <button type="button" aria-label="Giorno dopo" onClick={() => setGiorno((g) => piuGiorni(g, 1))} className="premibile grid h-11 w-11 place-items-center rounded-md border border-border"><CaretRight size={20} weight="bold" aria-hidden /></button>
          <button type="button" onClick={() => setGiorno(inizioGiorno(new Date()))} className="premibile ml-1 h-11 rounded-md border border-border px-4 text-sm font-semibold">Oggi</button>
        </div>
        <span className="flex-1" />
        <Segmenti etichetta="Vista" valore={vista} opzioni={VISTE} onCambia={setVista} />
      </div>

      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        {errore ? <p role="alert" className="flex items-center gap-2 text-danger"><WarningCircle size={20} aria-hidden />{errore}</p>
          : lista === null ? <div className="grid place-items-center py-16"><Spinner /></div>
          : vista === 'settimane' ? <Settimane da={giorno} lista={attive} onGiorno={(g) => { setGiorno(g); setVista('giorno'); }} />
          : (
            <div className="mx-auto flex max-w-6xl flex-col gap-4">
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
                <h2 className="text-xl font-bold">{nomeGiorno(giorno)}</h2>
                {(['pranzo', 'cena'] as const).map((turno) => {
                  const t = totali(vive.filter((p) => pranzo(p.inizio) === (turno === 'pranzo')));
                  return t.n ? (
                    <span key={turno} className="flex items-center gap-1.5 text-sm text-text-muted">
                      {turno === 'pranzo' ? <Sun size={16} weight="bold" aria-hidden /> : <Moon size={16} weight="bold" aria-hidden />}
                      {turno === 'pranzo' ? 'Pranzo' : 'Cena'}: <strong className="text-text">{t.n}</strong> {t.n === 1 ? 'tavolo' : 'tavoli'} · <strong className="text-text">{t.coperti}</strong> coperti
                    </span>
                  ) : null;
                })}
              </div>
              {attive.length === 0 ? (
                <p className="rounded-lg border border-border bg-surface p-8 text-center text-text-muted">Nessuna prenotazione per questo giorno.</p>
              ) : vista === 'planning' ? (
                <Planning lista={attive} tavoli={tavoli.map((t) => t.numero)} numeroTavolo={numeroTavolo} onScegli={setScelta} />
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                  {attive.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => setScelta(p)} className="premibile flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-bg">
                        <span className="w-14 flex-none font-mono text-lg font-bold tabular-nums">{ora(p.inizio)}</span>
                        <span className="min-w-[10rem] flex-1">
                          <span className="block text-base font-semibold">{p.nome}{p.fonte === 'walkin' ? <span className="ml-2 text-xs font-semibold text-text-muted">walk-in</span> : null}</span>
                          {(p.note || p.tag.length > 0 || p.allergeni.length > 0) && (
                            <span className="block truncate text-sm text-text-muted">
                              {p.allergeni.length ? <span className="font-semibold text-warning">Allergeni: {p.allergeni.join(', ')} · </span> : null}
                              {[...p.tag, p.note].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </span>
                        <span className="w-20 text-right text-base font-semibold tabular-nums">{p.coperti} <span className="text-sm font-normal text-text-muted">cop.</span></span>
                        <span className="w-20 text-right font-mono font-semibold">{numeroTavolo(p) ? `T ${numeroTavolo(p)}` : <span className="font-sans text-sm text-warning">da assegnare</span>}</span>
                        <span className={`w-32 rounded-pill px-2.5 py-1 text-center text-xs font-bold ${STATO[p.stato].classe}`}>{STATO[p.stato].testo}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
      </main>

      <Foglio aperto={!!scelta} onChiudi={() => setScelta(null)} titolo={scelta?.nome ?? ''}>
        {scelta && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
            <dt className="text-text-muted">Quando</dt><dd className="font-semibold">{new Date(scelta.inizio).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })} alle {ora(scelta.inizio)}</dd>
            <dt className="text-text-muted">Persone</dt><dd className="font-semibold">{scelta.coperti}</dd>
            <dt className="text-text-muted">Tavolo</dt><dd className="font-semibold">{numeroTavolo(scelta) || 'da assegnare'}</dd>
            <dt className="text-text-muted">Stato</dt><dd><span className={`rounded-pill px-2.5 py-1 text-xs font-bold ${STATO[scelta.stato].classe}`}>{STATO[scelta.stato].testo}</span></dd>
            {scelta.telefono && (<><dt className="text-text-muted">Telefono</dt><dd><a href={`tel:${scelta.telefono}`} className="inline-flex items-center gap-1.5 font-semibold text-accent underline-offset-4 hover:underline"><Phone size={16} weight="bold" aria-hidden />{scelta.telefono}</a></dd></>)}
            {scelta.allergeni.length > 0 && (<><dt className="text-text-muted">Allergeni</dt><dd className="font-semibold text-warning">{scelta.allergeni.join(', ')}</dd></>)}
            {scelta.tag.length > 0 && (<><dt className="text-text-muted">Etichette</dt><dd>{scelta.tag.join(', ')}</dd></>)}
            {scelta.note && (<><dt className="text-text-muted">Note</dt><dd>{scelta.note}</dd></>)}
            <dt className="text-text-muted">Da</dt><dd>{FONTE[scelta.fonte] ?? scelta.fonte}</dd>
          </dl>
        )}
        <p className="mt-4 text-sm text-text-muted">Per modificarla usa Table Flow: qui si aggiorna da sola.</p>
      </Foglio>
    </div>
  );
}

const FONTE: Record<string, string> = { web: 'Sito', thefork: 'TheFork', walkin: 'Walk-in', telefono: 'Telefono', altro: 'Altro' };

/** Mappa oraria: una riga per tavolo, i blocchi sono le prenotazioni (dall'ora d'arrivo alla fine prevista). */
function Planning({ lista, tavoli, numeroTavolo, onScegli }: { lista: Prenotazione[]; tavoli: string[]; numeroTavolo: (p: Prenotazione) => string; onScegli: (p: Prenotazione) => void }) {
  const ore = (iso: string) => { const d = new Date(iso); let h = d.getHours() + d.getMinutes() / 60; if (h < 5) h += 24; return h; };
  const minH = Math.min(12, Math.floor(Math.min(...lista.map((p) => ore(p.inizio)))));
  const maxH = Math.max(24, Math.ceil(Math.max(...lista.map((p) => ore(p.fine)))));
  const span = maxH - minH;
  const pos = (h: number) => `${((h - minH) / span) * 100}%`;
  // Una riga per ogni tavolo usato quel giorno (in ordine di numero), poi quelle senza tavolo.
  const usati = new Set(lista.flatMap((p) => (p.tavoliExt.length ? p.tavoliExt : numeroTavolo(p) ? [numeroTavolo(p)] : [])));
  const righe = [...tavoli.filter((t) => usati.has(t)), ...[...usati].filter((t) => !tavoli.includes(t))]
    .sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
  const senza = lista.filter((p) => !p.tavoliExt.length && !numeroTavolo(p));
  const ticks = Array.from({ length: span + 1 }, (_, i) => minH + i);
  const riga = (nome: string, xs: Prenotazione[]) => (
    <div key={nome} className="flex h-12 items-stretch border-t border-border">
      <div className="flex w-20 flex-none items-center justify-center border-r border-border font-mono text-sm font-bold">{nome}</div>
      <div className="relative flex-1">
        {ticks.map((h) => <span key={h} aria-hidden className="absolute inset-y-0 border-l border-border/50" style={{ left: pos(h) }} />)}
        {xs.map((p) => (
          <button key={p.id} type="button" onClick={() => onScegli(p)} title={`${ora(p.inizio)} ${p.nome} · ${p.coperti} persone`}
            className={`premibile absolute inset-y-1 flex items-center gap-1 overflow-hidden rounded-md px-2 text-left text-xs font-semibold ${BLOCCO[p.stato]}`}
            style={{ left: pos(ore(p.inizio)), width: `calc(${((ore(p.fine) - ore(p.inizio)) / span) * 100}% - 2px)` }}>
            <span className="truncate">{ora(p.inizio)} {p.nome}</span><span className="flex-none opacity-80">· {p.coperti}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <div className="min-w-[760px]">
        <div className="flex h-8 items-end">
          <div className="w-20 flex-none" />
          <div className="relative flex-1">
            {ticks.map((h) => <span key={h} className="absolute bottom-1 -translate-x-1/2 text-xs tabular-nums text-text-muted" style={{ left: pos(h) }}>{String(h % 24).padStart(2, '0')}</span>)}
          </div>
        </div>
        {righe.map((t) => riga(t, lista.filter((p) => (p.tavoliExt.length ? p.tavoliExt : [numeroTavolo(p)]).includes(t))))}
        {senza.length > 0 && riga('—', senza)}
      </div>
    </div>
  );
}

/** Prossimi 14 giorni: quante prenotazioni e coperti a pranzo e a cena. Tocca un giorno per aprirlo. */
function Settimane({ da, lista, onGiorno }: { da: Date; lista: Prenotazione[]; onGiorno: (g: Date) => void }) {
  const giorni = Array.from({ length: 14 }, (_, i) => piuGiorni(da, i));
  const delGiorno = (g: Date) => {
    const a = g.getTime() + 5 * 3600_000, b = a + 864e5;
    return lista.filter((p) => { const t = new Date(p.inizio).getTime(); return t >= a && t < b && p.stato !== 'mancata'; });
  };
  const massimo = Math.max(1, ...giorni.map((g) => delGiorno(g).reduce((s, p) => s + p.coperti, 0)));
  return (
    <ul className="mx-auto grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {giorni.map((g) => {
        const xs = delGiorno(g);
        const conta = (pr: boolean) => { const y = xs.filter((p) => pranzo(p.inizio) === pr); return { n: y.length, c: y.reduce((s, p) => s + p.coperti, 0) }; };
        const pz = conta(true), cn = conta(false), tot = pz.c + cn.c;
        return (
          <li key={g.toISOString()}>
            <button type="button" onClick={() => onGiorno(g)} className="premibile flex h-full w-full flex-col gap-2 rounded-lg border border-border bg-surface p-4 text-left hover:border-accent">
              <span className="text-sm font-semibold text-text-muted">{nomeGiorno(g)}</span>
              <span className="flex items-baseline gap-2"><span className="text-3xl font-bold tabular-nums">{tot}</span><span className="text-sm text-text-muted">coperti · {xs.length} {xs.length === 1 ? 'tavolo' : 'tavoli'}</span></span>
              <span className="h-1.5 rounded-pill bg-bg"><span className="block h-full rounded-pill bg-accent" style={{ width: `${(tot / massimo) * 100}%` }} /></span>
              <span className="flex gap-4 text-sm text-text-muted">
                <span className="flex items-center gap-1"><Sun size={14} weight="bold" aria-hidden />{pz.c}</span>
                <span className="flex items-center gap-1"><Moon size={14} weight="bold" aria-hidden />{cn.c}</span>
                {xs.some((p) => p.allergeni.length) && <span className="flex items-center gap-1 text-warning"><ForkKnife size={14} weight="bold" aria-hidden />allergie</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
