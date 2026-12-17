/* FF-132 (Francis Santos, Processor, email Dec 17 2026 12:52 PM ET, Gmail 1a2852264d1785d1; confirmed with answers
 * Dec 17 1:27 PM ET, Gmail 1a28542a12042a09): Closing Appointment > "Propose a closing time". When Where = Mobile notary, a separate
 * required Signing address field shows, starting blank (not the property address). It is hidden and not required for any other place.
 * The processor sees the signing address on the proposal on the file and in the "proposed a closing time" notification; the buyer or
 * seller sees it on their own proposal. Buyer Agent / Listing Agent use the same "Propose a closing time" window, so they get the same field.
 * Fake data only, in headless Chrome on the mock adapter (same set-up as tools/smoke-mock.mjs).
 * Run: SMOKE_CHANNEL=chrome node --import ./test/register-supabase-fake.mjs test/test-ff-132-mobile-notary-address.js */
import http from 'node:http';
import { readFile } from 'node:fs';
import { readFileSync as readSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
import { createMockAdapter } from '../js/data/mock-adapter.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// ---------- data layer (mock adapter) ----------
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
{
  const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
  await api.signInDev('u-buyer');
  let err = '';
  try { await api.proposeClosing('deal-1', { at: '2027-03-01T13:00', location: 'Mobile notary', note: '' }); } catch (e) { err = e.message; }
  ok(/signing address/i.test(err), `mock: a buyer Mobile notary proposal without a signing address is refused (${err || 'no error'})`);
  err = '';
  try { await api.proposeClosing('deal-1', { at: '2027-03-01T13:00', location: 'Mobile notary', signingAddress: '   ' }); } catch (e) { err = e.message; }
  ok(/signing address/i.test(err), 'mock: a blank (spaces only) signing address is refused');
  await api.proposeClosing('deal-1', { at: '2027-03-01T13:00', location: 'Mobile notary', signingAddress: '  12 Oak St, Fairfax, VA 22030 ' });
  let mine = await api.listClosingProposals('deal-1');
  const bp = mine.find((p) => p.location === 'Mobile notary' && p.signingAddress);
  ok(bp && bp.signingAddress === '12 Oak St, Fairfax, VA 22030', `mock: the buyer's signing address is saved, trimmed (${bp && bp.signingAddress})`);
  await api.proposeClosing('deal-1', { at: '2027-03-02T13:00', location: 'Remote (online)', signingAddress: 'should not be kept' });
  mine = await api.listClosingProposals('deal-1');
  const rp = mine.find((p) => p.location === 'Remote (online)');
  ok(rp && !rp.signingAddress, 'mock: a Remote (online) proposal keeps no signing address');
  await api.signInDev('u-seller');
  await api.proposeClosing('deal-1', { at: '2027-03-03T13:00', location: 'Mobile notary', signingAddress: '77 Seller Home Rd, Vienna, VA' });
  await api.signInDev('u-proc');
  const all = await api.listClosingProposals('deal-1');
  ok(all.some((p) => p.side === 'seller' && p.signingAddress === '77 Seller Home Rd, Vienna, VA'), "mock: the processor sees the seller's signing address");
  const notes = await api.listNotifications({ limit: 50 });
  ok(notes.some((n) => /proposed a closing time/.test(n.title) && n.title.includes('Signing address: 12 Oak St, Fairfax, VA 22030')), "mock: the processor notification carries the buyer's signing address");
  ok(notes.some((n) => /proposed a closing time/.test(n.title) && n.title.includes('Signing address: 77 Seller Home Rd, Vienna, VA')), "mock: the processor notification carries the seller's signing address");
  ok(notes.filter((n) => /proposed a closing time/.test(n.title) && /Remote|should not/.test(n.title)).every((n) => !n.title.includes('Signing address')), 'mock: no signing address in the notification for other places');
}

// ---------- database file text ----------
{
  const mig = readSync(new URL('../supabase/migrations/20261217150000_ff132_mobile_notary_signing_address.sql', import.meta.url), 'utf8');
  ok(mig.includes('add column if not exists signing_address text'), 'SQL: adds closing_proposals.signing_address');
  ok(mig.includes("raise exception 'Enter the signing address: where the mobile notary should meet you to sign.'"), 'SQL: a Mobile notary proposal without an address is refused');
  ok(mig.includes("' - Signing address: ' || addr"), 'SQL: the processor notification carries the signing address');
  const ad = readSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
  ok(ad.includes("p_signing_address: signingAddress || ''"), 'hosted adapter sends the signing address to propose_closing');
}

// ---------- screens (headless Chrome, mock data) ----------
const ROOT = process.cwd();
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const MOCK = "window.CLA_PORTAL_CONFIG = { mode: 'mock', features: { accounting: true, funding: true, wires: true, policy: true, title: true, crm: true }, devPicker: true };";
const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(MOCK); }
  const file = normalize(join(ROOT, p.endsWith('/') ? `${p}index.html` : p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  readFile(file, (e, body) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true, ...(process.env.SMOKE_CHANNEL ? { channel: process.env.SMOKE_CHANNEL } : {}) });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('dialog', (d) => d.accept());

async function settle() {
  try { await page.waitForFunction(() => !document.querySelector('[data-loading-note]') && !document.querySelector('[data-route-loading="1"]'), null, { timeout: 10000 }); } catch { /* reported by the checks below */ }
  await page.waitForTimeout(300);
}
async function signIn(id) {
  await page.goto(base); await settle();
  await page.evaluate(async (uid) => {
    const mods = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/js\/data\/adapter\.js\?v=\d+/.test(n));
    const { getAdapter } = await import(mods[0]); await (await getAdapter()).signInDev(uid);
  }, id);
}
async function openClosing() { await page.goto(`${base}#/deals/deal-1/closing`); await page.reload(); await settle(); await page.waitForSelector('#propose', { timeout: 10000 }); }
async function openPropose() { await page.click('#propose'); await page.waitForSelector('#wf', { timeout: 5000 }); }
const fieldState = () => page.evaluate(() => {
  const w = document.querySelector('[data-signing-address-wrap]'); const i = document.querySelector('[data-signing-address]');
  return { present: !!w, shown: !!w && !w.hidden && w.offsetParent !== null, value: i ? i.value : null, required: i ? i.required : null,
    label: w ? w.textContent.trim() : '', where: document.querySelector('#wf [name=location]').value };
});
async function fillWhen(location, at) {
  await page.fill('#wf [name=at]', at);
  await page.selectOption('#wf [name=location]', location);
  await page.waitForTimeout(100);
}
async function proposalRows() {
  return page.evaluate(() => [...document.querySelectorAll('#proposals tr[data-proposal]')].map((tr) => ({ text: tr.textContent.replace(/\s+/g, ' ').trim(),
    signing: (tr.querySelector('[data-proposal-signing-address]') || {}).textContent || '' })));
}
async function notifTitles(uid) {
  return page.evaluate(async (id) => {
    const mods = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/js\/data\/adapter\.js\?v=\d+/.test(n));
    const { getAdapter } = await import(mods[0]); const api = await getAdapter();
    await api.signInDev(id); const list = await api.listNotifications({ limit: 50 }); return list.map((n) => n.title);
  }, uid);
}

const PROPERTY = '145 Main Street';
for (const [uid, who, addr, at] of [['u-buyer', 'Buyer', '12 Oak St, Fairfax, VA 22030', '2027-04-01T13:00'], ['u-seller', 'Seller', '77 Seller Home Rd, Vienna, VA', '2027-04-02T10:00']]) {
  await signIn(uid);
  await openClosing();
  await openPropose();
  let s = await fieldState();
  ok(s.present && !s.shown, `${who}: with the default Where (CLA Title office) the Signing address is hidden`);

  await fillWhen('Mobile notary', at);
  s = await fieldState();
  ok(s.shown, `${who}: picking Mobile notary shows the Signing address field`);
  ok(/Signing address\s*\*/.test(s.label), `${who}: the Signing address is marked required with * (${s.label})`);
  ok(s.required === true, `${who}: the Signing address is required`);
  ok(s.value === '' , `${who}: the Signing address starts blank (got "${s.value}")`);
  ok(s.value !== PROPERTY, `${who}: the Signing address is not pre-filled with the property address`);

  // blank submit is blocked
  const before = (await proposalRows()).length;
  await page.click('#wf button[type=submit]');
  await page.waitForTimeout(400);
  const stillOpen = await page.$('#wf');
  const valid = await page.evaluate(() => { const i = document.querySelector('[data-signing-address]'); return i ? i.checkValidity() : null; });
  ok(!!stillOpen && valid === false, `${who}: saving Mobile notary with a blank Signing address is blocked (window open: ${!!stillOpen}, valid: ${valid})`);
  if (stillOpen) {
    // spaces only are blocked too
    await page.fill('[data-signing-address]', '   ');
    await page.click('#wf button[type=submit]');
    await page.waitForTimeout(500);
  }
  let rows = await proposalRows();
  ok(rows.length === before, `${who}: nothing is saved while the Signing address is blank (${rows.length} vs ${before})`);

  // switching away hides it and it is not required
  if (await page.$('#wf')) {
    await page.selectOption('#wf [name=location]', 'Remote (online)'); await page.waitForTimeout(100);
    s = await fieldState();
    ok(!s.shown && s.required === false, `${who}: switching to Remote (online) hides the Signing address and it is not required`);
    await page.selectOption('#wf [name=location]', 'Mobile notary'); await page.waitForTimeout(100);
    s = await fieldState();
    ok(s.shown && s.value.trim() === '', `${who}: switching back to Mobile notary shows the Signing address blank again`);
    await page.fill('[data-signing-address]', addr);
    await page.click('#wf button[type=submit]');
    await page.waitForTimeout(800);
  }
  ok(!(await page.$('#wf')), `${who}: saving Mobile notary with a Signing address closes the window`);
  await settle();
  rows = await proposalRows();
  ok(rows.some((r) => r.signing.includes(`Signing address: ${addr}`)), `${who}: the ${who.toLowerCase()} sees the Signing address on their own proposal (${rows.map((r) => r.signing).join(' | ')})`);

  // a non-mobile proposal still saves without a signing address
  await openPropose();
  await fillWhen('Remote (online)', '2027-04-05T09:00');
  await page.click('#wf button[type=submit]');
  await page.waitForTimeout(800);
  ok(!(await page.$('#wf')), `${who}: a Remote (online) proposal saves without a Signing address`);
}

// agents use the same window
for (const [uid, who] of [['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent']]) {
  await signIn(uid);
  try {
    await openClosing(); await openPropose();
    await fillWhen('Mobile notary', '2027-04-03T11:00');
    const s = await fieldState();
    ok(s.shown && s.required === true && s.value === '', `${who}: Mobile notary shows the required Signing address, blank`);
    await page.click('[data-close]');
  } catch (e) { ok(false, `${who}: could not open Propose a closing time (${e.message.split('\n')[0]})`); }
}

// processor view
await signIn('u-proc');
await page.goto(`${base}#/deals/deal-1/closing`); await page.reload(); await settle();
await page.waitForSelector('#proposals', { timeout: 10000 });
{
  const rows = await proposalRows();
  ok(rows.some((r) => r.signing.includes('Signing address: 12 Oak St, Fairfax, VA 22030')), "processor: sees the buyer's Signing address on the proposal on the file");
  ok(rows.some((r) => r.signing.includes('Signing address: 77 Seller Home Rd, Vienna, VA')), "processor: sees the seller's Signing address on the proposal on the file");
  ok(!(await page.$('#propose')), 'processor: staff do not propose closing times (they schedule directly)');
  const titles = await notifTitles('u-proc');
  ok(titles.some((t) => /proposed a closing time/.test(t) && t.includes('Signing address: 12 Oak St, Fairfax, VA 22030')), "processor: the notification carries the buyer's Signing address");
  ok(titles.some((t) => /proposed a closing time/.test(t) && t.includes('Signing address: 77 Seller Home Rd, Vienna, VA')), "processor: the notification carries the seller's Signing address");
  // the bell list shows the title
  const bell = await page.evaluate(() => { const b = document.querySelector('[data-notif-bell], #notif-bell, [aria-label*="otification"]'); if (b) b.click(); return !!b; });
  if (bell) { await page.waitForTimeout(500); const txt = await page.evaluate(() => document.body.textContent); ok(txt.includes('Signing address: 77 Seller Home Rd'), 'processor: the notification bell shows the Signing address'); }
}
ok(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ')})`);

await browser.close(); server.close();
console.log(fail ? `FF-132: ${fail} failed` : 'FF-132 passed');
process.exit(fail ? 1 : 0);
