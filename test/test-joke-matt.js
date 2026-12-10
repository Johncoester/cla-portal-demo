// Joke (John, Dec 10 2026): one-time cartoon "SYSTEM HACKED" screen for Matt Landsberg, TEST portal only.
// New test; no existing test is edited.
// Run: node test/test-joke-matt.js
import { readFileSync } from 'node:fs';
import { MATT_ID, MATT_EMAIL, hostAllowed, isMatt, shouldShow, jokeKey, maybeShowMattJoke, showJoke } from '../js/joke-matt.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

const matt = { id: MATT_ID, email: MATT_EMAIL, role: 'Super admin' };
const john = { id: '11111111-1111-1111-1111-111111111111', email: 'jcoester@clatitle.com' };
const mattGmail = { id: 'fbc4b6d7-e6c8-4a9d-92f5-0f633cc0c08a', email: 'mattelandsberg@gmail.com' };

// ---- host gate ----
ok(hostAllowed('testportal.clatitle.com'), 'TEST host allowed');
ok(hostAllowed('localhost') && hostAllowed('127.0.0.1'), 'local dev allowed');
for (const h of ['johncoester.github.io', 'portal.clatitle.com', 'clatitle.com', 'testportal.clatitle.com.evil.com', '']) ok(!hostAllowed(h), `other host refused: ${h || '(blank)'}`);

// ---- who ----
ok(isMatt(matt), 'Matt by id');
ok(isMatt({ id: 'x', email: ' MLandsberg@CLATitle.com ' }), 'Matt by email, case / spaces ignored');
ok(!isMatt(john), 'John is not Matt');
ok(!isMatt(mattGmail), 'the other Landsberg gmail account is not Matt');
ok(!isMatt({ ...matt, demoViewActive: true }), 'a demo view showing Matt is not Matt');
ok(!isMatt({ id: matt.id, authId: john.id }), 'someone viewing as Matt is not Matt');
ok(!isMatt(matt, { demoActive: true }) && !isMatt(matt, { viewingAs: true }), 'demo / view-as flags refuse');
ok(!isMatt(null), 'signed out');

// ---- once ----
const s = store();
ok(shouldShow(matt, { hostname: 'testportal.clatitle.com', storage: s }), 'shows the first time on TEST');
s.setItem(jokeKey(matt), 'seen');
ok(!shouldShow(matt, { hostname: 'testportal.clatitle.com', storage: s }), 'never again once the flag is set');
ok(!shouldShow(matt, { hostname: 'portal.clatitle.com', storage: store() }), 'never on a non-TEST host');
ok(!shouldShow(john, { hostname: 'testportal.clatitle.com', storage: store() }), 'never for anyone else');
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
ok(!shouldShow(matt, { hostname: 'testportal.clatitle.com', storage: blocked }), 'storage blocked: does not show (cannot repeat)');

// ---- the screen, in a real headless browser ----
let chromium = null;
try { ({ chromium } = await import('playwright')); } catch (e) { console.log('skip browser part: playwright not installed here'); }
if (chromium) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><head></head><body><div id="app">portal</div></body></html>');
  const src = read('js/joke-matt.js').replace(/^export /gm, '');
  await page.addScriptTag({ content: src + '\nwindow.__joke = { maybeShowMattJoke, showJoke };' });
  const run = (u, host) => page.evaluate(([u, host]) => {
    const fakeWin = { document, localStorage, location: { hostname: host }, setInterval: window.setInterval.bind(window), clearInterval: window.clearInterval.bind(window), setTimeout: window.setTimeout.bind(window) };
    return window.__joke.maybeShowMattJoke(u, fakeWin);
  }, [u, host]);
  ok((await run(john, 'testportal.clatitle.com')) === false && (await page.$('[data-matt-joke]')) === null, 'browser: John sees nothing');
  ok((await run(matt, 'example.com')) === false && (await page.$('[data-matt-joke]')) === null, 'browser: Matt on a non-TEST host sees nothing');
  ok((await run(matt, 'testportal.clatitle.com')) === true && (await page.$('[data-matt-joke]')) !== null, 'browser: Matt on TEST sees the screen');
  const hack = await page.textContent('[data-matt-joke]');
  ok(/SYSTEM HACKED/.test(hack) && /Downloading 847 files/.test(hack), 'browser: cartoon hacked screen with fake progress');
  ok(!/password|wire|bank|routing|account number|call /i.test(hack), 'browser: asks for nothing, no wire / bank wording');
  ok((await page.$$('[data-matt-joke] a')).length === 0, 'browser: no links');
  await page.waitForSelector('[data-matt-joke-reveal]', { timeout: 8000 });
  const rev = await page.textContent('[data-matt-joke]');
  ok(/Just kidding, Matt!/.test(rev) && /Nothing was hacked/.test(rev) && /Love, John/.test(rev), 'browser: flips to the reveal after about 4 seconds');
  await page.click('[data-matt-joke] [data-matt-joke-close]');
  ok((await page.$('[data-matt-joke]')) === null, 'browser: Close removes it');
  ok((await run(matt, 'testportal.clatitle.com')) === false && (await page.$('[data-matt-joke]')) === null, 'browser: second visit shows nothing');
  await page.evaluate(() => localStorage.clear());
  ok((await run(matt, 'localhost')) === true, 'browser: local dev shows it');
  await page.keyboard.press('Escape');
  ok((await page.$('[data-matt-joke]')) === null, 'browser: Esc closes it from the start');
  await browser.close();
}

// ---- app.js hook: lazy, gated, no static import ----
const app = read('js/app.js');
ok(!/^import .*joke-matt/m.test(app), 'app.js does not import the joke file up front');
ok(app.includes("import('./joke-matt.js?v="), 'app.js loads the joke file lazily, with a cache stamp');
ok(app.includes("jh === 'test' + 'portal.clatitle.com' || jh === 'localhost' || jh === '127.0.0.1'"), 'app.js checks the host before loading the joke file');
ok(app.includes("'d02722a1-582b-42c0-b3d1-28d25adb758d'") && app.includes("'mlandsberg@clatitle.com'"), 'app.js checks Matt before loading the joke file');
ok(!read('index.html').includes('joke-matt'), 'index.html does not preload the joke file');

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
