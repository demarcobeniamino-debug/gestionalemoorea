// Articoli: piatti e bevande con prezzo, IVA, reparto, allergeni, varianti e ricetta.
import { useMemo, useState } from 'react';
import { Globe, Plus, Trash } from '@phosphor-icons/react';
import {
  ALLERGENI_ETICHETTA, ETICHETTE_SITO, LINGUE_SITO, euro, foodCost, listinoPredefinito, prezzoDi,
  type Allergene, type ArticoloRiga, type DistintaRiga, type EtichettaSito, type Tabelle,
} from '@gr/core';
import { Foglio, Pulsante, useConferma } from '../../ui/primitivi';
import { CampoEuro, CampoNumero, Cerca, Chip, Interruttore, Seleziona, Testo } from '../../ui/campi';
import { Sezione, useSalva, useTabelle, Vuoto } from './Layout';

const ALLERGENI = Object.keys(ALLERGENI_ETICHETTA) as Allergene[];

export function Articoli() {
  const t = useTabelle();
  const [cerca, setCerca] = useState('');
  const [categoria, setCategoria] = useState<string | 'tutte'>('tutte');
  const [filtro, setFiltro] = useState<'tutti' | 'disattivati' | 'sito' | 'esauriti'>('tutti');
  const [aperto, setAperto] = useState<ArticoloRiga | 'nuovo' | null>(null);

  const categorie = [...t.categorie].sort((a, b) => a.ordine - b.ordine);
  const { archivio, esegui } = useSalva();
  // Interruttori nella lista: attivo in cassa / sul sito, senza aprire la scheda.
  const cambiaAlVolo = (a: ArticoloRiga, p: { attivo?: boolean; sul_sito?: boolean }) =>
    esegui(() => archivio.salva('articoli', { id: a.id, ...p }),
      p.attivo === false ? `“${a.nome}” disattivato` : p.attivo ? `“${a.nome}” di nuovo attivo` : p.sul_sito ? `“${a.nome}” ora è sul sito` : `“${a.nome}” tolto dal sito`);
  const visibili = useMemo(() => t.articoli
    .filter((a) => filtro === 'tutti' || (filtro === 'disattivati' ? !a.attivo : filtro === 'esauriti' ? a.attivo && a.esaurito : a.attivo && a.sul_sito))
    .filter((a) => categoria === 'tutte' || a.categoria_id === categoria)
    .filter((a) => !cerca || a.nome.toLowerCase().includes(cerca.toLowerCase()))
    .sort((a, b) => (categorie.findIndex((c) => c.id === a.categoria_id) - categorie.findIndex((c) => c.id === b.categoria_id)) || a.ordine - b.ordine || a.nome.localeCompare(b.nome)),
  [t, cerca, categoria, filtro, categorie]);
  const nArchiviati = t.articoli.filter((a) => !a.attivo).length;
  const nSito = t.articoli.filter((a) => a.attivo && a.sul_sito).length;
  const nEsauriti = t.articoli.filter((a) => a.attivo && a.esaurito).length;

  return (
    <Sezione titolo="Articoli" sotto={`${t.articoli.filter((a) => a.attivo).length} attivi in cassa · ${nSito} sul sito`}
      azioni={<Pulsante variante="primario" taglia="md" icona={<Plus size={18} weight="bold" aria-hidden="true" />} onClick={() => setAperto('nuovo')} disabled={!categorie.length}>Nuovo articolo</Pulsante>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Cerca valore={cerca} onCambia={setCerca} segnaposto="Cerca un piatto" />
        <Chip attivo={filtro === 'sito'} onClick={() => setFiltro(filtro === 'sito' ? 'tutti' : 'sito')}><Globe size={16} weight="bold" aria-hidden />Sul sito {nSito}</Chip>
        {nEsauriti > 0 && <Chip attivo={filtro === 'esauriti'} onClick={() => setFiltro(filtro === 'esauriti' ? 'tutti' : 'esauriti')}>Esauriti {nEsauriti}</Chip>}
        {nArchiviati > 0 && <Chip attivo={filtro === 'disattivati'} onClick={() => setFiltro(filtro === 'disattivati' ? 'tutti' : 'disattivati')}>Disattivati {nArchiviati}</Chip>}
      </div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        <Chip attivo={categoria === 'tutte'} onClick={() => setCategoria('tutte')}>Tutte</Chip>
        {categorie.map((c) => (
          <Chip key={c.id} attivo={categoria === c.id} onClick={() => setCategoria(c.id)}>
            <i aria-hidden="true" className="block h-2.5 w-2.5 rounded-pill" style={{ background: c.colore ?? '#a3acba' }} />{c.nome}
          </Chip>
        ))}
      </div>

      {!categorie.length ? (
        <Vuoto titolo="Prima crea una categoria" testo="Ogni articolo sta in una categoria (Primi, Cocktail…), che decide anche se va in cucina o al bar." />
      ) : !visibili.length ? (
        <Vuoto titolo={cerca ? 'Nessun articolo trovato' : 'Nessun articolo qui'} testo={cerca ? `Nessun piatto contiene “${cerca}”.` : 'Aggiungi il primo articolo di questa categoria.'}
          azione={!cerca && filtro === 'tutti' ? <Pulsante onClick={() => setAperto('nuovo')}>Nuovo articolo</Pulsante> : undefined} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {visibili.map((a) => <RigaArticolo key={a.id} a={a} t={t} onApri={() => setAperto(a)} onCambia={(p) => void cambiaAlVolo(a, p)} />)}
        </ul>
      )}

      {aperto && (
        <EditorArticolo key={aperto === 'nuovo' ? 'nuovo' : aperto.id} articolo={aperto === 'nuovo' ? null : aperto}
          categoriaIniziale={categoria === 'tutte' ? categorie[0]?.id : categoria} onChiudi={() => setAperto(null)} />
      )}
    </Sezione>
  );
}

function MiniSwitch({ etichetta, attivo, onCambia }: { etichetta: string; attivo: boolean; onCambia: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={attivo} aria-label={etichetta} onClick={onCambia}
      className="premibile flex h-11 flex-none flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-text-muted">
      <span aria-hidden="true" className={`relative block h-5 w-9 rounded-pill transition-colors duration-fast ${attivo ? 'bg-accent' : 'bg-surface-2 ring-1 ring-inset ring-border-input'}`}>
        <span className={`absolute left-0 top-0.5 h-4 w-4 rounded-pill bg-text transition-transform duration-fast ease-out ${attivo ? "translate-x-[18px]" : "translate-x-0.5"}`} />
      </span>
      {etichetta.split(' ')[0]}
    </button>
  );
}

function RigaArticolo({ a, t, onApri, onCambia }: { a: ArticoloRiga; t: Tabelle; onApri: () => void; onCambia: (p: { attivo?: boolean; sul_sito?: boolean }) => void }) {
  const cat = t.categorie.find((c) => c.id === a.categoria_id);
  const prezzo = prezzoDi(a.id, t);
  const fc = foodCost(a.id, t);
  const pct = fc != null && prezzo > 0 ? Math.round((fc / prezzo) * 100) : null;
  return (
    <li className={`flex items-center gap-1 pr-2 ${a.attivo ? '' : 'opacity-60'}`}>
      <button type="button" onClick={onApri} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-surface-2">
        <i aria-hidden="true" className="block h-9 w-1.5 flex-none rounded-pill" style={{ background: cat?.colore ?? '#a3acba' }} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-semibold">{a.nome}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
            {cat?.nome}
            {!a.attivo && <span className="font-semibold text-warning">· disattivato</span>}
            {a.allergeni.length > 0 && <span>· {a.allergeni.length} allergeni</span>}
            {(a.etichette ?? []).map((e) => <span key={e} className="rounded-sm bg-surface-2 px-1 text-[11px] font-bold uppercase">{e === 'top' ? 'TOP' : e === 'nuovo' ? 'NEW' : e === 'gf' ? 'GF' : e === 'veg' ? 'V' : e === 'vegan' ? 'VG' : '*'}</span>)}
            {pct != null && <span className={pct > 35 ? 'text-warning' : ''}>· food cost {pct}%</span>}
          </span>
        </span>
        {a.esaurito && <span className="rounded-pill border border-warning px-2 py-0.5 text-xs font-bold text-warning">Esaurito</span>}
        <span className="w-20 flex-none text-right text-base font-semibold tabular-nums">{euro(prezzo)}</span>
      </button>
      <MiniSwitch etichetta="Cassa attivo" attivo={a.attivo} onCambia={() => onCambia({ attivo: !a.attivo })} />
      <MiniSwitch etichetta="Sito" attivo={!!a.sul_sito && a.attivo} onCambia={() => onCambia(a.attivo ? { sul_sito: !a.sul_sito } : { attivo: true, sul_sito: true })} />
    </li>
  );
}

function EditorArticolo({ articolo, categoriaIniziale, onChiudi }: { articolo: ArticoloRiga | null; categoriaIniziale?: string; onChiudi: () => void }) {
  const t = useTabelle();
  const { archivio, esegui, inCorso } = useSalva();
  const { chiedi, ui: conferma } = useConferma();
  const iva10 = t.aliquote_iva.find((x) => Number(x.percentuale) === 10) ?? t.aliquote_iva[0];

  const [nome, setNome] = useState(articolo?.nome ?? '');
  const [nomeBreve, setNomeBreve] = useState(articolo?.nome_breve ?? '');
  const [categoriaId, setCategoriaId] = useState(articolo?.categoria_id ?? categoriaIniziale ?? '');
  const [prezzo, setPrezzo] = useState<number | null>(articolo ? prezzoDi(articolo.id, t) : null);
  const [ivaId, setIvaId] = useState(articolo?.aliquota_iva_id ?? iva10?.id ?? '');
  const [centroId, setCentroId] = useState(articolo?.centro_produzione_id ?? '');
  const [allergeni, setAllergeni] = useState<Allergene[]>(articolo?.allergeni ?? []);
  const [varianti, setVarianti] = useState<string[]>(articolo ? t.articolo_varianti.filter((x) => x.articolo_id === articolo.id).map((x) => x.variante_id) : []);
  const [esaurito, setEsaurito] = useState(articolo?.esaurito ?? false);
  const [ricetta, setRicetta] = useState<Omit<DistintaRiga, 'articolo_id'>[]>(articolo ? t.distinte.filter((d) => d.articolo_id === articolo.id).map(({ articolo_id: _, ...d }) => d) : []);
  const [errore, setErrore] = useState<string | null>(null);
  const [sulSito, setSulSito] = useState(articolo?.sul_sito ?? false);
  const [etichette, setEtichette] = useState<EtichettaSito[]>(articolo?.etichette ?? []);
  const [descr, setDescr] = useState<Record<string, string>>({ ...(articolo?.descrizione ?? {}) });
  const [nota, setNota] = useState<Record<string, string>>({ ...(articolo?.nota ?? {}) });
  const [nomeI18n, setNomeI18n] = useState<Record<string, string>>({ ...(articolo?.nome_i18n ?? {}) });
  const [foto, setFoto] = useState(articolo?.immagine_url ?? '');
  const [delGiorno, setDelGiorno] = useState<string | null>(articolo?.del_giorno ?? null);
  const oggi = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });

  const categoria = t.categorie.find((c) => c.id === categoriaId);
  const centroCategoria = t.centri_produzione.find((c) => c.id === categoria?.centro_produzione_id);
  const gruppiVarianti = [...new Set(t.varianti.map((v) => v.gruppo ?? 'Altre'))];
  const costo = foodCost('__bozza', { mag_articoli: t.mag_articoli, distinte: ricetta.map((r) => ({ ...r, articolo_id: '__bozza' })) });

  const salva = () => esegui(async () => {
    if (!nome.trim()) { setErrore('Scrivi il nome'); throw new Error('Manca il nome dell’articolo.'); }
    if (prezzo == null) throw new Error('Manca il prezzo.');
    const a = await archivio.salva('articoli', {
      ...(articolo ? { id: articolo.id } : { ordine: t.articoli.length, attivo: true }),
      nome: nome.trim(), nome_breve: nomeBreve.trim() || null, categoria_id: categoriaId, aliquota_iva_id: ivaId,
      centro_produzione_id: centroId || null, allergeni, esaurito,
      sul_sito: sulSito, etichette,
      descrizione: pulisci(descr), nota: pulisci(nota), nome_i18n: pulisci(nomeI18n),
      immagine_url: foto.trim() || null, del_giorno: delGiorno,
    });
    const listino = listinoPredefinito(archivio.tabelle());
    if (listino) await archivio.salva('prezzi_listino', { listino_id: listino.id, articolo_id: a.id, prezzo_cents: prezzo });
    // Varianti e ricetta: si allineano a quelle scelte.
    const tab = archivio.tabelle();
    const primaV = tab.articolo_varianti.filter((x) => x.articolo_id === a.id).map((x) => x.variante_id);
    for (const v of primaV.filter((v) => !varianti.includes(v))) await archivio.elimina('articolo_varianti', { articolo_id: a.id, variante_id: v });
    for (const v of varianti.filter((v) => !primaV.includes(v))) await archivio.salva('articolo_varianti', { articolo_id: a.id, variante_id: v });
    const primaR = tab.distinte.filter((d) => d.articolo_id === a.id);
    for (const d of primaR.filter((d) => !ricetta.some((r) => r.mag_articolo_id === d.mag_articolo_id))) await archivio.elimina('distinte', { articolo_id: a.id, mag_articolo_id: d.mag_articolo_id });
    for (const r of ricetta.filter((r) => r.mag_articolo_id && r.quantita > 0)) await archivio.salva('distinte', { articolo_id: a.id, ...r });
    onChiudi();
  }, articolo ? 'Articolo aggiornato' : 'Articolo aggiunto al menu');

  const toggle = <T,>(lista: T[], x: T) => (lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x]);
  const pulisci = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));

  return (
    <Foglio aperto onChiudi={onChiudi} titolo={articolo ? articolo.nome : 'Nuovo articolo'} piede={<>
          {articolo && (
            articolo.attivo
              ? <Pulsante variante="fantasma" taglia="md" onClick={() => chiedi(`“${articolo.nome}” sparisce da cassa, palmari e sito. Resta nel database con lo storico: lo riattivi quando vuoi.`,
                  () => void esegui(async () => { await archivio.salva('articoli', { id: articolo.id, attivo: false }); onChiudi(); }, 'Articolo disattivato'), 'Disattiva')}>Disattiva</Pulsante>
              : <Pulsante variante="fantasma" taglia="md" onClick={() => void esegui(async () => { await archivio.salva('articoli', { id: articolo.id, attivo: true }); onChiudi(); }, 'Articolo di nuovo attivo')}>Riattiva</Pulsante>
          )}
          <span className="flex-1" />
          <Pulsante taglia="md" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" taglia="md" caricamento={inCorso} onClick={() => void salva()}>Salva</Pulsante>
        </>}>
      <div className="flex flex-col gap-4">
        <Testo etichetta="Nome" value={nome} onChange={(e) => { setNome(e.target.value); setErrore(null); }} errore={errore} autoFocus={!articolo} placeholder="Es. Paccheri alla genovese" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CampoEuro etichetta="Prezzo" valore={prezzo} onCambia={setPrezzo} />
          <Testo etichetta="Nome breve" value={nomeBreve} onChange={(e) => setNomeBreve(e.target.value)} aiuto="Su comanda e scontrino (max 38 lettere)" maxLength={38} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Seleziona etichetta="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}
            opzioni={t.categorie.map((c) => ({ valore: c.id, testo: c.nome }))} />
          <Seleziona etichetta="IVA" value={ivaId} onChange={(e) => setIvaId(e.target.value)}
            opzioni={t.aliquote_iva.map((a) => ({ valore: a.id, testo: `${a.descrizione} · reparto ${a.reparto_rt}` }))} />
        </div>
        <Seleziona etichetta="Dove si prepara" value={centroId} onChange={(e) => setCentroId(e.target.value)}
          aiuto="La comanda esce sulla stampante di questo reparto."
          opzioni={[{ valore: '', testo: `Come la categoria${centroCategoria ? ` (${centroCategoria.nome})` : ''}` }, ...t.centri_produzione.map((c) => ({ valore: c.id, testo: c.nome }))]} />

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-text-muted">Allergeni</legend>
          <div className="flex flex-wrap gap-2">
            {ALLERGENI.map((x) => <Chip key={x} tono="allergene" attivo={allergeni.includes(x)} onClick={() => setAllergeni(toggle(allergeni, x))}>{ALLERGENI_ETICHETTA[x]}</Chip>)}
          </div>
        </fieldset>

        {t.varianti.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-text-muted">Varianti proposte al cameriere</legend>
            <div className="flex flex-col gap-3">
              {gruppiVarianti.map((g) => (
                <div key={g}>
                  <p className="mb-1.5 text-xs font-semibold text-text-muted">{g}</p>
                  <div className="flex flex-wrap gap-2">
                    {t.varianti.filter((v) => (v.gruppo ?? 'Altre') === g).map((v) => (
                      <Chip key={v.id} attivo={varianti.includes(v.id)} onClick={() => setVarianti(toggle(varianti, v.id))}>
                        {v.nome}{v.delta_cents ? ` ${v.delta_cents > 0 ? '+' : ''}${euro(v.delta_cents, false)}` : ''}
                      </Chip>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <Ricetta ricetta={ricetta} setRicetta={setRicetta} t={t} costo={costo} prezzo={prezzo} />

        <Interruttore etichetta="Esaurito" descrizione="Il cameriere non può ordinarlo; sul sito compare come “non disponibile oggi”." attivo={esaurito} onCambia={setEsaurito} />

        <fieldset className="rounded-lg border border-border p-3">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-text-muted"><Globe size={16} weight="bold" aria-hidden />Menu del sito</legend>
          <div className="flex flex-col gap-3">
            <Interruttore etichetta="Mostra sul sito" descrizione="Compare su mooreafoodclub.it/menu entro un minuto." attivo={sulSito} onCambia={setSulSito} />
            <div className="flex flex-wrap items-center gap-2">
              {(Object.keys(ETICHETTE_SITO) as EtichettaSito[]).map((e) => <Chip key={e} attivo={etichette.includes(e)} onClick={() => setEtichette(toggle(etichette, e))}>{ETICHETTE_SITO[e]}</Chip>)}
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-bg p-3">
              <span className="flex-1 text-sm">
                <strong className="block">Piatto del giorno</strong>
                <span className="text-text-muted">{delGiorno ? (delGiorno === oggi ? 'Sul sito solo oggi.' : `Sul sito solo il ${new Date(delGiorno).toLocaleDateString('it-IT')}.`) : 'Sempre nel menu (non è un piatto del giorno).'}</span>
              </span>
              {delGiorno
                ? <Pulsante taglia="md" onClick={() => setDelGiorno(null)}>Sempre</Pulsante>
                : <Pulsante taglia="md" onClick={() => { setDelGiorno(oggi); setSulSito(true); }}>Solo oggi</Pulsante>}
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-text-muted">Descrizione (italiano)</span>
              <textarea rows={2} value={descr.it ?? ''} onChange={(e) => setDescr({ ...descr, it: e.target.value })} placeholder="Ingredienti, come sul menu"
                className="rounded-md border border-border-input bg-bg px-3 py-2 text-base outline-none focus:border-focus" />
            </label>
            <Testo etichetta="Nota sotto il piatto (italiano)" value={nota.it ?? ''} onChange={(e) => setNota({ ...nota, it: e.target.value })} placeholder="Es. La versione senza glutine è servita senza avocado." />
            <Testo etichetta="Foto (indirizzo)" value={foto} onChange={(e) => setFoto(e.target.value)} placeholder="https://…" aiuto="Facoltativa: sul sito appare “Vedi foto”." />
            <details className="rounded-md bg-bg p-3">
              <summary className="cursor-pointer text-sm font-semibold">Traduzioni ({Object.keys(LINGUE_SITO).filter((l) => l !== 'it' && descr[l]).length}/6)</summary>
              <div className="mt-3 flex flex-col gap-4">
                {Object.entries(LINGUE_SITO).filter(([l]) => l !== 'it').map(([l, nomeLingua]) => (
                  <div key={l} className="flex flex-col gap-2">
                    <p className="text-sm font-bold">{nomeLingua}</p>
                    <Testo etichetta="Nome (se diverso)" value={nomeI18n[l] ?? ''} onChange={(e) => setNomeI18n({ ...nomeI18n, [l]: e.target.value })} placeholder={nome} />
                    <Testo etichetta="Descrizione" value={descr[l] ?? ''} onChange={(e) => setDescr({ ...descr, [l]: e.target.value })} />
                    {(nota.it || nota[l]) && <Testo etichetta="Nota" value={nota[l] ?? ''} onChange={(e) => setNota({ ...nota, [l]: e.target.value })} />}
                  </div>
                ))}
              </div>
            </details>
          </div>
        </fieldset>

      </div>
      {conferma}
    </Foglio>
  );
}

function Ricetta({ ricetta, setRicetta, t, costo, prezzo }: {
  ricetta: Omit<DistintaRiga, 'articolo_id'>[]; setRicetta: (r: Omit<DistintaRiga, 'articolo_id'>[]) => void;
  t: Tabelle; costo: number | null; prezzo: number | null;
}) {
  const liberi = t.mag_articoli.filter((m) => !ricetta.some((r) => r.mag_articolo_id === m.id));
  const pct = costo != null && prezzo ? Math.round((costo / prezzo) * 100) : null;
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-semibold text-text-muted">Ricetta per una porzione</legend>
      <p className="mb-3 text-xs text-text-muted">Quando il conto si chiude, questi ingredienti escono dal magazzino.</p>
      {!t.mag_articoli.length ? (
        <p className="text-sm text-text-muted">Aggiungi prima i prodotti in Magazzino → Scorte.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {ricetta.map((r, i) => {
            const m = t.mag_articoli.find((x) => x.id === r.mag_articolo_id);
            const agg = (p: Partial<typeof r>) => setRicetta(ricetta.map((x, j) => (j === i ? { ...x, ...p } : x)));
            return (
              <div key={r.mag_articolo_id} className="rounded-md bg-bg p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="font-semibold">{m?.nome}</p>
                  <button type="button" aria-label={`Togli ${m?.nome}`} onClick={() => setRicetta(ricetta.filter((_, j) => j !== i))}
                    className="premibile -my-2 grid h-10 w-10 place-items-center rounded-md text-text-muted hover:bg-surface-2"><Trash size={18} weight="bold" aria-hidden="true" /></button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <CampoNumero etichetta="Quantità netta" valore={r.quantita} unita={m?.um_uso} onCambia={(n) => agg({ quantita: n ?? 0 })} />
                  <CampoNumero etichetta="Resa (calo cottura)" valore={r.resa_pct} unita="%" onCambia={(n) => agg({ resa_pct: n && n <= 100 ? n : 100 })} />
                </div>
              </div>
            );
          })}
          {liberi.length > 0 && (
            <select aria-label="Aggiungi un ingrediente" value="" onChange={(e) => e.target.value && setRicetta([...ricetta, { mag_articolo_id: e.target.value, quantita: 0, resa_pct: 100 }])}
              className="h-touch rounded-md border border-dashed border-border-input bg-bg px-3 text-base text-text-muted outline-none focus:border-focus">
              <option value="">+ Aggiungi ingrediente</option>
              {liberi.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.um_uso})</option>)}
            </select>
          )}
          {costo != null && (
            <p className="text-sm">
              Costo porzione <strong className="tabular-nums">{euro(costo)}</strong>
              {pct != null && <> · food cost <strong className={pct > 35 ? 'text-warning' : 'text-success'}>{pct}%</strong></>}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
