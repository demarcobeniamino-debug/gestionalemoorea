// Prova end-to-end: dal conto si aggiunge un caffè senza tornare in comanda, poi si incassa con la FATTURA
// al posto dello scontrino; il cliente si crea dalla partita IVA (ricerca dati).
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

await vai('/gestione/fatture');
await p.getByLabel('Ragione sociale').fill('Moorea S.r.l.');
await p.getByLabel('Partita IVA').fill('01234567890');
await p.getByLabel('Via', { exact: true }).fill('Lungomare Amendola');
await p.getByLabel('Civico').fill('1');
await p.getByLabel('CAP').fill('84010');
await p.getByLabel('Comune').fill('Maiori');
await p.getByLabel('Provincia').fill('SA');
await p.getByRole('button', { name: 'Salva dati fiscali' }).click();
await p.getByText('Dati fiscali salvati').waitFor();
passo('dati fiscali del locale');

await vai('/sala');
await p.getByRole('button', { name: /^Tavolo 2, libero/ }).click();
await p.getByRole('button', { name: 'Apri e prendi la comanda' }).click();
await p.getByRole('button', { name: 'Antipasti', exact: true }).first().click();
await p.getByRole('button', { name: /^Polpo Scottato/ }).click();
const u = p.url();
await p.getByRole('button', { name: /^Invia \(/ }).click();
await p.waitForURL(/#\/sala/);
await p.goto(u.replace('/comanda/', '/conto/')); await p.waitForURL(/#\/conto\//);

// Aggiungi dal conto
await p.getByRole('button', { name: 'Aggiungi', exact: true }).click();
await foglio().getByLabel('Cerca prodotto').fill('caff');
await foglio().getByRole('button', { name: /Caffè Espresso/ }).first().click();
await foglio().getByRole('button', { name: /Uno in più di/ }).click();
await p.screenshot({ path: `${OUT}/F01-aggiungi-dal-conto.png` });
await foglio().getByRole('button', { name: 'Aggiungi e invia' }).click();
await p.getByText(/2 × Caffè Espresso|2 x Caffè Espresso/).waitFor({ timeout: 5000 });
passo('aggiunti 2 caffè dal conto');

// Fattura al conto con cliente nuovo da partita IVA
await p.getByRole('radio', { name: 'Fattura' }).click();
await p.getByRole('button', { name: /Scegli il cliente/ }).click();
const scelta = p.locator('dialog[open]', { has: p.getByPlaceholder('Cerca per nome, P.IVA, codice fiscale') });
await scelta.getByPlaceholder('Cerca per nome, P.IVA, codice fiscale').fill('09876543210');
await p.waitForTimeout(600);
await scelta.getByRole('button', { name: 'Nuovo', exact: true }).click();
await p.getByText(/Trovata: AZIENDA DEMO SRL/).waitFor({ timeout: 5000 });
await p.screenshot({ path: `${OUT}/F02-cliente-da-piva.png` });
const ed = p.locator('dialog[open]', { has: p.getByLabel('Codice destinatario (SDI)') });
await ed.getByLabel('Codice destinatario (SDI)').fill('M5UXCR1');
await ed.getByRole('button', { name: 'Salva', exact: true }).click();
await p.getByText(/AZIENDA DEMO SRL · P.IVA 09876543210/).waitFor({ timeout: 5000 });
await p.getByRole('radio', { name: 'Carta' }).click();
await p.screenshot({ path: `${OUT}/F03-conto-con-fattura.png` });
await p.getByRole('button', { name: /Incassa e crea fattura/ }).click();
await p.getByText(/Fattura n\. 1\//).waitFor({ timeout: 8000 });
await p.screenshot({ path: `${OUT}/F04-fattura-creata.png` });
passo('incassato con fattura n. 1, senza scontrino');
await foglio().getByRole('button', { name: 'Fatto' }).click();
await p.waitForURL(/#\/sala/, { timeout: 8000 });
await vai('/cassa');
await p.getByText('Fattura al conto').first().waitFor();
passo('in Cassa la vendita risulta come “Fattura al conto”');

await browser.close();
if (errori.length) { console.log('ERRORI:', errori); process.exit(1); }
console.log('OK');
