import { giornoServizioOggi } from './periodo';
import { istantiPeriodo } from './periodo';
// Livello dati. Due implementazioni con la stessa interfaccia:
//  - FakeDataLayer: in memoria (modalità demo e test);
//  - SupabaseDataLayer (nell'app): database vero, con cache locale aggiornata in tempo reale.
// Le letture sono immediate (dalla cache); le scritture sono asincrone.

import type { Allergene, Caparra, Cliente, Comanda, DatiFiscali, Documento, Fattura, Impostazioni, MessaggioReparto, MovimentoCassa, Prenotazione, PrintJob, StatoLavoro, RigaComanda, RigaVariante, Sospeso, StatoFattura, StoricoCliente, TipoMessaggio, TipoMovimentoCassa, TipoPagamento, PonteStampa } from './types';
import { MINUTI_SOSPENSIONE } from './types';
import { comandaSulTavolo, controllaSceltaMenu, promoInVigore, TIPI_INCASSO_SOSPESO } from './servizio';
import { xmlApriCassetto, type StatoRt } from './epson';
import { nomeCliente } from './types';
import type { Setup } from './seed';
import { preparaFatturaConto } from './fatturaConto';
import { ErroreDominio, preparaAnnullaConto, preparaAnnullo, preparaProforma, preparaReso, preparaRistampa, preparaChiusura, preparaIncasso, preparaInvio, preparaMessaggio, preparaPreconto, preparaStorno, type Incasso } from './operazioni';
import type { CalcoloFattura } from './fattura';
import type { DatiPeriodo } from './report';
import { calcolaConto } from './conto';

const NON_FISCALI = new Set(['comanda', 'preconto', 'non_fiscale']);

export { ErroreDominio, type Incasso };

export interface NuovaRiga {
  /** Articolo del menu. Assente = voce libera (serve "libera"). */
  articoloId?: string;
  libera?: VoceLibera;
  quantita?: number; varianti?: RigaVariante[]; note?: string; portata?: number; posto?: number;
}

/** Voce fuori menu, creata al volo: non diventa un articolo. */
export interface VoceLibera { descrizione: string; prezzoCents: number; centroId: string | null; aliquotaIvaId: string }

export interface NuovoMessaggio { centriIds: string[]; tipo: TipoMessaggio; testo?: string; portata?: number; comandaId?: string }

export interface NuovaFattura {
  clienteId: string; documentoId?: string; comandaId?: string; data: string;
  calcolo: CalcoloFattura; xml: string; progressivo: string; intestatario: string;
}

export interface DatiPiva { valida: boolean; errore?: string; ragioneSociale?: string; via?: string; civico?: string; cap?: string; comune?: string; provincia?: string }

export type ClienteNuovo = Omit<Cliente, 'id'> & { id?: string };

export interface ChiusuraFiscale {
  giorno: string; zNumero?: number; totali: Record<string, unknown>; createdAt: string;
  /** Stato del lavoro di stampa dello Z sull'RT. */
  stato: StatoLavoro | 'sconosciuto';
  errore?: string;
}

export interface Operatore { id: string; nome: string; ruolo: string }

/** Data di gestione: il giorno ancora da chiudere con lo Z. Se è prima di oggi, manca una chiusura. */
export interface GiornataGestione {
  oggi: string; gestione: string; ultimaZ?: string;
  /** Scontrini emessi dopo l'ultimo Z (finiranno nel prossimo). */
  scontriniAperti: number; incassoAperto: number;
}

export interface EsitoLavoro {
  ok: boolean; errore?: string; incerto?: boolean; zNumero?: number; docNumero?: number; data?: string; matricola?: string;
}

export interface DataLayer {
  setup(): Setup;
  comandeAperte(): Comanda[];
  comanda(id: string): Comanda | undefined;
  comandaDelTavolo(tavoloId: string): Comanda | undefined;
  righe(comandaId: string): RigaComanda[];
  documenti(comandaId: string): Documento[];
  lavori(): PrintJob[];
  righeDaPreparare(centroId: string): { comanda: Comanda; righe: RigaComanda[] }[];

  login(pin: string): Promise<Operatore | null>;
  apriTavolo(tavoloId: string, coperti: number, operatore: Operatore, prenotazioneId?: string): Promise<Comanda>;
  /** Prenotazioni della giornata di servizio (da Table Flow). */
  prenotazioni(): Prenotazione[];
  /** Prenotazioni di un periodo qualsiasi (planning): dal compreso, al escluso. */
  prenotazioniPeriodo(dal: string, al: string): Promise<Prenotazione[]>;
  segnaNonPresentato(prenotazioneId: string): Promise<void>;
  /** Legge subito le prenotazioni nuove da Table Flow (dove c'è il collegamento). */
  sincronizzaPrenotazioni?(): Promise<{ importate: number; inviate: number; errori: string[] }>;
  /** Avvisa appena c'è uno stato da mandare a Table Flow (tavolo pagato, seduto…). */
  allUscitaTableFlow?(cb: () => void): () => void;
  /** Aggiunge un piatto (o una voce libera). Lo stesso piatto senza varianti, non ancora inviato, aumenta la quantità. */
  aggiungiRiga(comandaId: string, r: NuovaRiga): Promise<RigaComanda>;
  togliRiga(rigaId: string): Promise<void>;
  /** Solo righe non ancora inviate. 0 = toglie la riga. */
  cambiaQuantita(rigaId: string, quantita: number): Promise<void>;
  impostaAllergeni(comandaId: string, a: { allergene: Allergene; posto?: number }[]): Promise<void>;
  impostaSconto(comandaId: string, sconto: import('./types').ScontoConto | null): Promise<void>;
  invia(comandaId: string, idempotencyKey: string, operatore?: Operatore, portata?: number): Promise<PrintJob[]>;
  /** `quantita` minore della riga: se ne toglie solo una parte (3 cozze, ne tolgo 1). */
  storna(rigaId: string, motivo: string, idempotencyKey: string, operatore?: Operatore, quantita?: number): Promise<void>;
  /** Offerto dalla casa: il piatto resta (cucina e bar non ricevono niente), sul conto vale 0. */
  offri(rigaId: string, omaggio: boolean, operatore?: Operatore): Promise<void>;
  /** Prezzo diverso solo per questo conto (il listino non cambia). */
  cambiaPrezzo(rigaId: string, prezzoCents: number, operatore?: Operatore): Promise<void>;
  /** Riga già inviata: ne aggiunge altri (es. seconda bottiglia già portata) senza mandare niente ai reparti. */
  aumentaServita(rigaId: string, quantita: number, operatore?: Operatore): Promise<void>;
  segnaPronte(rigaIds: string[]): Promise<void>;
  preconto(comandaId: string, idempotencyKey: string, persone?: number): Promise<void>;
  incassa(comandaId: string, incasso: Incasso, idempotencyKey: string, operatore?: Operatore): Promise<Documento>;
  /** Incassa con la fattura al posto dello scontrino (il cliente la chiede al conto): niente RT, numero di fattura dal server. */
  /** Dati dell'azienda dalla partita IVA (VIES): da far confermare al cliente. */
  cercaPiva(piva: string): Promise<DatiPiva>;
  incassaConFattura(comandaId: string, incasso: Incasso, cliente: Cliente, idempotencyKey: string, operatore?: Operatore): Promise<{ documento: Documento; fattura: Fattura }>;

  /** Piatto finito ("86"): sparisce dalla scelta su tutti i dispositivi finché non torna disponibile. */
  impostaEsaurito(articoloId: string, esaurito: boolean): Promise<void>;
  /** Sposta il conto su un tavolo libero. */
  spostaComanda(comandaId: string, tavoloId: string): Promise<void>;
  /** Unisce il conto di un altro tavolo a questo (righe e coperti). */
  unisciComande(destinazioneId: string, origineId: string): Promise<void>;
  /** Sposta alcune righe su un altro conto aperto. */
  spostaRighe(rigaIds: string[], destinazioneId: string): Promise<void>;
  annullaDocumento(documentoId: string, idempotencyKey: string, operatore?: Operatore): Promise<void>;
  /** Reso parziale di uno scontrino: righe e quantità scelte, rimborso in contanti o sulla carta. */
  resoDocumento(documentoId: string, scelte: { indice: number; quantita: number }[], rimborso: 'contanti' | 'carta', idempotencyKey: string, operatore?: Operatore): Promise<void>;
  /** Ristampa della comanda per un reparto (o tutti). */
  ristampa(comandaId: string, idempotencyKey: string, centroId?: string, righeIds?: string[]): Promise<void>;
  /** Coperti del conto (0 = bar, niente coperto). */
  cambiaCoperti(comandaId: string, coperti: number): Promise<void>;
  /** Annulla un conto aperto senza scontrini (prove, tavolo aperto per errore). Il tavolo torna libero. */
  annullaComanda(comandaId: string, motivo: string, idempotencyKey: string, operatore?: Operatore, avvisaReparti?: boolean): Promise<void>;
  /** Chiude il conto come proforma: niente scontrino né incasso, i prodotti escono dal magazzino. */
  chiudiProforma(comandaId: string, p: { motivo: string; nome?: string; stampa?: boolean }, idempotencyKey: string, operatore?: Operatore): Promise<void>;
  /** Chiusure fiscali fatte (più recenti per prime). */
  chiusure(giorni: number): Promise<ChiusuraFiscale[]>;
  /** Data di gestione e scontrini non ancora chiusi. */
  giornataGestione(): Promise<GiornataGestione>;
  /** Chiusura fiscale (Z) con i totali della giornata. */
  chiusuraFiscale(totali: object, idempotencyKey: string, operatore?: Operatore): Promise<void>;
  /** Conti, righe e scontrini degli ultimi n giorni di servizio (1 = oggi). */
  /** Numero di giorni fino a oggi, oppure un periodo dal… al… (giorni di servizio). */
  datiPeriodo(periodo: number | import('./periodo').Periodo): Promise<DatiPeriodo>;

  /** Conto senza tavolo: al banco o da asporto, con un nome facoltativo. */
  apriBanco(canale: 'banco' | 'asporto', nome: string, operatore: Operatore): Promise<Comanda>;
  /** Unisce tavoli liberi a un conto aperto (gruppo grande): un solo conto, tutti i tavoli occupati. */
  unisciTavoli(comandaId: string, tavoloIds: string[]): Promise<void>;
  /** Toglie un tavolo unito: torna libero. */
  separaTavolo(comandaId: string, tavoloId: string): Promise<void>;
  /** Menu fisso: riga del menu (con il prezzo) e i piatti scelti (a prezzo zero, vanno in cucina). */
  aggiungiMenu(comandaId: string, articoloId: string, scelte: { articoloId: string; gruppo: number }[]): Promise<void>;

  /** Conti sospesi e addebiti in camera (aperti e incassati negli ultimi 60 giorni). */
  sospesi(): Promise<Sospeso[]>;
  incassaSospeso(id: string, tipo: TipoPagamento, operatore?: Operatore): Promise<void>;
  caparre(): Promise<Caparra[]>;
  salvaCaparra(c: Omit<Caparra, 'id' | 'stato' | 'createdAt'>, operatore?: Operatore): Promise<Caparra>;
  restituisciCaparra(id: string): Promise<void>;
  /** Corregge una caparra (errore di battitura); non se è già stata usata in un conto. */
  modificaCaparra(id: string, c: Pick<Caparra, 'nome' | 'importoCents' | 'metodo' | 'nota'>): Promise<void>;
  /** Elimina una caparra inserita per errore; non se è già stata usata in un conto. */
  eliminaCaparra(id: string): Promise<void>;
  /** Aggancia la caparra a un conto aperto (null = la stacca): resta salvata anche tornando in sala. */
  collegaCaparra(id: string, comandaId: string | null): Promise<void>;
  /** Lega la caparra a una prenotazione (null = nessuna): all'apertura del tavolo si aggancia da sola. */
  collegaCaparraPrenotazione(id: string, prenotazioneId: string | null): Promise<void>;
  /** Movimenti del cassetto della giornata di servizio. */
  movimentiCassa(): Promise<MovimentoCassa[]>;
  registraMovimento(tipo: TipoMovimentoCassa, importoCents: number, causale: string, idempotencyKey: string, operatore?: Operatore): Promise<void>;
  apriCassetto(idempotencyKey: string): Promise<void>;
  salvaImpostazioni(i: Impostazioni): Promise<void>;

  /** Messaggi ai reparti delle ultime ore (i più recenti per primi). */
  messaggi(): MessaggioReparto[];
  inviaMessaggio(m: NuovoMessaggio, idempotencyKey: string, operatore?: Operatore): Promise<void>;
  segnaMessaggioVisto(id: string): Promise<void>;

  /** Anagrafica clienti (condivisa tra i locali del gruppo). */
  cercaClienti(testo: string): Promise<Cliente[]>;
  cliente(id: string): Promise<Cliente | null>;
  salvaCliente(c: ClienteNuovo): Promise<Cliente>;
  impostaCliente(comandaId: string, clienteId: string | null): Promise<void>;
  storicoCliente(id: string): Promise<StoricoCliente>;

  /** Dati del locale per le fatture. */
  salvaDatiFiscali(d: DatiFiscali): Promise<void>;
  emettiFattura(f: NuovaFattura, idempotencyKey: string, operatore?: Operatore): Promise<Fattura>;
  fatture(giorni: number): Promise<Fattura[]>;
  impostaStatoFattura(id: string, stato: StatoFattura): Promise<void>;
  /** Stampa non fiscale (es. copia di cortesia della fattura) sulla stampante dei preconti. */
  stampaNonFiscale(ticket: import('./ticket').Ticket, idempotencyKey: string): Promise<void>;

  /** Solo l'app di cassa: prende i lavori da stampare (nessun altro dispositivo li riceve). */
  prendiLavori(max?: number): Promise<PrintJob[]>;
  /** Casse che stampano (vive o no): servono per l'avviso "nessuna cassa accesa". */
  ponti(): PonteStampa[];
  /** Battito della cassa che stampa, con lo stato del registratore se appena letto. */
  battito(nome: string, versione: string, statoRt?: StatoRt): Promise<void>;
  /** Lavoro rimasto in coda a cassa spenta: stampalo adesso o scartalo. */
  decidiLavoro(jobId: string, stampa: boolean): Promise<void>;
  /** Rimanda subito una stampa non fiscale, sulla stessa stampante o su un'altra. */
  rimandaLavoro(jobId: string, stampanteId?: string): Promise<void>;
  esitoLavoro(jobId: string, esito: EsitoLavoro): Promise<void>;

  subscribe(fn: () => void): () => void;
}

const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));

export class FakeDataLayer implements DataLayer {
  private s: Setup;
  protected _comande = new Map<string, Comanda>();
  protected _righe = new Map<string, RigaComanda>();
  protected _documenti = new Map<string, Documento>();
  protected _lavori = new Map<string, PrintJob>();
  private _prenotazioni = new Map<string, Prenotazione>();
  private chiavi = new Map<string, unknown>();
  private listeners = new Set<() => void>();
  protected numero = 0;
  private seq = 0;

  constructor(setup: Setup, protected now: () => Date = () => new Date()) { this.s = setup; }

  private emit() { for (const l of this.listeners) l(); }
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private idem<T>(key: string, fn: () => T): T {
    if (this.chiavi.has(key)) return this.chiavi.get(key) as T;
    const r = fn(); this.chiavi.set(key, r); this.emit(); return r;
  }
  private stamp() { return this.now().toISOString() + String(++this.seq).padStart(6, '0'); }

  setup() { return this.s; }
  /** Demo: la Gestione ha cambiato listino o sala. */
  impostaSetup(s: Setup) { this.s = s; this.emit(); }
  comandeAperte() { return [...this._comande.values()].filter((c) => c.stato === 'aperta' || c.stato === 'preconto'); }
  comanda(id: string) { return this._comande.get(id); }
  comandaDelTavolo(tavoloId: string) { return comandaSulTavolo(this.comandeAperte(), tavoloId); }
  righe(comandaId: string) { return [...this._righe.values()].filter((r) => r.comandaId === comandaId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  documenti(comandaId: string) { return [...this._documenti.values()].filter((d) => d.comandaId === comandaId); }
  lavori() { return [...this._lavori.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }

  righeDaPreparare(centroId: string) {
    const out: { comanda: Comanda; righe: RigaComanda[] }[] = [];
    for (const c of this.comandeAperte()) {
      const r = this.righe(c.id).filter((x) => x.centroProduzioneId === centroId && (x.stato === 'inviata' || x.stato === 'in_preparazione' || x.stato === 'pronta'));
      if (r.some((x) => x.stato !== 'pronta')) out.push({ comanda: c, righe: r });
    }
    return out.sort((a, b) => (a.righe[0].inviataAt ?? '').localeCompare(b.righe[0].inviataAt ?? ''));
  }

  async login(pin: string) {
    const o = this.s.operatori.find((x) => x.pin === pin);
    return o ? { id: o.id, nome: o.nome, ruolo: o.ruolo } : null;
  }

  async apriTavolo(tavoloId: string, coperti: number, operatore: Operatore, prenotazioneId?: string): Promise<Comanda> {
    if (this.comandaDelTavolo(tavoloId)) throw new ErroreDominio('Il tavolo è già aperto: tornando in sala lo trovi occupato');
    if (!this.s.tavoli.some((t) => t.id === tavoloId)) throw new ErroreDominio('Tavolo inesistente');
    const p = prenotazioneId ? this._prenotazioni.get(prenotazioneId) : undefined;
    const c: Comanda = {
      id: uid(), numero: ++this.numero, tavoloId, coperti, operatore: operatore.nome, stato: 'aperta',
      apertaAt: this.now().toISOString(), allergeniTavolo: (p?.allergeni ?? []).map((allergene) => ({ allergene })), version: 1,
      prenotazioneId: p?.id,
    };
    if (p) this._prenotazioni.set(p.id, { ...p, stato: 'arrivata', tavoloId });
    this._comande.set(c.id, c);
    // Caparre legate alla prenotazione: si agganciano da sole al conto.
    if (p) this._caparre = this._caparre.map((k) => (k.prenotazioneId === p.id && k.stato === 'aperta' && !this.comandeAperte().some((x) => x.id === k.comandaId && x.id !== c.id) ? { ...k, comandaId: c.id } : k));
    this.emit(); return c;
  }

  prenotazioni() { return [...this._prenotazioni.values()].sort((a, b) => a.inizio.localeCompare(b.inizio)); }
  async prenotazioniPeriodo(dal: string, al: string) { return this.prenotazioni().filter((p) => p.inizio >= dal && p.inizio < al && p.stato !== 'cancellata'); }
  /** Demo e test: prenotazioni come se fossero arrivate da Table Flow. */
  impostaPrenotazioni(p: Prenotazione[]) { this._prenotazioni = new Map(p.map((x) => [x.id, x])); this.emit(); }
  async segnaNonPresentato(id: string) {
    const p = this._prenotazioni.get(id);
    if (!p) throw new ErroreDominio('Prenotazione inesistente');
    this._prenotazioni.set(id, { ...p, stato: 'mancata' }); this.emit();
  }

  private comandaAperta(id: string) {
    const c = this._comande.get(id);
    if (!c) throw new ErroreDominio('Comanda inesistente');
    if (c.stato === 'chiusa' || c.stato === 'annullata') throw new ErroreDominio('La comanda è chiusa');
    return c;
  }

  async aggiungiRiga(comandaId: string, r: NuovaRiga): Promise<RigaComanda> {
    const c = this.comandaAperta(comandaId);
    const uguale = rigaUguale(this.righe(comandaId), r);
    if (uguale) { uguale.quantita += r.quantita ?? 1; c.version++; this.emit(); return uguale; }
    const nuova = nuovaRiga(this.s, comandaId, r, uid(), this.stamp());
    const riga = c.tavoloId ? conReparto(this.s, nuova) : nuova;
    this._righe.set(riga.id, riga);
    if (c.stato === 'preconto') c.stato = 'aperta';
    c.version++; this.emit(); return riga;
  }

  async cambiaQuantita(rigaId: string, quantita: number) {
    const r = this._righe.get(rigaId);
    if (!r) return;
    if (r.stato !== 'da_inviare' && r.stato !== 'in_attesa_marcia') throw new ErroreDominio('Il piatto è già stato inviato: per toglierlo fai lo storno');
    if (quantita <= 0) { this._righe.delete(rigaId); for (const f of [...this._righe.values()]) if (f.parentId === rigaId) this._righe.delete(f.id); } else r.quantita = quantita;
    const c = this._comande.get(r.comandaId); if (c) c.version++;
    this.emit();
  }

  async togliRiga(rigaId: string) {
    const r = this._righe.get(rigaId);
    if (!r) return;
    if (r.stato !== 'da_inviare' && r.stato !== 'in_attesa_marcia') throw new ErroreDominio('Il piatto è già stato inviato: per toglierlo fai lo storno');
    this._righe.delete(rigaId);
    for (const f of [...this._righe.values()]) if (f.parentId === rigaId) this._righe.delete(f.id);
    this.emit();
  }

  async impostaAllergeni(comandaId: string, a: { allergene: Allergene; posto?: number }[]) {
    this.comandaAperta(comandaId).allergeniTavolo = a; this.emit();
  }

  async impostaSconto(comandaId: string, sconto: import('./types').ScontoConto | null) {
    this.comandaAperta(comandaId).sconto = sconto ?? undefined; this.emit();
  }

  private nuovoLavoro(p: Omit<PrintJob, 'id' | 'stato' | 'tentativi' | 'createdAt'>): PrintJob {
    const j: PrintJob = { ...p, id: uid(), stato: 'in_coda', tentativi: 0, createdAt: this.stamp() };
    this._lavori.set(j.id, j); return j;
  }

  async invia(comandaId: string, key: string, _op?: Operatore, portata?: number): Promise<PrintJob[]> {
    return this.idem(key, () => {
      const c = this.comandaAperta(comandaId);
      const quando = this.now().toISOString();
      const prep = preparaInvio(this.s, c, this.righe(comandaId), quando, portata);
      const jobs = prep.lavori.map((l, i) => this.nuovoLavoro({ tipo: 'comanda', stampanteId: l.stampanteId, idempotencyKey: `${key}:${i + 1}`, comandaId, ticket: l.ticket }));
      for (const id of prep.righeIds) { const r = this._righe.get(id)!; r.stato = 'inviata'; r.inviataAt = quando; }
      c.version++;
      return jobs;
    });
  }

  async offri(rigaId: string, omaggio: boolean) {
    const r = this._righe.get(rigaId);
    if (!r) throw new ErroreDominio('Riga inesistente');
    if (r.stato === 'stornata') throw new ErroreDominio('Questo piatto è già stato stornato');
    if (this.documenti(r.comandaId).some((d) => ['emesso', 'in_emissione', 'da_verificare'].includes(d.stato))) throw new ErroreDominio('Il conto è già stato pagato in parte');
    r.omaggio = omaggio; const c = this._comande.get(r.comandaId); if (c) c.version++;
    this.emit();
  }

  async cambiaPrezzo(rigaId: string, prezzoCents: number) {
    const r = this._righe.get(rigaId);
    if (!r) throw new ErroreDominio('Riga inesistente');
    if (prezzoCents < 0) throw new ErroreDominio('Il prezzo non può essere negativo');
    if (r.stato === 'stornata') throw new ErroreDominio('Questo piatto è già stato stornato');
    if (this.documenti(r.comandaId).some((d) => ['emesso', 'in_emissione', 'da_verificare'].includes(d.stato))) throw new ErroreDominio('Il conto è già stato pagato in parte');
    r.prezzoUnitarioCents = prezzoCents; const c = this._comande.get(r.comandaId); if (c) c.version++;
    this.emit();
  }

  async aumentaServita(rigaId: string, quantita: number) {
    const r = this._righe.get(rigaId);
    if (!r) throw new ErroreDominio('Riga inesistente');
    if (!(quantita > 0) || quantita > 99) throw new ErroreDominio('Quantità non valida');
    if (['stornata', 'da_inviare', 'in_attesa_marcia'].includes(r.stato)) throw new ErroreDominio('Questo piatto non è ancora stato inviato: cambia la quantità nella comanda');
    if (r.parentId || [...this._righe.values()].some((x) => x.parentId === r.id)) throw new ErroreDominio('I piatti dei menu non si aumentano così: aggiungi un altro menu');
    if (this.documenti(r.comandaId).some((d) => ['emesso', 'in_emissione', 'da_verificare'].includes(d.stato))) throw new ErroreDominio('Il conto è già stato pagato in parte');
    r.quantita += quantita; const c = this._comande.get(r.comandaId); if (c) c.version++;
    this.emit();
  }

  async storna(rigaId: string, motivo: string, key: string, _operatore?: Operatore, quantita?: number) {
    this.idem(key, () => {
      const r = this._righe.get(rigaId);
      if (!r) throw new ErroreDominio('Riga inesistente');
      const c = this.comandaAperta(r.comandaId);
      const haFigli = this.righe(c.id).some((f) => f.parentId === r.id);
      if (quantita && quantita < r.quantita && !haFigli && r.stato !== 'stornata') {
        const parte: RigaComanda = { ...r, id: uid(), quantita, stato: 'stornata', motivoStorno: motivo };
        const prep = preparaStorno(this.s, c, { ...r, quantita }, motivo, this.now().toISOString());
        r.quantita -= quantita;
        this._righe.set(parte.id, parte);
        if (prep) this.nuovoLavoro({ tipo: 'comanda', stampanteId: prep.stampanteId, idempotencyKey: key, comandaId: c.id, ticket: prep.ticket });
        return true;
      }
      const prep = preparaStorno(this.s, c, r, motivo, this.now().toISOString());
      r.stato = 'stornata'; r.motivoStorno = motivo;
      if (prep) this.nuovoLavoro({ tipo: 'comanda', stampanteId: prep.stampanteId, idempotencyKey: key, comandaId: c.id, ticket: prep.ticket });
      // Menu fisso: con il menu si stornano anche i piatti scelti.
      this.righe(c.id).filter((f) => f.parentId === r.id && f.stato !== 'stornata').forEach((f, i) => {
        const pf = preparaStorno(this.s, c, f, motivo, this.now().toISOString());
        f.stato = 'stornata'; f.motivoStorno = motivo;
        if (pf) this.nuovoLavoro({ tipo: 'comanda', stampanteId: pf.stampanteId, idempotencyKey: `${key}:${i + 1}`, comandaId: c.id, ticket: pf.ticket });
      });
      return true;
    });
  }

  async segnaPronte(rigaIds: string[]) {
    for (const id of rigaIds) { const r = this._righe.get(id); if (r && r.stato !== 'stornata') r.stato = 'pronta'; }
    this.emit();
  }

  async preconto(comandaId: string, key: string, persone?: number) {
    this.idem(key, () => {
      const c = this.comandaAperta(comandaId);
      const cap = this._caparre.filter((k) => k.comandaId === comandaId && k.stato === 'aperta');
      const prep = preparaPreconto(this.s, c, this.righe(comandaId), this.now().toISOString(), persone, cap);
      c.stato = 'preconto';
      return this.nuovoLavoro({ tipo: 'preconto', stampanteId: prep.stampanteId, idempotencyKey: key, comandaId, ticket: prep.ticket });
    });
  }

  async incassa(comandaId: string, inc: Incasso, key: string): Promise<Documento> {
    return this.idem(key, () => {
      const c = this.comandaAperta(comandaId);
      if (this.documenti(comandaId).some((d) => d.stato === 'in_emissione' || d.stato === 'da_verificare'))
        throw new ErroreDominio('C’è uno scontrino in stampa o da verificare: controlla la cassa prima di continuare');
      const prep = preparaIncasso(this.s, c, this.righe(comandaId), { ...inc, docEmessi: this.documenti(comandaId) });
      const doc: Documento = {
        id: uid(), comandaId, tipo: 'documento_commerciale', stato: 'in_emissione', righe: prep.righe, scontoCents: prep.scontoCents,
        totaleCents: prep.totaleCents, pagamenti: inc.pagamenti, quota: inc.quota, parte: inc.parte, idempotencyKey: key, createdAt: this.now().toISOString(),
      };
      this._documenti.set(doc.id, doc);
      this.nuovoLavoro({ tipo: 'documento_commerciale', stampanteId: prep.stampanteId, idempotencyKey: key, comandaId, documentoId: doc.id, xml: prep.xml });
      return doc;
    });
  }

  async cercaPiva(piva: string): Promise<DatiPiva> {
    // Demo: risposta finta, per provare il flusso senza internet.
    if (!/^\d{11}$/.test(piva)) return { valida: false, errore: 'Partita IVA non valida (controlla le 11 cifre)' };
    return { valida: true, ragioneSociale: 'AZIENDA DEMO SRL', via: 'Via Roma', civico: '1', cap: '84010', comune: 'Maiori', provincia: 'SA' };
  }
  async incassaConFattura(comandaId: string, inc: Incasso, cliente: Cliente, key: string): Promise<{ documento: Documento; fattura: Fattura }> {
    const gia = this.chiavi.get(key) as { documento: Documento; fattura: Fattura } | undefined;
    if (gia) return gia;
    const c = this.comandaAperta(comandaId);
    if (this.documenti(comandaId).some((d) => d.stato === 'in_emissione' || d.stato === 'da_verificare'))
      throw new ErroreDominio('C’è uno scontrino in stampa o da verificare: controlla la cassa prima di continuare');
    for (const p of inc.pagamenti) if (p.descrizione?.startsWith('caparra:') && !this._caparre.some((k) => k.id === p.descrizione!.slice(8) && k.stato === 'aperta'))
      throw new ErroreDominio('Questa caparra è già stata usata o restituita.');
    const f = preparaFatturaConto(this.s, c, this.righe(comandaId), { ...inc, docEmessi: this.documenti(comandaId) }, cliente, this.now());
    const documento: Documento = {
      id: uid(), comandaId, tipo: 'fattura', stato: 'emesso', righe: f.prep.righe, scontoCents: f.prep.scontoCents,
      totaleCents: f.prep.totaleCents, pagamenti: inc.pagamenti, quota: inc.quota, parte: inc.parte, idempotencyKey: key, createdAt: this.now().toISOString(),
    };
    const fattura = await this.emettiFattura({ clienteId: cliente.id, documentoId: documento.id, comandaId, data: f.data, calcolo: f.calcolo, xml: f.xml, progressivo: f.progressivo, intestatario: f.intestatario }, key + ':f');
    this._documenti.set(documento.id, documento);
    this.registraDaDocumento(documento);
    this.chiudiSePagata(comandaId);
    const r = { documento, fattura };
    this.chiavi.set(key, r as never);
    this.emit();
    return r;
  }

  private _ponti: PonteStampa[] = [];
  ponti() { return this._ponti; }
  async battito(nome: string, versione: string, statoRt?: StatoRt) {
    const ora = this.now().toISOString();
    const p = this._ponti.find((x) => x.nome === nome);
    const nuovo: PonteStampa = { nome, versione, vistoAt: ora, statoRt: statoRt ?? p?.statoRt, statoRtAt: statoRt ? ora : p?.statoRtAt };
    this._ponti = [...this._ponti.filter((x) => x.nome !== nome), nuovo];
    this.emit();
  }
  async decidiLavoro(jobId: string, stampa: boolean) {
    const j = this._lavori.get(jobId);
    if (!j || j.stato !== 'sospeso') return;
    if (stampa) { j.stato = 'in_coda'; j.errore = undefined; (j as { confermatoAt?: string }).confermatoAt = this.now().toISOString(); }
    else {
      j.stato = 'annullato'; j.errore = 'Scartato dalla cassa (era rimasto in coda)';
      const d = j.documentoId ? this._documenti.get(j.documentoId) : undefined;
      if (d && d.stato === 'in_emissione') { d.stato = 'errore'; d.errore = 'Non emesso: scartato perché era rimasto in coda a cassa spenta'; }
    }
    this.emit();
  }

  async prendiLavori(max = 10) {
    // Come il database: dopo 10 minuti mai partiti, i lavori aspettano una decisione.
    const limite = this.now().getTime() - MINUTI_SOSPENSIONE * 60_000;
    for (const j of this.lavori()) {
      const da = new Date(((j as { confermatoAt?: string }).confermatoAt ?? j.createdAt).replace(/(Z)\d+$/, '$1')).getTime();
      if (da < limite && (j.stato === 'in_coda' || (j.stato === 'errore' && NON_FISCALI.has(j.tipo)))) {
        j.stato = 'sospeso'; j.errore = 'Non è uscito per 10 minuti: scegli se stamparlo o scartarlo';
      }
    }
    // Le comande che non escono si riprovano da sole ogni 10 secondi (fino ai 10 minuti qui sopra).
    const adesso = this.now().getTime();
    const presi = this.lavori()
      .filter((x) => x.stato === 'in_coda' || (x.stato === 'errore' && NON_FISCALI.has(x.tipo) && adesso - ((x as { presoAt?: number }).presoAt ?? 0) >= 10_000))
      .slice(0, max);
    for (const j of presi) { j.stato = 'preso'; (j as { presoAt?: number }).presoAt = adesso; }
    return presi;
  }

  async rimandaLavoro(jobId: string, stampanteId?: string) {
    const j = this._lavori.get(jobId);
    if (!j) return;
    if (!NON_FISCALI.has(j.tipo)) throw new ErroreDominio('Solo le stampe non fiscali si possono rimandare così.');
    if (!['errore', 'sospeso', 'in_coda'].includes(j.stato)) return;
    if (stampanteId && !this.s.stampanti.some((x) => x.id === stampanteId && x.tipo === 'comande_escpos')) throw new ErroreDominio('Stampante non valida.');
    j.stato = 'in_coda'; j.errore = undefined; j.tentativi = 0; (j as { presoAt?: number }).presoAt = undefined;
    (j as { confermatoAt?: string }).confermatoAt = this.now().toISOString();
    if (stampanteId) j.stampanteId = stampanteId;
    this.emit();
  }

  async esitoLavoro(jobId: string, e: EsitoLavoro) {
    const j = this._lavori.get(jobId);
    if (!j) return;
    j.tentativi++;
    j.stato = e.ok ? 'stampato' : e.incerto ? 'da_verificare' : 'errore';
    j.errore = e.errore;
    if (e.ok && e.zNumero !== undefined) (j as { z?: number }).z = e.zNumero;
    if (j.documentoId) {
      const d = this._documenti.get(j.documentoId)!;
      d.stato = e.ok ? 'emesso' : e.incerto ? 'da_verificare' : 'errore';
      d.errore = e.errore;
      if (e.ok) {
        d.rtZNumero = e.zNumero; d.rtDocNumero = e.docNumero; d.rtData = e.data;
        if (d.tipo === 'annullo') {
          const o = d.origineId ? this._documenti.get(d.origineId) : undefined;
          if (o) {
            o.stato = 'annullato';
            this._sospesi = this._sospesi.map((x) => (x.documentoId === o.id && x.stato === 'aperto' ? { ...x, stato: 'annullato' } : x));
            this._caparre = this._caparre.map((x) => (x.documentoId === o.id ? { ...x, stato: 'aperta', documentoId: undefined } : x));
          }
        } else if (d.tipo === 'documento_commerciale') {
          this.registraDaDocumento(d);
          this.chiudiSePagata(d.comandaId);
        }
      } else if (!e.incerto) {
        this.chiavi.delete(d.idempotencyKey);
      }
    }
    this.emit();
  }

  async impostaEsaurito(articoloId: string, esaurito: boolean) {
    this.s = { ...this.s, articoli: this.s.articoli.map((a) => (a.id === articoloId ? { ...a, esaurito } : a)) };
    this.emit();
  }

  async spostaComanda(comandaId: string, tavoloId: string) {
    const c = this.comandaAperta(comandaId);
    if (!this.s.tavoli.some((t) => t.id === tavoloId)) throw new ErroreDominio('Tavolo inesistente');
    if (this.comandaDelTavolo(tavoloId)) throw new ErroreDominio('Il tavolo è già aperto: tornando in sala lo trovi occupato');
    c.tavoloId = tavoloId; c.version++; this.emit();
  }

  private senzaPagamenti(...ids: string[]) {
    if (ids.some((id) => this.documenti(id).some((d) => ['emesso', 'in_emissione', 'da_verificare'].includes(d.stato))))
      throw new ErroreDominio('Uno dei due conti è già stato pagato in parte');
  }

  async unisciComande(destinazioneId: string, origineId: string) {
    if (destinazioneId === origineId) throw new ErroreDominio('È lo stesso tavolo');
    const d = this.comandaAperta(destinazioneId), o = this.comandaAperta(origineId);
    this.senzaPagamenti(destinazioneId, origineId);
    for (const r of this.righe(origineId)) r.comandaId = destinazioneId;
    d.coperti += o.coperti; d.allergeniTavolo = [...d.allergeniTavolo, ...o.allergeniTavolo]; d.stato = 'aperta'; d.version++;
    d.prenotazioneId ??= o.prenotazioneId;
    o.stato = 'annullata'; o.coperti = 0; o.chiusaAt = this.now().toISOString();
    this.emit();
  }

  async spostaRighe(rigaIds: string[], destinazioneId: string) {
    const d = this.comandaAperta(destinazioneId);
    const righe = rigaIds.map((id) => this._righe.get(id)).filter((r): r is RigaComanda => !!r && r.stato !== 'stornata');
    this.senzaPagamenti(...new Set(righe.map((r) => r.comandaId)));
    for (const r of righe) { const o = this._comande.get(r.comandaId); if (o) o.version++; r.comandaId = destinazioneId; }
    d.version++; this.emit();
  }

  async resoDocumento(documentoId: string, scelte: { indice: number; quantita: number }[], rimborso: 'contanti' | 'carta', key: string) {
    this.idem(key, () => {
      const o = this._documenti.get(documentoId);
      if (!o) throw new ErroreDominio('Scontrino inesistente');
      const giaResi = [...this._documenti.values()].filter((x) => x.tipo === 'reso' && x.origineId === documentoId && x.stato !== 'errore').reduce((t, x) => t + x.totaleCents, 0);
      const prep = preparaReso(this.s, o, scelte, rimborso, giaResi);
      const doc: Documento = { ...o, id: uid(), tipo: 'reso', origineId: o.id, comandaId: '', stato: 'in_emissione', idempotencyKey: key, createdAt: this.now().toISOString(),
        righe: prep.righe, scontoCents: prep.scontoCents, totaleCents: prep.totaleCents, pagamenti: [{ tipo: rimborso, importoCents: prep.totaleCents }], rtZNumero: undefined, rtDocNumero: undefined };
      this._documenti.set(doc.id, doc);
      return this.nuovoLavoro({ tipo: 'reso', stampanteId: prep.stampanteId, idempotencyKey: key, documentoId: doc.id, xml: prep.xml });
    });
  }

  async cambiaCoperti(comandaId: string, coperti: number) {
    const c = this.comandaAperta(comandaId); c.coperti = Math.max(0, Math.min(99, Math.round(coperti))); c.version++; this.emit();
  }

  async ristampa(comandaId: string, key: string, centroId?: string, righeIds?: string[]) {
    this.idem(key, () => {
      const c = this._comande.get(comandaId);
      if (!c) throw new ErroreDominio('Comanda inesistente');
      preparaRistampa(this.s, c, this.righe(comandaId), this.now().toISOString(), centroId, righeIds)
        .forEach((l, i) => this.nuovoLavoro({ tipo: 'comanda', stampanteId: l.stampanteId, idempotencyKey: `${key}:${i + 1}`, comandaId, ticket: l.ticket }));
      return true;
    });
  }

  async annullaDocumento(documentoId: string, key: string) {
    this.idem(key, () => {
      const o = this._documenti.get(documentoId);
      if (!o) throw new ErroreDominio('Scontrino inesistente');
      if ([...this._documenti.values()].some((x) => x.origineId === documentoId && x.stato !== 'errore')) throw new ErroreDominio('Annullo già richiesto');
      const prep = preparaAnnullo(this.s, o);
      const doc: Documento = { ...o, id: uid(), tipo: 'annullo', origineId: o.id, comandaId: '', stato: 'in_emissione', idempotencyKey: key, createdAt: this.now().toISOString(), rtZNumero: undefined, rtDocNumero: undefined };
      this._documenti.set(doc.id, doc);
      return this.nuovoLavoro({ tipo: 'annullo', stampanteId: prep.stampanteId, idempotencyKey: key, documentoId: doc.id, xml: prep.xml });
    });
  }

  // ---------------------------------------------------------------- banco, menu fissi
  async apriBanco(canale: 'banco' | 'asporto', nome: string, operatore: Operatore): Promise<Comanda> {
    const c: Comanda = {
      id: uid(), numero: ++this.numero, tavoloId: null, coperti: 0, operatore: operatore.nome, stato: 'aperta',
      apertaAt: this.now().toISOString(), allergeniTavolo: [], version: 1, canale, etichetta: nome.trim() || undefined,
    };
    this._comande.set(c.id, c); this.emit(); return c;
  }
  async unisciTavoli(comandaId: string, tavoloIds: string[]) {
    const c = this.comandaAperta(comandaId);
    const nuovi = tavoloIds.filter((t) => t !== c.tavoloId && !c.tavoliUniti?.includes(t));
    for (const t of nuovi) if (this.comandaDelTavolo(t)) throw new ErroreDominio('Uno dei tavoli è già occupato');
    if (!c.tavoloId) throw new ErroreDominio('Solo un conto al tavolo può avere tavoli uniti');
    c.tavoliUniti = [...(c.tavoliUniti ?? []), ...nuovi]; c.version++; this.emit();
  }
  async separaTavolo(comandaId: string, tavoloId: string) {
    const c = this.comandaAperta(comandaId);
    c.tavoliUniti = (c.tavoliUniti ?? []).filter((t) => t !== tavoloId); c.version++; this.emit();
  }
  async aggiungiMenu(comandaId: string, articoloId: string, scelte: { articoloId: string; gruppo: number }[]) {
    const c = this.comandaAperta(comandaId);
    for (const r of righeMenu(this.s, comandaId, articoloId, scelte, uid, this.stamp())) this._righe.set(r.id, r);
    if (c.stato === 'preconto') c.stato = 'aperta';
    c.version++; this.emit();
  }

  // ---------------------------------------------------------------- cassa
  protected _sospesi: Sospeso[] = [];
  protected _caparre: Caparra[] = [];
  protected _movimenti: MovimentoCassa[] = [];
  async sospesi() { return [...this._sospesi].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async incassaSospeso(id: string, tipo: TipoPagamento) {
    if (!TIPI_INCASSO_SOSPESO.includes(tipo)) throw new ErroreDominio('Metodo non valido');
    this._sospesi = this._sospesi.map((x) => (x.id === id && x.stato === 'aperto' ? { ...x, stato: 'incassato', incassatoAt: this.now().toISOString(), incassatoTipo: tipo } : x));
    this.emit();
  }
  async caparre() { return [...this._caparre].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async salvaCaparra(c: Omit<Caparra, 'id' | 'stato' | 'createdAt'>) {
    if (!c.nome.trim()) throw new ErroreDominio('Manca il nome');
    if (!(c.importoCents > 0)) throw new ErroreDominio('Importo non valido');
    const v: Caparra = { ...c, id: uid(), stato: 'aperta', createdAt: this.now().toISOString() };
    this._caparre = [v, ...this._caparre]; this.emit(); return v;
  }
  async restituisciCaparra(id: string) {
    this._caparre = this._caparre.map((x) => (x.id === id && x.stato === 'aperta' ? { ...x, stato: 'restituita' } : x)); this.emit();
  }
  async modificaCaparra(id: string, c: Pick<Caparra, 'nome' | 'importoCents' | 'metodo' | 'nota'>) {
    const x = this._caparre.find((y) => y.id === id);
    if (!x || x.stato === 'usata') throw new ErroreDominio('Questa caparra è già stata usata in un conto: non si può cambiare');
    if (!c.nome.trim() || !(c.importoCents > 0)) throw new ErroreDominio('Servono nome e importo');
    this._caparre = this._caparre.map((y) => (y.id === id ? { ...y, ...c, nome: c.nome.trim() } : y)); this.emit();
  }
  async collegaCaparra(id: string, comandaId: string | null) {
    const x = this._caparre.find((y) => y.id === id);
    if (!x || x.stato !== 'aperta') throw new ErroreDominio('Questa caparra è già stata usata o restituita.');
    if (comandaId && !this.comandeAperte().some((c) => c.id === comandaId)) throw new ErroreDominio('Il conto non è più aperto');
    this._caparre = this._caparre.map((y) => (y.id === id ? { ...y, comandaId: comandaId ?? undefined } : y)); this.emit();
  }
  async collegaCaparraPrenotazione(id: string, prenotazioneId: string | null) {
    const x = this._caparre.find((y) => y.id === id);
    if (!x || x.stato !== 'aperta') throw new ErroreDominio('Questa caparra è già stata usata o restituita.');
    this._caparre = this._caparre.map((y) => (y.id === id ? { ...y, prenotazioneId: prenotazioneId ?? undefined } : y)); this.emit();
  }
  async eliminaCaparra(id: string) {
    const x = this._caparre.find((y) => y.id === id);
    if (!x || x.stato === 'usata') throw new ErroreDominio('Questa caparra è già stata usata in un conto: non si può eliminare');
    this._caparre = this._caparre.filter((y) => y.id !== id); this.emit();
  }
  async movimentiCassa() { return [...this._movimenti]; }
  async registraMovimento(tipo: TipoMovimentoCassa, importoCents: number, causale: string, key: string, op?: Operatore) {
    this.idem(key, () => {
      if (!(importoCents >= 0)) throw new ErroreDominio('Importo non valido');
      this._movimenti = [...this._movimenti, { id: uid(), tipo, importoCents, causale: causale.trim() || undefined, operatore: op?.nome ?? '', createdAt: this.now().toISOString() }];
      return true;
    });
  }
  async apriCassetto(key: string) {
    this.idem(key, () => {
      const rt = this.s.stampanti.find((x) => x.tipo === 'rt_epson_xml');
      if (!rt) throw new ErroreDominio('Nessun registratore telematico configurato');
      return this.nuovoLavoro({ tipo: 'non_fiscale', stampanteId: rt.id, idempotencyKey: key, xml: xmlApriCassetto({ host: rt.host }) });
    });
  }
  async salvaImpostazioni(i: Impostazioni) { this.s = { ...this.s, impostazioni: i }; this.emit(); }

  // ---------------------------------------------------------------- messaggi
  private _messaggi: MessaggioReparto[] = [];
  messaggi() { return this._messaggi; }
  async inviaMessaggio(m: NuovoMessaggio, key: string, op?: Operatore) {
    this.idem(key, () => {
      const c = m.comandaId ? this.comandaAperta(m.comandaId) : undefined;
      const quando = this.now().toISOString();
      const prep = preparaMessaggio(this.s, { ...m, comanda: c, righe: c ? this.righe(c.id) : [], operatore: op?.nome ?? c?.operatore ?? '', quando });
      prep.reparti.forEach((rep, i) => {
        this._messaggi = [{ id: uid(), centroId: rep.centroId, comandaId: c?.id ?? null, tipo: m.tipo, testo: m.testo ?? '', portata: m.portata, operatore: op?.nome ?? '', createdAt: this.now().toISOString() }, ...this._messaggi];
        if (rep.stampanteId) this.nuovoLavoro({ tipo: 'comanda', stampanteId: rep.stampanteId, idempotencyKey: `${key}:${i + 1}`, comandaId: c?.id, ticket: rep.ticket });
      });
      return true;
    });
  }
  async segnaMessaggioVisto(id: string) {
    this._messaggi = this._messaggi.map((x) => (x.id === id ? { ...x, vistoAt: this.now().toISOString() } : x)); this.emit();
  }

  // ---------------------------------------------------------------- clienti
  private _clienti = new Map<string, Cliente>();
  async cercaClienti(testo: string) {
    const q = testo.trim().toLowerCase();
    return [...this._clienti.values()]
      .filter((c) => !q || [nomeCliente(c), c.telefono, c.email, c.piva, c.codiceFiscale].some((v) => v?.toLowerCase().includes(q)))
      .sort((a, b) => nomeCliente(a).localeCompare(nomeCliente(b))).slice(0, 50);
  }
  async cliente(id: string) { return this._clienti.get(id) ?? null; }
  async salvaCliente(c: ClienteNuovo) {
    if (!c.nome.trim() && !c.ragioneSociale?.trim()) throw new ErroreDominio('Manca il nome');
    const v: Cliente = { ...c, id: c.id ?? uid(), createdAt: c.createdAt ?? this.now().toISOString() };
    this._clienti.set(v.id, v); this.emit(); return v;
  }
  async impostaCliente(comandaId: string, clienteId: string | null) {
    const c = this.comandaAperta(comandaId); c.clienteId = clienteId ?? undefined; c.version++; this.emit();
  }
  async storicoCliente(id: string): Promise<StoricoCliente> {
    const comande = [...this._comande.values()].filter((c) => c.clienteId === id && c.stato === 'chiusa');
    const ids = new Set(comande.map((c) => c.id));
    const spesa = [...this._documenti.values()].filter((d) => ids.has(d.comandaId) && d.stato === 'emesso').reduce((t, d) => t + d.totaleCents, 0);
    const piatti = new Map<string, number>();
    for (const r of this._righe.values()) if (ids.has(r.comandaId) && r.stato !== 'stornata') piatti.set(r.descrizione, (piatti.get(r.descrizione) ?? 0) + r.quantita);
    return {
      visite: comande.length, spesaCents: spesa, ultimaVisita: comande.map((c) => c.apertaAt).sort().pop(),
      piatti: [...piatti].map(([descrizione, quantita]) => ({ descrizione, quantita })).sort((a, b) => b.quantita - a.quantita).slice(0, 8),
      fatture: this._fatture.filter((f) => f.clienteId === id),
    };
  }

  // ---------------------------------------------------------------- fatture
  private _fatture: Fattura[] = [];
  async salvaDatiFiscali(d: DatiFiscali) { this.s = { ...this.s, locale: { ...this.s.locale, fiscali: d } }; this.emit(); }
  async emettiFattura(f: NuovaFattura, key: string) {
    return this.idem(key, () => {
      if (f.documentoId && this._fatture.some((x) => x.documentoId === f.documentoId && x.stato !== 'annullata')) throw new ErroreDominio('Questo scontrino ha già la sua fattura');
      const anno = Number(f.data.slice(0, 4));
      const numero = Math.max(0, ...this._fatture.filter((x) => x.anno === anno).map((x) => x.numero)) + 1;
      const v: Fattura = {
        id: uid(), anno, numero, data: f.data, clienteId: f.clienteId, documentoId: f.documentoId ?? null, comandaId: f.comandaId ?? null,
        imponibileCents: f.calcolo.imponibileCents, ivaCents: f.calcolo.ivaCents, totaleCents: f.calcolo.totaleCents,
        xml: f.xml.replace('__NUMERO__', String(numero)), stato: 'da_inviare', intestatario: f.intestatario, createdAt: this.now().toISOString(),
      };
      this._fatture = [v, ...this._fatture];
      return v;
    });
  }
  async fatture(giorni: number) {
    const da = this.now().getTime() - giorni * 24 * 3600_000;
    return this._fatture.filter((f) => new Date(f.createdAt).getTime() >= da);
  }
  async impostaStatoFattura(id: string, stato: StatoFattura) {
    this._fatture = this._fatture.map((f) => (f.id === id ? { ...f, stato } : f)); this.emit();
  }
  async stampaNonFiscale(ticket: import('./ticket').Ticket, key: string) {
    this.idem(key, () => {
      const st = this.s.stampanti.find((x) => x.perPreconto) ?? this.s.stampanti.find((x) => x.tipo === 'comande_escpos');
      if (!st) throw new ErroreDominio('Nessuna stampante per le stampe non fiscali');
      return this.nuovoLavoro({ tipo: 'non_fiscale', stampanteId: st.id, idempotencyKey: key, ticket });
    });
  }

  protected _chiusure: { totali: object; quando: string; jobId: string }[] = [];
  async chiusuraFiscale(totali: object, key: string) {
    this.idem(key, () => {
      const prep = preparaChiusura(this.s);
      const j = this.nuovoLavoro({ tipo: 'chiusura_fiscale', stampanteId: prep.stampanteId, idempotencyKey: key, xml: prep.xml });
      this._chiusure.push({ totali, quando: this.now().toISOString(), jobId: j.id });
      return j;
    });
  }
  async giornataGestione(): Promise<GiornataGestione> {
    const oggi = giornoServizioOggi(this.now());
    const z = [...this._lavori.values()].filter((j) => j.tipo === 'chiusura_fiscale' && j.stato === 'stampato').map((j) => j.createdAt).sort().at(-1);
    const aperti = [...this._documenti.values()].filter((d) => (d.tipo === 'documento_commerciale' || d.tipo === 'reso') && (d.stato === 'emesso' || d.stato === 'annullato') && (!z || d.createdAt > z))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return {
      // La data di gestione cambia alle 5 del mattino; resta indietro solo se ci sono scontrini di un giorno prima non chiusi.
      oggi, gestione: aperti[0] ? giornoServizioOggi(new Date(aperti[0].createdAt)) : oggi, ultimaZ: z,
      scontriniAperti: aperti.length, incassoAperto: aperti.reduce((t, d) => t + d.totaleCents, 0),
    };
  }
  async chiusure(giorni: number): Promise<ChiusuraFiscale[]> {
    const da = this.now().getTime() - giorni * 24 * 3600_000;
    return this._chiusure.filter((c) => new Date(c.quando).getTime() >= da).reverse().map((c) => {
      const j = this._lavori.get(c.jobId);
      return { giorno: c.quando.slice(0, 10), totali: c.totali as Record<string, unknown>, createdAt: c.quando, stato: j?.stato ?? 'sconosciuto', errore: j?.errore, zNumero: (j as { z?: number } | undefined)?.z };
    });
  }

  async annullaComanda(comandaId: string, motivo: string, key: string, _op?: Operatore, avvisa = true) {
    this.idem(key, () => {
      const c = this._comande.get(comandaId);
      if (!c) throw new ErroreDominio('Comanda inesistente');
      if (c.stato === 'annullata') return true;
      const prep = preparaAnnullaConto(this.s, c, this.righe(comandaId), this.documenti(comandaId), motivo, this.now().toISOString(), avvisa);
      for (const r of this.righe(comandaId)) if (r.stato !== 'stornata') { r.stato = 'stornata'; r.motivoStorno = motivo; }
      c.stato = 'annullata'; c.chiusaAt = this.now().toISOString(); c.version++;
      prep.lavori.forEach((l, i) => this.nuovoLavoro({ tipo: 'comanda', stampanteId: l.stampanteId, idempotencyKey: `${key}:${i + 1}`, comandaId, ticket: l.ticket }));
      return true;
    });
  }

  async chiudiProforma(comandaId: string, p: { motivo: string; nome?: string; stampa?: boolean }, key: string, op?: Operatore) {
    this.idem(key, () => {
      const c = this._comande.get(comandaId);
      if (!c) throw new ErroreDominio('Comanda inesistente');
      if (c.stato === 'chiusa' && c.proforma) return true;
      const prep = preparaProforma(this.s, c, this.righe(comandaId), this.documenti(comandaId), p.motivo, this.now().toISOString(), p.nome, p.stampa);
      c.stato = 'chiusa'; c.chiusaAt = this.now().toISOString(); c.version++;
      c.proforma = { ...prep.proforma, operatore: op?.nome };
      if (prep.lavoro) this.nuovoLavoro({ tipo: 'preconto', stampanteId: prep.lavoro.stampanteId, idempotencyKey: key, comandaId, ticket: prep.lavoro.ticket });
      return true;
    });
  }

  async datiPeriodo(periodo: number | import('./periodo').Periodo): Promise<DatiPeriodo> {
    if (typeof periodo === 'number') {
      const da = this.now().getTime() - periodo * 24 * 3600_000;
      const comande = [...this._comande.values()].filter((c) => new Date(c.apertaAt).getTime() >= da);
      const ids = new Set(comande.map((c) => c.id));
      return { comande, righe: [...this._righe.values()].filter((r) => ids.has(r.comandaId)), documenti: [...this._documenti.values()].filter((d) => new Date(d.createdAt).getTime() >= da) };
    }
    const { da, a } = istantiPeriodo(periodo);
    const dentro = (iso: string) => { const t = new Date(iso).getTime(); return t >= da.getTime() && t < a.getTime(); };
    const comande = [...this._comande.values()].filter((c) => dentro(c.apertaAt));
    const ids = new Set(comande.map((c) => c.id));
    return { comande, righe: [...this._righe.values()].filter((r) => ids.has(r.comandaId)), documenti: [...this._documenti.values()].filter((d) => dentro(d.createdAt)) };
  }

  /** Scontrino emesso: nascono i sospesi/addebiti in camera e le caparre usate risultano chiuse. */
  private registraDaDocumento(d: Documento) {
    const c = this._comande.get(d.comandaId);
    for (const p of d.pagamenti) {
      if (p.tipo === 'sospeso' || p.tipo === 'camera') {
        this._sospesi.push({ id: uid(), documentoId: d.id, comandaId: d.comandaId, clienteId: c?.clienteId ?? null, tipo: p.tipo, descrizione: p.descrizione, importoCents: p.importoCents, stato: 'aperto', createdAt: this.now().toISOString() });
      } else if (p.descrizione?.startsWith('caparra:')) {
        const id = p.descrizione.slice(8);
        this._caparre = this._caparre.map((x) => (x.id === id ? { ...x, stato: 'usata', documentoId: d.id } : x));
      }
    }
  }

  private chiudiSePagata(comandaId: string) {
    const c = this._comande.get(comandaId)!;
    const conto = calcolaConto(this.righe(comandaId), c.coperti, this.s.locale.copertoCents);
    const emessi = this.documenti(comandaId).filter((d) => d.stato === 'emesso');
    const pagato = emessi.reduce((s, d) => s + d.totaleCents + d.scontoCents, 0);
    const quoteTotali = emessi.find((d) => d.quota)?.quota?.di;
    const tutteLeQuote = quoteTotali !== undefined && emessi.filter((d) => d.quota).length >= quoteTotali;
    if (pagato >= conto.totaleCents || tutteLeQuote) {
      c.stato = 'chiusa'; c.chiusaAt = this.now().toISOString();
      const p = c.prenotazioneId ? this._prenotazioni.get(c.prenotazioneId) : undefined;
      if (p) this._prenotazioni.set(p.id, { ...p, stato: 'terminata' });
    }
  }
}

/** Riga uguale ancora da inviare (stesso piatto, portata, nessuna variante/nota/posto): si aumenta la quantità. */
export function rigaUguale(righe: RigaComanda[], r: NuovaRiga): RigaComanda | undefined {
  if (!r.articoloId || r.varianti?.length || r.note || r.posto) return undefined;
  return righe.find((x) => x.stato === 'da_inviare' && x.articoloId === r.articoloId && !x.parentId && x.varianti.every((v) => v.promo) && !x.note && !x.posto
    && (r.portata === undefined || x.portata === r.portata));
}

/** Costruisce una riga di comanda dall'articolo (prezzo, IVA, centro, allergeni copiati al momento dell'ordine). */
export function nuovaRiga(s: Setup, comandaId: string, r: NuovaRiga, id: string, createdAt: string): RigaComanda {
  if (!r.articoloId) {
    const l = r.libera;
    if (!l || !l.descrizione.trim()) throw new ErroreDominio('Scrivi cosa aggiungere');
    if (!Number.isFinite(l.prezzoCents) || l.prezzoCents < 0) throw new ErroreDominio('Prezzo non valido');
    if (!s.aliquote.some((a) => a.id === l.aliquotaIvaId)) throw new ErroreDominio('Scegli l\'IVA');
    return {
      id, comandaId, articoloId: null, descrizione: l.descrizione.trim().slice(0, 60),
      quantita: r.quantita ?? 1, prezzoUnitarioCents: Math.round(l.prezzoCents), varianti: [], note: r.note,
      portata: r.portata ?? 1, centroProduzioneId: l.centroId, aliquotaIvaId: l.aliquotaIvaId, allergeni: [], posto: r.posto,
      omaggio: false, stato: 'da_inviare', createdAt,
    };
  }
  const art = s.articoli.find((x) => x.id === r.articoloId);
  if (!art) throw new ErroreDominio('Articolo inesistente');
  if (art.esaurito) throw new ErroreDominio(`${art.nome} è esaurito`);
  const cat = s.categorie.find((x) => x.id === art.categoriaId)!;
  // Happy hour e promozioni a orario: lo sconto è una variante "promo" (visibile sul conto, non in cucina).
  const pr = promoInVigore(s, art, new Date(createdAt.slice(0, 24)));
  const varianti = [...(r.varianti ?? []), ...(pr ? [{ nome: pr.promo.nome, deltaCents: -pr.scontoCents, promo: true }] : [])];
  return {
    id, comandaId, articoloId: art.id, descrizione: art.nomeBreve ?? art.nome,
    quantita: r.quantita ?? 1, prezzoUnitarioCents: art.prezzoCents, varianti, note: r.note,
    portata: r.portata ?? cat.portataPredefinita, centroProduzioneId: art.centroProduzioneId ?? cat.centroProduzioneId,
    aliquotaIvaId: art.aliquotaIvaId, allergeni: [...art.allergeni], posto: r.posto, omaggio: false,
    stato: 'da_inviare', createdAt,
  };
}

/** Al tavolo ogni riga deve arrivare a un reparto: se il piatto o la voce libera non ne hanno uno
 * (es. prodotti della cassa veloce, o una voce libera senza reparto), va al bar per i prodotti da bar, altrimenti in cucina. */
export function conReparto(s: Setup, riga: RigaComanda): RigaComanda {
  if (riga.centroProduzioneId) return riga;
  const art = riga.articoloId ? s.articoli.find((a) => a.id === riga.articoloId) : undefined;
  const cat = art ? s.categorie.find((c) => c.id === art.categoriaId) : undefined;
  const daBar = cat ? /veloce|bar|drink|cocktail|bevand|vin|birr/i.test(cat.nome) : false;
  const centro = s.centri.find((c) => (daBar ? /bar/i : /cucina/i).test(c.nome)) ?? s.centri[0];
  return centro ? { ...riga, centroProduzioneId: centro.id } : riga;
}

/** Righe di un menu fisso: la riga del menu (prezzo, IVA) e i piatti scelti a prezzo zero, legati alla prima. */
export function righeMenu(s: Setup, comandaId: string, articoloId: string, scelte: { articoloId: string; gruppo: number }[], nuovoId: () => string, quando: string): RigaComanda[] {
  const m = controllaSceltaMenu(s, articoloId, scelte);
  const padre = nuovaRiga(s, comandaId, { articoloId, portata: m.gruppi[0]?.portata ?? 1 }, nuovoId(), quando);
  padre.centroProduzioneId = null; // la riga del menu non va in cucina: ci vanno i piatti scelti
  const figli = scelte.map((x, i) => {
    const r = nuovaRiga(s, comandaId, { articoloId: x.articoloId, portata: m.gruppi[x.gruppo].portata }, nuovoId(), quando.slice(0, 24) + String(i + 1).padStart(3, '0'));
    return { ...r, prezzoUnitarioCents: 0, varianti: [], parentId: padre.id };
  });
  return [padre, ...figli];
}
