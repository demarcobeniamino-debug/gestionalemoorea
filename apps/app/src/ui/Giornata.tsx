// Data di gestione: il giorno che lo Z deve ancora chiudere. Se è prima di oggi, ieri (o prima) manca la chiusura:
// lo diciamo su ogni schermata, così nessuno inizia il servizio senza saperlo.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarX } from '@phosphor-icons/react';
import { euro, etichettaGiorno, type GiornataGestione } from '@gr/core';
import { useApp, useDati } from '../dati/contesto';
import { puoGestire } from '../dati/ruoli';

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export const nomeGiorno = (g: string) => `${GIORNI[new Date(`${g}T12:00:00`).getDay()]} ${etichettaGiorno(g)}`;

export function useGiornata() {
  const { db, modalita } = useApp();
  const [g, setG] = useState<GiornataGestione | null>(null);
  // Si ricalcola quando cambia qualcosa sulla cassa fiscale (scontrini, Z) e comunque ogni 5 minuti (cambio data).
  const versione = useDati((d) => d.lavori().filter((j) => j.tipo !== 'non_fiscale' && j.tipo !== 'comanda').map((j) => j.stato[0]).join(''));
  const [tic, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((x) => x + 1), 5 * 60_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let vivo = true;
    db.giornataGestione().then((x) => { if (vivo) setG(x); }).catch(() => {});
    return () => { vivo = false; };
  }, [db, versione, tic, modalita]);
  return g;
}

export function AvvisoGiornata() {
  const { operatore } = useApp();
  const g = useGiornata();
  // Solo per chi fa la chiusura (responsabili e cassa): ai camerieri sui palmari non serve.
  const capo = puoGestire(operatore?.ruolo);
  if (!capo && operatore?.ruolo !== 'cassiere') return null;
  if (!g || g.gestione >= g.oggi || !g.scontriniAperti) return null;
  return (
    <div role="alert" className="flex flex-none flex-wrap items-center gap-3 bg-warning px-4 py-2.5 text-sm font-semibold text-on-warning">
      <CalendarX size={20} weight="bold" aria-hidden className="flex-none" />
      <span className="min-w-0 flex-1">
        Manca la chiusura di {nomeGiorno(g.gestione)}: {g.scontriniAperti} {g.scontriniAperti === 1 ? 'scontrino' : 'scontrini'} · {euro(g.incassoAperto)} non ancora chiusi.
        <span className="font-normal"> {capo ? 'Fai la chiusura prima di iniziare il servizio.' : 'Va fatta la chiusura prima del servizio: avvisa il responsabile.'}</span>
      </span>
      {capo && <Link to="/cassa?chiusura=1" className="premibile flex-none rounded-md bg-on-warning px-3 py-1.5 text-warning">Chiudi {etichettaGiorno(g.gestione)}</Link>}
    </div>
  );
}
