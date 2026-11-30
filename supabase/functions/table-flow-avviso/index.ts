// Avviso istantaneo da Moorea Table Flow: "è cambiata una prenotazione".
// Table Flow chiama questo indirizzo (POST, Authorization: Bearer GESTIONALE_SYNC_SECRET) ogni volta che
// crea, sposta, siede o libera una prenotazione. Qui non si importa niente: si avvisano le casse accese
// (canale in tempo reale), che fanno subito la loro sincronizzazione normale con le regole del locale.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ errore: 'Usa POST' }, 405);
  const segreto = Deno.env.get('GESTIONALE_SYNC_SECRET');
  if (!segreto) return json({ errore: 'NON_CONFIGURATO' }, 503);
  if (req.headers.get('Authorization') !== `Bearer ${segreto}`) return json({ errore: 'NON_AUTORIZZATO' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: locali, error } = await sb.from('locali').select('id');
  if (error) return json({ errore: error.message }, 500);

  for (const l of locali ?? []) {
    const canale = sb.channel(`table-flow-${l.id}`);
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, 3000);
      canale.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); ok(); } });
    });
    await canale.send({ type: 'broadcast', event: 'cambiata', payload: {} });
    await sb.removeChannel(canale);
  }
  return json({ ok: true });
});
