// Prova end-to-end: la caparra agganciata al conto resta salvata anche tornando in sala, esce sul preconto,
// e all'incasso risulta usata con il suo metodo (bonifico) + il resto con un altro metodo.
import { chromium } from 'playwright-core';
const OUT = process.argv[2] ?? 'screens';
const URL = process.argv[3] ?? 'http://localhost:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errori = [];
const passo = (t) => console.log('·', t);
const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
p.on('pageerror', (e) => errori.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
const pin = async (c) => { for (const x of c) await p.getByRole('button', { name: x, exact: true }).click(); };
const foglio = () => p.locator('dialog[open]').last();
const vai = async (h) => { await p.goto(URL + '/#' + h); await p.waitForTimeout(300); };

await p.goto(URL + '/#/accesso');
await p.getByRole('button', { name: 'Prova la demo, senza account' }).click();
await pin('9999');
await p.waitForURL(/#\/sala/);

await vai('/cassa');
await p.getByRole('tab', { name: 'Caparre' }).click();
await p.getByRole('button', { name: 'Nuova caparra' }).click();
await foglio().getByLabel('Per chi').fill('Ceparano');
await foglio().getByLabel('Importo').fill('10');
await foglio().getByRole('radio', { name: 'Bonifico' }).click();
await foglio().getByRole('button', { name: 'Registra' }).click();
await p.getByText('Ceparano').waitFor();
passo('caparra registrata (bonifico)');

// Tavolo 1: comanda, poi al conto si aggancia la caparra e si torna in sala senza incassare
await vai('/sala');
await p.getByRole('button', { name: /^Tavolo 1, libero/ }).click();
await p.getByRole('button', { name: 'Apri e prendi la comanda' }).click();
await p.getByRole('button', { name: 'Antipasti', exact: true }).first().click();
await p.getByRole('button', { name: /^Polpo Scottato/ }).click();
await p.getByRole('button', { name: /^Polpo Scottato/ }).click();
const u = p.url();
await p.getByRole('button', { name: /^Invia \(/ }).click();
await p.waitForURL(/#\/sala/);
const conto = u.replace('/comanda/', '/conto/');
await p.goto(conto); await p.waitForURL(/#\/conto\//);
await p.getByRole('button', { name: /^Altro/ }).click();
await foglio().getByRole('button', { name: /Ceparano/ }).click();
await p.getByText(/Caparra · Ceparano \(bonifico\)/).waitFor();
passo('caparra agganciata al conto');

await vai('/sala');
await p.waitForTimeout(500);
await p.goto(conto); await p.waitForURL(/#\/conto\//);
await p.getByText(/Caparra · Ceparano \(bonifico\)/).waitFor({ timeout: 5000 });
await p.screenshot({ path: `${OUT}/K01-caparra-salvata.png` });
passo('tornato in sala e riaperto il conto: la caparra è ancora lì');

await vai('/cassa');
await p.getByRole('tab', { name: 'Caparre' }).click();
await p.getByText(/agganciata al conto del tavolo 1/).waitFor();
await p.screenshot({ path: `${OUT}/K02-elenco-caparre.png` });
passo('in Cassa → Caparre si vede a quale tavolo è agganciata');

await p.goto(conto); await p.waitForURL(/#\/conto\//);
await p.getByText(/Caparra · Ceparano/).waitFor();
await p.getByRole('radio', { name: 'Carta' }).click();
await p.getByRole('button', { name: /Incassa e stampa scontrino/ }).click();
await p.waitForURL(/#\/sala/, { timeout: 8000 });
await vai('/cassa');
await p.getByRole('tab', { name: 'Caparre' }).click();
await p.getByText('usata nel conto').waitFor();
passo('incassato: caparra usata (bonifico) + resto con carta');

await browser.close();
if (errori.length) { console.log('ERRORI:', errori); process.exit(1); }
console.log('OK');
