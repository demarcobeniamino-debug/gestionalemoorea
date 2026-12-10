// Lista dei piatti e vini finiti: per ricordarsi cosa ordinare e rimetterli disponibili con un tocco.
import { useMemo } from 'react';
import { ArrowCounterClockwise, Copy, ShareNetwork } from '@phosphor-icons/react';
import { euro } from '@gr/core';
import { useApp, useAzione, useDati } from '../dati/contesto';
import { Foglio, Pulsante } from './primitivi';

export function useEsauriti() {
  const setup = useDati((d) => d.setup());
  return useMemo(() => {
    const cat = new Map(setup.categorie.map((c, i) => [c.id, { nome: c.nome, ordine: c.ordine ?? i }]));
    return setup.articoli
      .filter((a) => a.esaurito)
      .map((a) => ({ ...a, categoria: cat.get(a.categoriaId)?.nome ?? 'Altro', ordineCat: cat.get(a.categoriaId)?.ordine ?? 999 }))
      .sort((a, b) => a.ordineCat - b.ordineCat || a.nome.localeCompare(b.nome));
  }, [setup]);
}

/** Testo da incollare su WhatsApp o in una mail al fornitore. */
const testoLista = (lista: { nome: string; categoria: string }[]) => {
  const gruppi = new Map<string, string[]>();
  for (const a of lista) gruppi.set(a.categoria, [...(gruppi.get(a.categoria) ?? []), a.nome]);
  return `Da riordinare – Moorea\n${[...gruppi].map(([c, n]) => `\n${c}:\n${n.map((x) => `- ${x}`).join('\n')}`).join('\n')}`;
};

export function FoglioEsauriti({ aperto, onChiudi }: { aperto: boolean; onChiudi: () => void }) {
  const { db } = useApp();
  const { esegui } = useAzione();
  const lista = useEsauriti();
  const categorie = [...new Set(lista.map((a) => a.categoria))];
  const copia = () => void esegui(async () => { await navigator.clipboard.writeText(testoLista(lista)); }, 'Lista copiata: incollala su WhatsApp o in una mail');
  const condividi = () => void esegui(async () => { await navigator.share({ title: 'Da riordinare', text: testoLista(lista) }); });
  return (
    <Foglio aperto={aperto} onChiudi={onChiudi} titolo={`Esauriti${lista.length ? ` · ${lista.length}` : ''}`}>
      {!lista.length ? (
        <p className="py-6 text-center text-[15px] text-text-muted">Niente di esaurito. Per segnare un piatto o un vino finito: nella comanda tienilo premuto → “Segna come finito”.</p>
      ) : (
        <>
          <p className="mb-4 text-sm text-text-muted">Restano esauriti finché non li rimetti disponibili. Sul sito risultano “non disponibile oggi”.</p>
          <div className="mb-5 flex flex-wrap gap-2">
            <Pulsante taglia="md" icona={<Copy size={18} weight="bold" aria-hidden />} onClick={copia}>Copia la lista per l’ordine</Pulsante>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <Pulsante taglia="md" icona={<ShareNetwork size={18} weight="bold" aria-hidden />} onClick={condividi}>Condividi</Pulsante>
            )}
          </div>
          {categorie.map((c) => (
            <section key={c} className="mb-4">
              <h3 className="mb-1.5 text-sm font-semibold uppercase tracking-wide text-text-muted">{c}</h3>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {lista.filter((a) => a.categoria === c).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold line-through decoration-danger/70">{a.nome}</span>
                      <span className="text-xs text-text-muted tabular-nums">{euro(a.prezzoCents)}</span></span>
                    <button type="button" onClick={() => void esegui(() => db.impostaEsaurito(a.id, false), `“${a.nome}” di nuovo disponibile`)}
                      className="premibile flex h-11 flex-none items-center gap-1.5 rounded-md bg-surface-2 px-3 text-sm font-bold">
                      <ArrowCounterClockwise size={16} weight="bold" aria-hidden />Di nuovo disponibile
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Foglio>
  );
}
