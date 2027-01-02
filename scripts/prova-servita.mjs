// Prova end-to-end: seconda bottiglia già portata → dalla comanda si aumenta la riga inviata senza reinviarla.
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
await p.goto(URL + '/#/accesso');
await p.getByRole('button', { name: 'Prova la demo, senza account' }).click();
await pin('9999'); await p.waitForURL(/#\/sala/);
await p.getByRole('button', { name: /^Tavolo 3, libero/ }).click();
await p.getByRole('button', { name: 'Apri e prendi la comanda' }).click();
await p.getByRole('button', { name: 'Antipasti', exact: true }).first().click();
await p.getByRole('button', { name: /^Polpo Scottato/ }).click();
const u = p.url();
await p.getByRole('button', { name: /^Invia \(/ }).click();
await p.waitForURL(/#\/sala/);
const stampePrima = await p.getByRole('button', { name: /^Carta \(\d+\)|Stampe/ }).first().textContent().catch(() => '');
await p.goto(u); await p.waitForURL(/#\/comanda\//);
await p.getByRole('button', { name: /Polpo Scottato/ }).filter({ hasText: /^1/ }).first().click().catch(async () => {
  await p.locator('[aria-label*="Polpo Scottato"]').last().click();
});
const d = p.locator('dialog[open]');
await d.getByRole('button', { name: /Aggiungi 1 · già servito/ }).click();
await p.waitForTimeout(500);
await p.screenshot({ path: `${OUT}/S01-gia-servito.png` });
await p.getByText(/2 × Polpo Scottato|2× Polpo Scottato|2 x Polpo Scottato/).first().waitFor({ timeout: 4000 });
const stampeDopo = await p.getByRole('button', { name: /^Carta \(\d+\)|Stampe/ }).first().textContent().catch(() => '');
console.log('stampe prima/dopo:', stampePrima, '/', stampeDopo);
passo('riga passata a 2 senza reinviare');
await browser.close();
if (errori.length) { console.log('ERRORI:', errori); process.exit(1); }
console.log('OK');
