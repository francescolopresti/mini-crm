// Percorso reale nel browser contro gli emulatori Firebase: registrazione, verifica email, sincronizzazione
// tra due dispositivi, preventivo, invito di un collega, ruoli, rimozione, eliminazione dell'account.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => { const f = q.url.split('?')[0].replace(/\/$/, '/index.html'); try { const b = await readFile(path.join('dist-test', path.normalize(f))); r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); } }).listen(5055);
const URL0 = 'http://127.0.0.1:5055/', PASS = 'Cavallo7-graffetta-blu', problems = [];
const browser = await chromium.launch({ channel: 'chrome' });
async function device(name, size = { width: 1300, height: 850 }) {
  const c = await browser.newContext({ viewport: size, locale: 'it-IT' });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  await p.route('https://api.pwnedpasswords.com/**', r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '' }));
  p.on('pageerror', e => problems.push(`${name}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && /Content Security|Refused to/i.test(m.text()) && !m.text().includes('cleardot.gif')) problems.push(`${name}: ${m.text()}`); });
  return p;
}
const step = async (t, f) => { try { await f(); console.log('✔', t); } catch (e) { console.log('✖', t, '\n', e.message); for (const [n, p] of Object.entries(D)) console.log('---', n, p.url(), '\n', (await p.locator('body').innerText().catch(() => '')).slice(0, 700)); console.log(problems); await browser.close(); process.exit(1); } };
const signup = async (p, name, email) => { await p.getByLabel('Nome e cognome').fill(name); await p.getByLabel('Email').fill(email); await p.getByLabel('Password *', { exact: true }).fill(PASS); await p.getByLabel('Ripeti la password').fill(PASS); await p.getByRole('button', { name: 'Crea account' }).click(); await p.getByText('Conferma la tua email').waitFor(); };
const confirmMail = async email => { const { oobCodes } = await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/mini-crm-509a0/oobCodes')).json(); await fetch(oobCodes.findLast(o => o.email === email && o.requestType === 'VERIFY_EMAIL').oobLink); };
const login = async (p, email, trusted) => { await p.goto(URL0); await p.getByLabel('Email').fill(email); await p.getByLabel('Password *', { exact: true }).fill(PASS); if (trusted) await p.getByLabel(/Resta connesso/).check(); await p.getByRole('button', { name: 'Accedi' }).click(); };
const go = (p, h) => p.evaluate(x => { location.hash = x; }, h);
const D = {};
let code;

await step('password deboli rifiutate, registrazione e verifica email', async () => {
  D.pc = await device('pc'); await D.pc.goto(URL0); await D.pc.getByRole('button', { name: 'Registrati' }).click();
  await D.pc.getByLabel('Nome e cognome').fill('Fra Prova'); await D.pc.getByLabel('Email').fill('fra@prova.it'); await D.pc.getByLabel('Password *', { exact: true }).fill('corta'); await D.pc.getByLabel('Ripeti la password').fill('corta'); await D.pc.getByRole('button', { name: 'Crea account' }).click();
  await D.pc.getByText('Usa almeno 12 caratteri').waitFor();
  await signup(D.pc, 'Fra Prova', 'fra@prova.it');
  await D.pc.getByRole('button', { name: 'Ho confermato' }).click(); await D.pc.getByText('non ancora confermata').waitFor();
  await confirmMail('fra@prova.it'); await D.pc.getByRole('button', { name: 'Ho confermato' }).click();
});
await step('creazione azienda', async () => { await D.pc.getByLabel('Nome dell’azienda').fill('Officina Prova'); await D.pc.getByRole('button', { name: 'Crea azienda' }).click(); await D.pc.getByText('Si parte dai contatti').waitFor(); });
await step('stesso account sul telefono: i dati si sincronizzano nei due sensi', async () => {
  D.tel = await device('tel', { width: 390, height: 800 }); await login(D.tel, 'fra@prova.it', true); await D.tel.getByText('Si parte dai contatti').waitFor();
  await go(D.tel, '#/contatti');
  await go(D.pc, '#/contatti'); await D.pc.locator('.page-head .btn.primary').click(); await D.pc.getByLabel('Nome *').fill('Giulia dal PC'); await D.pc.getByRole('button', { name: 'Salva' }).click();
  await D.tel.getByText('Giulia dal PC').waitFor();
  await D.tel.locator('.page-head .btn.primary').click(); await D.tel.getByLabel('Nome *').fill('Marco dal telefono'); await D.tel.getByRole('button', { name: 'Salva' }).click();
  await go(D.pc, '#/contatti'); await D.pc.getByText('Marco dal telefono').waitFor();
});
await step('preventivi numerati, trattativa, vendita', async () => {
  for (const n of ['001', '002']) {
    await go(D.pc, '#/preventivi'); await D.pc.locator('.page-head .btn.primary').click(); await D.pc.getByLabel('Contatto *').fill('Giulia'); await D.pc.keyboard.press('Enter');
    await D.pc.locator('.line .desc input').fill('Consulenza'); await D.pc.locator('.line .price input').fill('1.000'); await D.pc.getByRole('button', { name: 'Salva' }).click();
    await D.pc.locator('h1', { hasText: `PREV-${new Date().getFullYear()}-${n}` }).waitFor();
  }
  await D.pc.getByRole('button', { name: 'Accettato' }).click(); await D.pc.getByRole('button', { name: 'Salva' }).click(); await D.pc.getByText('Vendita registrata').waitFor();
  await go(D.tel, '#/vendite'); await D.tel.locator('.rows .row', { hasText: '1.000,00' }).waitFor();
  await go(D.pc, '#/trattative'); await D.pc.locator('.page-head .btn.primary').click(); await D.pc.getByLabel('Titolo *').fill('Sito nuovo'); await D.pc.getByLabel('Contatto *').fill('Marco'); await D.pc.keyboard.press('Enter'); await D.pc.getByLabel(/^Valore/).fill('2.500'); await D.pc.getByRole('button', { name: 'Salva' }).click();
  await D.pc.locator('.col.nuova .card').waitFor(); await D.pc.locator('.card select').selectOption('proposta'); await go(D.tel, '#/trattative'); await D.tel.locator('.col.proposta .card').waitFor();
  await go(D.pc, '#/followup'); await D.pc.locator('.page-head .btn.primary').click(); await D.pc.getByLabel('Cosa fare *').fill('Richiamare Marco'); await D.pc.getByRole('button', { name: 'Salva' }).click(); await go(D.tel, '#/oggi'); await D.tel.getByText('Richiamare Marco').waitFor();
});
await step('ricarica: il telefono personale resta connesso', async () => { await D.tel.reload(); await D.tel.getByText('Richiamare Marco').waitFor(); });
await step('invito di un collega in sola lettura', async () => {
  await go(D.pc, '#/impostazioni'); await D.pc.getByRole('button', { name: 'Invita un collega' }).click(); await D.pc.getByLabel('Email del collega *').fill('vera@prova.it'); await D.pc.locator('dialog select').selectOption('viewer'); await D.pc.getByRole('button', { name: 'Crea invito' }).click();
  const txt = await D.pc.getByLabel('Messaggio').inputValue(); code = txt.match(/#\/invito\/(\w+)/)[1]; await D.pc.getByRole('button', { name: 'Annulla' }).click();
  D.collega = await device('collega'); await D.collega.goto(`${URL0}#/invito/${code}`); await signup(D.collega, 'Vera Prova', 'vera@prova.it'); await confirmMail('vera@prova.it'); await D.collega.getByRole('button', { name: 'Ho confermato' }).click();
  await D.collega.getByRole('button', { name: 'Entra con l’invito' }).click(); await D.collega.getByText('Richiamare Marco').waitFor();
  await go(D.collega, '#/contatti'); await D.collega.getByText('Giulia dal PC').waitFor(); assert.equal(await D.collega.locator('.page-head .btn.primary').count(), 0);
});
await step('un estraneo con lo stesso codice non entra', async () => {
  D.estraneo = await device('estraneo'); await D.estraneo.goto(`${URL0}#/invito/${code}`); await signup(D.estraneo, 'Tizio Prova', 'tizio@prova.it'); await confirmMail('tizio@prova.it'); await D.estraneo.getByRole('button', { name: 'Ho confermato' }).click();
  await D.estraneo.getByRole('button', { name: 'Entra con l’invito' }).click(); await D.estraneo.getByText('Nessun invito valido').waitFor();
});
await step('registro attività e rimozione immediata del collega', async () => {
  await D.pc.locator('.log li', { hasText: 'invito' }).first().waitFor();
  await D.pc.getByRole('button', { name: 'Rimuovi Vera Prova' }).click(); await D.pc.getByRole('button', { name: 'Rimuovi', exact: true }).click();
  await D.collega.getByText('Crea una nuova azienda').waitFor();
});
await step('uscita: nessun dato resta sul telefono', async () => {
  await go(D.tel, '#/impostazioni'); await D.tel.getByRole('button', { name: 'Esci' }).click(); await D.tel.getByRole('button', { name: 'Accedi' }).waitFor();
  const dbs = await D.tel.evaluate(async () => (await indexedDB.databases()).map(d => d.name)); assert.ok(!dbs.some(n => n.startsWith('firestore/')), 'cache Firestore ancora presente: ' + dbs);
});
await step('eliminazione di account e azienda', async () => {
  await D.pc.getByRole('button', { name: 'Elimina account' }).click(); await D.pc.getByLabel(/Scrivi ELIMINA/).fill('ELIMINA'); await D.pc.getByLabel('Password *', { exact: true }).fill(PASS); await D.pc.getByRole('button', { name: 'Elimina account e azienda' }).click();
  await D.pc.getByRole('button', { name: 'Accedi' }).waitFor({ timeout: 30000 });
  const r = await fetch('http://127.0.0.1:8080/v1/projects/mini-crm-509a0/databases/(default)/documents:runQuery', { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'companies' }, { collectionId: 'contacts', allDescendants: true }].slice(1) } }) });
  assert.ok(!(await r.json()).some(x => x.document), 'contatti rimasti nel database');
  await login(D.pc, 'fra@prova.it'); await D.pc.getByText('Email o password errati').waitFor();
});
assert.deepEqual(problems, []);
console.log('Tutto a posto');
await browser.close(); srv.close(); process.exit(0);
