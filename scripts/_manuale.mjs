// Foto per il manuale (demo, trasporto simulato).
import { chromium } from 'playwright-core';
const OUT = '/tmp/man';
const URL = 'http://localhost:4173';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const log = [];
const scatta = async (p, nome, fn) => {
  try { if (fn) await fn(); await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}/${nome}.png` }); log.push('ok ' + nome); }
  catch (e) { log.push('KO ' + nome + ' ' + String(e).split('\n')[0]); }
};
const foglio = (p) => p.locator('dialog[open]');
const entra = async (p) => {
  await p.goto(URL + '/#/accesso');
  await p.getByRole('button', { name: 'Prova la demo, senza account' }).click();
  await p.waitForTimeout(300);
};

const p = await b.newPage({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1.5 });
await entra(p);
await scatta(p, '01-accesso');
for (const c of '9999') await p.getByRole('button', { name: c, exact: true }).click();
await p.waitForURL(/#\/sala/);
await scatta(p, '02-sala');

// apri tavolo 7
await scatta(p, '03-apri-tavolo', async () => {
  await p.getByRole('button', { name: /^Tavolo 7, libero/ }).click();
  await p.getByRole('button', { name: 'Più coperti' }).click();
  await p.getByRole('button', { name: 'Più coperti' }).click();
});
await p.getByRole('button', { name: 'Apri e prendi la comanda' }).click();
await p.waitForURL(/#\/comanda\//);
const urlComanda = p.url();
await p.getByRole('button', { name: 'Antipasti', exact: true }).first().click();
await p.getByRole('button', { name: /^Polpo Scottato/ }).click();
await p.getByRole('button', { name: /^Cozze Indiavolate/ }).click();
await p.getByRole('button', { name: /^Cozze Indiavolate/ }).click();
await p.getByRole('button', { name: 'Pasta', exact: true }).first().click();
await p.getByRole('button', { name: /^Lasagna/ }).click();
await scatta(p, '04-comanda');
await scatta(p, '05-varianti-esaurito', async () => {
  await p.getByRole('button', { name: /^Gnocchi alla Genovese/ }).click({ button: 'right' });
});
await p.keyboard.press('Escape');
await p.waitForTimeout(300);
await scatta(p, '06-allergie', async () => { await p.getByRole('button', { name: /^Allergie/ }).click(); });
await p.keyboard.press('Escape');
await p.getByRole('button', { name: /^Invia/ }).click();
await p.waitForTimeout(900);
await scatta(p, '07-comanda-inviata');
await scatta(p, '08-azioni-tavolo', async () => { await p.getByRole('button', { name: 'Sposta, unisci o dividi il tavolo' }).click(); });
await p.keyboard.press('Escape');

// conto
await p.goto(urlComanda.replace('/comanda/', '/conto/'));
await p.waitForTimeout(600);
await scatta(p, '09-conto');
await scatta(p, '10-carta-mancia', async () => {
  await p.getByRole('radio', { name: /Carta/ }).first().click();
  await p.getByRole('radio', { name: '10%' }).click();
});
await scatta(p, '11-separato', async () => {
  await p.getByRole('radio', { name: 'Separato' }).click();
  await p.getByRole('button', { name: 'Uno in più: Cozze Indiavolate' }).click();
});
await scatta(p, '12-togli-piatto', async () => {
  await p.getByRole('radio', { name: 'Conto unico' }).click();
  await p.getByRole('button', { name: /Cozze Indiavolate.*Tocca per togliere/ }).first().click();
});
await p.keyboard.press('Escape');
await p.getByRole('radio', { name: /Contanti/ }).first().click();
await p.getByRole('button', { name: /Incassa e stampa scontrino/ }).click();
await p.waitForURL(/#\/sala/, { timeout: 8000 }).catch(() => {});

// banco
await scatta(p, '13-banco', async () => { await p.getByRole('button', { name: /^Banco \/ Asporto/ }).click(); });
await p.keyboard.press('Escape');
await scatta(p, '14-unisci', async () => { await p.getByRole('button', { name: 'Unisci tavoli' }).click(); });
await p.keyboard.press('Escape');

// prenotazioni
await p.goto(URL + '/#/prenotazioni');
await p.waitForTimeout(700);
await scatta(p, '15-prenotazioni');
await scatta(p, '16-planning', async () => { await p.getByRole('radio', { name: 'Planning tavoli' }).click(); });
await scatta(p, '17-14giorni', async () => { await p.getByRole('radio', { name: 'Prossimi 14 giorni' }).click(); });

// cucina
await p.goto(URL + '/#/cucina');
await p.waitForTimeout(700);
await scatta(p, '18-cucina');

// cassa
await p.goto(URL + '/#/cassa');
await p.waitForTimeout(800);
await scatta(p, '19-cassa-riepilogo');
for (const [n, t] of [['20-cassetto', 'Cassetto'], ['21-sospesi', 'Sospesi'], ['22-invio-scontrini', 'Invio scontrini'], ['23-chiusure', 'Chiusure']]) {
  await scatta(p, n, async () => { await p.getByRole('tab', { name: t }).or(p.getByRole('button', { name: t, exact: true })).first().click(); });
}

// gestione
await p.goto(URL + '/#/gestione/articoli');
await p.waitForTimeout(700);
await scatta(p, '24-articoli');
await scatta(p, '25-articolo-sito', async () => {
  await p.locator('main ul li button').first().click();
  await p.getByText('Menu del sito').scrollIntoViewIfNeeded();
});
await p.keyboard.press('Escape');
for (const [n, r] of [['26-stampanti', 'stampanti'], ['27-pagamenti', 'pagamenti'], ['28-personale', 'personale'], ['29-sale', 'sale'], ['30-scorte', 'magazzino'], ['31-clienti', 'clienti'], ['32-menu-fissi', 'menu-fissi'], ['33-promozioni', 'promozioni']]) {
  await p.goto(URL + '/#/gestione/' + r);
  await p.waitForTimeout(600);
  await scatta(p, n);
}

// telefono
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await entra(m);
for (const c of '1111') await m.getByRole('button', { name: c, exact: true }).click();
await m.waitForURL(/#\/sala/);
await scatta(m, '40-tel-sala');
await scatta(m, '41-tel-altro', async () => { await m.getByRole('navigation', { name: 'Azioni rapide' }).getByRole('button', { name: 'Altro' }).click(); });
await m.keyboard.press('Escape');
await m.getByRole('button', { name: /^Tavolo 2, libero/ }).first().click().catch(() => {});
await m.getByRole('button', { name: 'Apri e prendi la comanda' }).click().catch(() => {});
await m.waitForURL(/#\/comanda\//).catch(() => {});
await m.getByText('Antipasti', { exact: true }).filter({ visible: true }).first().click().catch(() => {});
await m.getByRole('button', { name: /^Cozze Indiavolate/ }).click().catch(() => {});
await scatta(m, '42-tel-comanda');

console.log(log.join('\n'));
await b.close();
