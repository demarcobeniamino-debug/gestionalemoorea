// Prova end-to-end: togliere un piatto dal conto, mancia con carta, report per POS e mance.
import { chromium } from 'playwright-core';
const OUT = process.argv[2] ?? 'screens';
const URL = process.argv[3] ?? 'http://localhost:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errori = [];
const passo = (t) => console.log('·', t);
const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
p.on('pageerror', (e) => errori.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
const pin = async (c) => { for (const x of c) await p.getByRole('button', { name: x, exact: true }).click(); };
const foglio = () => p.locator('dialog[open]');

await p.goto(URL + '/#/accesso');
await p.getByRole('button', { name: 'Prova la demo, senza account' }).click();
await pin('9999');
await p.waitForURL(/#\/sala/);
await p.getByRole('button', { name: /^Banco \/ Asporto/ }).click();
await foglio().getByRole('button', { name: 'Banco', exact: true }).click();
await p.waitForURL(/#\/comanda\//);
await p.getByText('Antipasti', { exact: true }).filter({ visible: true }).first().click();
for (let i = 0; i < 3; i++) await p.getByRole('button', { name: /^Cozze Indiavolate/ }).click();
await p.getByRole('button', { name: /^Incassa/ }).filter({ visible: true }).first().click();
await p.waitForURL(/#\/conto\//);

// togliere dal conto
await p.getByRole('button', { name: /Cozze Indiavolate.*Tocca per togliere/ }).first().click();
await foglio().getByText('Togliere dal conto?').waitFor();
await p.screenshot({ path: `${OUT}/MA01-togli.png` });
await foglio().getByText('Quanti?').waitFor();
await foglio().getByRole('button', { name: 'Errore del cameriere' }).click();
await p.getByRole('button', { name: 'Storna' }).click();
await p.getByRole('button', { name: /^2 Cozze Indiavolate/ }).waitFor();
passo('conto: 1 cozza tolta su 3, ne restano 2');

// mancia 10%
await p.getByRole('radio', { name: /Carta/ }).first().click();
await p.getByRole('radio', { name: '10%' }).click();
await p.screenshot({ path: `${OUT}/MA02-prima.png` });
await p.getByText(/Sul POS/).waitFor();
await p.screenshot({ path: `${OUT}/MA02-mancia.png` });
await p.getByRole('button', { name: /Incassa e stampa scontrino/ }).click();
await p.waitForURL(/#\/sala/, { timeout: 8000 });
passo('carta con mancia 10%: incassato');

await p.goto(URL + '/#/cassa');
await p.getByText(/Mance con carta · /).waitFor({ timeout: 8000 });
await p.getByText('Carte per POS').scrollIntoViewIfNeeded();
await p.screenshot({ path: `${OUT}/MA03-report.png`, fullPage: true });
passo('report: carte per POS e mance');
console.log(errori.length ? errori : 'Nessun errore in console');
await browser.close();
