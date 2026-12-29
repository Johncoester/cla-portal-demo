/* FF-132 (Francis Santos, Processor, email Dec 17 2026 12:52 PM ET, Gmail 1a2852264d1785d1; confirmed with answers
 * Dec 17 1:27 PM ET, Gmail 1a28542a12042a09): Closing Appointment > "Propose a closing time". When Where = Mobile notary, a separate
 * required Signing address field shows, starting blank (not the property address). It is hidden and not required for any other place.
 * The processor sees the signing address on the proposal on the file and in the "proposed a closing time" notification; the buyer or
 * seller sees it on their own proposal. Buyer Agent / Listing Agent use the same "Propose a closing time" window, so they get the same field.
 * Fake data only, in headless Chrome on the mock adapter (same pages as tools/smoke-mock.mjs). Drives the installed Chrome
 * over the DevTools Protocol instead of Playwright, because the CI "tests" job does not install Playwright.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-ff-132-mobile-notary-address.js */
import http from 'node:http';
import { readFile, readFileSync as readSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
// The CI "tests" job has no Playwright package (only the separate "smoke" job installs it), so this test drives the
// installed Chrome / Chromium itself over the Chrome DevTools Protocol (Node's built-in WebSocket). The page API below
// covers only what this test uses, with the same meaning as Playwright's.
import { createMockAdapter } from '../js/data/mock-adapter.js';

function findBrowser() {
  const cands = [process.env.CHROME_PATH, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'].filter(Boolean);
  for (const c of cands) {
    if (c.includes('/') ? existsSync(c) : spawnSync('sh', ['-c', 'command -v "$1"', 'sh', c], { encoding: 'utf8' }).status === 0) return c;
  }
  throw new Error('FF-132: no Chrome / Chromium found to run the screen checks (set CHROME_PATH)');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser() {
  const dir = mkdtempSync(join(tmpdir(), 'ff132-chrome-'));
  const proc = spawn(findBrowser(), ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('FF-132: Chrome did not start')), 30000);
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); resolve(m[1]); } });
    proc.on('exit', (c) => { clearTimeout(t); reject(new Error('FF-132: Chrome exited (' + c + '): ' + buf.slice(-400))); });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let nextId = 0; const pending = new Map(); const listeners = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString());
    if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); if (msg.error) rej(new Error(msg.error.message)); else res(msg.result); }
    else for (const l of listeners) l(msg);
  });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++nextId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  return {
    async newPage({ viewport }) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => send(m, p, sessionId);
      await s('Page.enable'); await s('Runtime.enable');
      await s('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
      const handlers = { pageerror: [], dialog: [] };
      let loadWaiters = [];
      listeners.add((msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Page.loadEventFired') { const w = loadWaiters; loadWaiters = []; w.forEach((f) => f()); }
        if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; handlers.pageerror.forEach((h) => h({ message: (d.exception && (d.exception.description || d.exception.value)) || d.text })); }
        if (msg.method === 'Page.javascriptDialogOpening') handlers.dialog.forEach((h) => h({ accept: () => s('Page.handleJavaScriptDialog', { accept: true }) }));
      });
      const waitLoad = (timeout = 30000) => new Promise((res) => { const t = setTimeout(res, timeout); loadWaiters.push(() => { clearTimeout(t); res(); }); });
      async function evaluate(fn, arg) {
        const expr = typeof fn === 'function' ? '(' + fn.toString() + ')(' + (arg === undefined ? '' : JSON.stringify(arg)) + ')' : String(fn);
        const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) { const d = r.exceptionDetails; throw new Error((d.exception && (d.exception.description || d.exception.value)) || d.text); }
        return r.result.value;
      }
      const sel = (q) => JSON.stringify(q);
      async function waitForFunction(fn, _arg, { timeout = 30000 } = {}) {
        const end = Date.now() + timeout;
        for (;;) {
          try { if (await evaluate(fn)) return; } catch { /* page navigating */ }
          if (Date.now() > end) throw new Error('Timeout waiting for function');
          await sleep(50);
        }
      }
      return {
        on: (ev, h) => { (handlers[ev] || (handlers[ev] = [])).push(h); },
        evaluate, waitForFunction,
        waitForTimeout: sleep,
        async goto(url) { const w = waitLoad(); const r = await s('Page.navigate', { url }); if (r.errorText) throw new Error('goto ' + url + ': ' + r.errorText); await w; },
        async reload() { const w = waitLoad(); await s('Page.reload', {}); await w; },
        async waitForSelector(q, { timeout = 30000 } = {}) {
          const end = Date.now() + timeout;
          for (;;) {
            try { if (await evaluate('!!document.querySelector(' + sel(q) + ')')) return {}; } catch { /* navigating */ }
            if (Date.now() > end) throw new Error('Timeout ' + timeout + 'ms exceeded waiting for selector ' + q);
            await sleep(50);
          }
        },
        async $(q) { return (await evaluate('!!document.querySelector(' + sel(q) + ')')) ? {} : null; },
        async click(q) {
          const r = await evaluate("(() => { const e = document.querySelector(" + sel(q) + "); if (!e) return 'missing'; e.scrollIntoView({ block: 'center' }); e.click(); return 'ok'; })()");
          if (r !== 'ok') throw new Error('click: no element matches ' + q);
        },
        async fill(q, value) {
          const r = await evaluate("(() => { const e = document.querySelector(" + sel(q) + "); if (!e) return 'missing'; e.focus(); e.value = " + JSON.stringify(value) + ";"
            + " e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); return 'ok'; })()");
          if (r !== 'ok') throw new Error('fill: no element matches ' + q);
        },
        async selectOption(q, value) {
          const r = await evaluate("(() => { const e = document.querySelector(" + sel(q) + "); if (!e) return 'missing'; const v = " + JSON.stringify(value) + ";"
            + " const o = [...e.options].find((x) => x.value === v) || [...e.options].find((x) => x.label === v); if (!o) return 'nooption';"
            + " e.value = o.value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()");
          if (r !== 'ok') throw new Error('selectOption: ' + r + ' for ' + q + ' = ' + value);
        },
      };
    },
    async close() { try { await send('Browser.close'); } catch { /* already gone */ } try { ws.close(); } catch { /* closed */ } proc.kill('SIGKILL'); await sleep(200); try { rmSync(dir, { recursive: true, force: true }); } catch { /* temp dir */ } },
  };
}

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
const browser = await launchBrowser();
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

// MF-185: a buyer is offered Remote (online) only on a cash deal, so this check (which uses that choice) runs on deal-1 with no loan.
await signIn('u-proc');
await page.evaluate(async () => {
  const mods = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/js\/data\/adapter\.js\?v=\d+/.test(n));
  const { getAdapter } = await import(mods[0]); await (await getAdapter()).updateDeal('deal-1', { loanAmount: 0 });
});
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
