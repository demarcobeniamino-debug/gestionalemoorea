// Ricerca dei dati di un'azienda dalla partita IVA (servizio VIES della Commissione europea, gratuito):
// ragione sociale e indirizzo della sede, da far confermare al cliente prima di fare la fattura.
// POST { piva: "01234567890" } → { valida, ragioneSociale?, via?, civico?, cap?, comune?, provincia? }
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } });

/** Controllo della cifra finale della partita IVA italiana. */
function pivaValida(p: string) {
  if (!/^\d{11}$/.test(p)) return false;
  let s = 0;
  for (let i = 0; i < 11; i++) {
    let n = Number(p[i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    s += n;
  }
  return s % 10 === 0;
}

const titolo = (s: string) => s.toLowerCase().replace(/(^|[\s'’.\-/(])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase());

/** "VIA ROMA 12\n84010 MAIORI SA" → via, civico, cap, comune, provincia. */
export function leggiIndirizzo(testo: string) {
  const righe = testo.split(/\n|,/).map((x) => x.trim()).filter((x) => x && x !== '---');
  let cap: string | undefined, comune: string | undefined, provincia: string | undefined, via: string | undefined, civico: string | undefined;
  const i = righe.findIndex((r) => /^\d{5}\s+/.test(r));
  if (i >= 0) {
    const m = /^(\d{5})\s+(.+?)(?:\s+\(?([A-Z]{2})\)?)?$/.exec(righe[i])!;
    cap = m[1]; comune = titolo(m[2]); provincia = m[3];
  }
  const strada = righe.filter((_, j) => j !== i)[0];
  if (strada) {
    const m = /^(.*?)[\s,]+(\d+[A-Z]?(?:\/\w+)?|SNC|S\.N\.C\.)$/i.exec(strada);
    via = titolo(m ? m[1] : strada); civico = m ? m[2].toUpperCase() : undefined;
  }
  return { via, civico, cap, comune, provincia };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let piva = '';
  try { piva = String((await req.json()).piva ?? '').replace(/\D/g, ''); } catch { /* corpo vuoto */ }
  if (!pivaValida(piva)) return json({ valida: false, errore: 'Partita IVA non valida (controlla le 11 cifre)' });
  try {
    const r = await fetch(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/IT/vat/${piva}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return json({ valida: true, errore: 'Il servizio VIES non risponde ora: inserisci i dati a mano' });
    const d = await r.json() as { isValid?: boolean; name?: string; address?: string; userError?: string };
    if (d.userError && d.userError !== 'VALID' && d.isValid !== true && d.isValid !== false)
      return json({ valida: true, errore: 'Il servizio VIES non risponde ora: inserisci i dati a mano' });
    if (!d.isValid) return json({ valida: false, errore: 'Partita IVA non attiva o non trovata' });
    const nome = (d.name ?? '').trim();
    return json({ valida: true, ragioneSociale: nome && nome !== '---' ? nome : undefined, ...leggiIndirizzo(d.address ?? '') });
  } catch {
    return json({ valida: true, errore: 'Il servizio VIES non risponde ora: inserisci i dati a mano' });
  }
});
