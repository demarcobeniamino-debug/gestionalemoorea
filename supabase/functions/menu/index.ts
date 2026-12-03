// Menu pubblico per mooreafoodclub.it/menu, letto dalla cassa. Sola lettura, nessun dato riservato.
// GET https://<progetto>.supabase.co/functions/v1/menu
// Mostra gli articoli attivi con "Sul sito" acceso (e i piatti del giorno solo nel loro giorno).
// Un piatto esaurito in cassa resta nel menu con disponibile=false ("non disponibile oggi").
import postgres from 'npm:postgres@3';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

// Scheda del sito per gruppo (le chiavi sono quelle che il sito già traduce).
const SCHEDA: Record<string, string> = {
  antipasti: 'antipasti', pasta: 'pasta', secondi: 'secondi', contorni: 'contorni', dolci: 'dolci',
  special: 'cocktails', classic: 'cocktails', mocktail: 'cocktails',
  gin: 'spirits', rum: 'spirits', tequila: 'spirits', vodka: 'spirits', whiskey: 'spirits', cognac: 'spirits',
  water: 'bevande', softDrink: 'bevande', caffetteria: 'bevande', tisane: 'bevande', draftBeer: 'bevande',
  bottledBeer: 'bevande', craftBeer: 'bevande', wineGlass: 'bevande', amari: 'bevande',
};
// Articoli nuovi senza gruppo: si deduce dalla categoria della cassa.
const DA_CATEGORIA: Record<string, [string, string | null]> = {
  Antipasti: ['antipasti', 'antipasti'], Tapas: ['antipasti', 'antipasti'], Pasta: ['pasta', 'pasta'], Primi: ['pasta', 'pasta'],
  Secondi: ['secondi', 'secondi'], Contorni: ['contorni', 'contorni'], Dolci: ['dolci', 'dolci'], Dessert: ['dolci', 'dolci'],
  Cocktail: ['cocktails', 'classic'], Analcolici: ['cocktails', 'mocktail'], Distillati: ['spirits', null],
  'Acqua e bibite': ['bevande', 'softDrink'], 'Caffè e tisane': ['bevande', 'caffetteria'], Birre: ['bevande', 'draftBeer'],
  'Calici e amari': ['bevande', 'amari'], Bollicine: ['cartaVini', 'wineBollicineIt'], 'Vini bianchi': ['cartaVini', null],
  'Vini rosati': ['cartaVini', null], 'Vini rossi': ['cartaVini', null], 'Grandi formati': ['cartaVini', 'grandiFormati'],
};
const ALLERGENI = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta_a_guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
const euro = (c: number) => `${(c / 100).toFixed(2).replace('.', ',').replace(',00', '')}€`;

let sql: ReturnType<typeof postgres> | null = null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'GET') return new Response('Usa GET', { status: 405, headers: CORS });
  sql ??= postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
  try {
    const [locale] = await sql`select id, nome, coperto_cents, fuso_orario from public.locali order by created_at limit 1`;
    const [listino] = await sql`select id from public.listini where locale_id = ${locale.id} order by predefinito desc, (nome = 'Sala') desc limit 1`;
    const righe = await sql`
      select a.id, a.nome, a.nome_i18n, a.descrizione, a.nota, a.allergeni, a.etichette, a.profilo, a.immagine_url,
             a.gruppo_sito, a.ordine, a.esaurito, a.del_giorno, c.nome as categoria, c.ordine as ordine_categoria,
             coalesce(c.sezione_sito, 'beverage') as sezione, pl.prezzo_cents,
             greatest(a.updated_at, c.updated_at) as aggiornato
        from public.articoli a
        join public.categorie c on c.id = a.categoria_id
        left join public.prezzi_listino pl on pl.articolo_id = a.id and pl.listino_id = ${listino.id}
       where a.locale_id = ${locale.id} and a.attivo and a.sul_sito
         and (a.del_giorno is null or a.del_giorno = (now() at time zone ${locale.fuso_orario ?? 'Europe/Rome'})::date)
       order by a.ordine, c.ordine, a.nome`;

    let ultimo = 0;
    const voci = righe.map((r) => {
      const [schedaCat, gruppoCat] = DA_CATEGORIA[r.categoria] ?? ['bevande', null];
      const gruppo = r.gruppo_sito ?? gruppoCat ?? r.categoria;
      ultimo = Math.max(ultimo, new Date(r.aggiornato).getTime());
      return {
        id: r.id,
        nome: r.nome,
        nome_i18n: r.nome_i18n ?? {},
        descrizione: r.descrizione ?? {},
        nota: r.nota ?? {},
        prezzo_cents: r.prezzo_cents ?? null,
        prezzo: r.prezzo_cents != null ? euro(r.prezzo_cents) : null,
        allergeni: (r.allergeni ?? []).map((a: string) => ALLERGENI.indexOf(a) + 1).filter((n: number) => n > 0),
        etichette: r.etichette ?? [],
        profilo: r.profilo ?? [],
        foto: r.immagine_url ?? null,
        sezione: r.sezione,
        scheda: SCHEDA[gruppo] ?? (gruppo?.startsWith('wine') || gruppo === 'grandiFormati' ? 'cartaVini' : schedaCat),
        gruppo,
        ordine: r.ordine,
        disponibile: !r.esaurito,
        del_giorno: !!r.del_giorno,
      };
    });
    // Gruppi nell'ordine in cui compaiono, con il prezzo unico se tutte le voci costano uguale (es. Special 12€).
    const gruppi: { scheda: string; chiave: string; prezzo_unico: string | null }[] = [];
    for (const v of voci) {
      if (!gruppi.some((g) => g.scheda === v.scheda && g.chiave === v.gruppo)) {
        const stessi = voci.filter((x) => x.scheda === v.scheda && x.gruppo === v.gruppo);
        const p = new Set(stessi.map((x) => x.prezzo_cents));
        gruppi.push({ scheda: v.scheda, chiave: v.gruppo, prezzo_unico: p.size === 1 && v.prezzo_cents != null ? v.prezzo : null });
      }
    }
    const corpo = {
      locale: locale.nome,
      coperto: locale.coperto_cents ? euro(locale.coperto_cents) : null,
      lingue: ['it', 'en', 'fr', 'es', 'ru', 'pt', 'da'],
      aggiornato_at: new Date(ultimo || Date.now()).toISOString(),
      gruppi,
      voci,
    };
    return new Response(JSON.stringify(corpo), {
      headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ errore: (e as Error).message }), { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
