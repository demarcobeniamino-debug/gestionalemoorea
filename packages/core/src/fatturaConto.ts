// Fattura direttamente al conto: niente scontrino, la vendita è documentata solo dalla fattura elettronica.
// Si usa quando il cliente chiede la fattura al momento di pagare (così non esistono due documenti per la stessa vendita).
import type { Cliente, Comanda, DatiFiscali, Pagamento, RigaComanda } from './types';
import type { Setup } from './seed';
import { ErroreDominio, preparaIncasso, type Incasso, type IncassoPreparato } from './operazioni';
import { calcolaFattura, controllaCedente, controllaIntestatario, progressivoInvio, xmlFattura, type CalcoloFattura } from './fattura';
import { isoGiornoRoma } from './ora';
import { nomeCliente } from './types';

export interface FatturaContoPreparata {
  prep: IncassoPreparato; calcolo: CalcoloFattura; xml: string; data: string; progressivo: string; intestatario: string;
}

/** Modalità di pagamento FatturaPA: contanti MP01, bonifico MP05, il resto (carta, misti) MP08. */
export const modalitaPagamento = (pag: Pagamento[]): 'MP01' | 'MP05' | 'MP08' =>
  pag.length && pag.every((p) => p.tipo === 'contanti') ? 'MP01' : pag.length && pag.every((p) => p.tipo === 'bonifico') ? 'MP05' : 'MP08';

export function preparaFatturaConto(s: Setup, c: Comanda, righe: RigaComanda[], inc: Incasso, cliente: Cliente, quando = new Date()): FatturaContoPreparata {
  const ced = s.locale.fiscali;
  const mancaCed = controllaCedente(ced);
  if (mancaCed.length) throw new ErroreDominio(`Prima completa i dati fiscali del locale: ${mancaCed.join(', ')}`);
  const mancaCl = controllaIntestatario(cliente);
  if (mancaCl.length) throw new ErroreDominio(`Dati del cliente incompleti: ${mancaCl.join(', ')}`);
  if (inc.pagamenti.some((p) => p.tipo === 'sospeso' || p.tipo === 'camera'))
    throw new ErroreDominio('Con la fattura al conto non si può lasciare in sospeso o addebitare in camera');
  const prep = preparaIncasso(s, c, righe, inc);
  const calcolo = calcolaFattura(prep.righe, prep.scontoCents, s.aliquote);
  if (calcolo.totaleCents !== prep.totaleCents) throw new ErroreDominio('Il totale della fattura non torna col conto: controlla le aliquote dei reparti');
  const data = isoGiornoRoma(quando);
  const progressivo = progressivoInvio();
  const xml = xmlFattura({ cedente: ced as DatiFiscali, cliente, data, calcolo, progressivo, pagamento: modalitaPagamento(inc.pagamenti) });
  return { prep, calcolo, xml, data, progressivo, intestatario: nomeCliente(cliente) };
}
