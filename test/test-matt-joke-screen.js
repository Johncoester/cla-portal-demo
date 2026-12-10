/* JOKE (John Coester, Dec 10 2026): one-time fake broken-screen joke for Matt Landsberg, TEST only. Fake data only; no database.
   Checks: TEST/local host gate, only Matt matches (by signed-in id or email, not a demo-view target), once per browser via localStorage,
   crash then reveal after ~5 s, Close and Esc work from the start, and app.js only downloads the joke file for Matt. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { showMattJokeOverlay, mattJokeHostOk, isMattJokeUser, mattJokeStorageKey, MATT_JOKE_USER_ID, MATT_JOKE_REVEAL_MS } from '../js/matt-joke-screen.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const MATT = { id: MATT_JOKE_USER_ID, email: 'mlandsberg@clatitle.com' };
const OTHER = { id: '11111111-1111-1111-1111-111111111111', email: 'someone@clatitle.com' };

// hosts
ok(mattJokeHostOk('testportal.clatitle.com'), 'TEST host allowed');
ok(mattJokeHostOk('localhost') && mattJokeHostOk('127.0.0.1'), 'local dev allowed');
ok(!mattJokeHostOk('portal.clatitle.com') && !mattJokeHostOk('johncoester.github.io') && !mattJokeHostOk(''), 'other hosts (production) not allowed');

// who
ok(isMattJokeUser(MATT), 'Matt matches by id/email');
ok(isMattJokeUser({ id: 'x', email: 'MLandsberg@CLATitle.com' }), 'Matt matches by email, any case');
ok(!isMattJokeUser(OTHER) && !isMattJokeUser(null), 'other people and signed-out do not match');
ok(!isMattJokeUser({ id: 'fbc4b6d7-e6c8-4a9d-92f5-0f633cc0c08a', email: 'mattelandsberg@gmail.com' }), 'the other matt*landsberg outside-user login does not match');
ok(!isMattJokeUser({ id: MATT_JOKE_USER_ID, email: 'mlandsberg@clatitle.com', authId: OTHER.id, authEmail: OTHER.email }), 'someone viewing demo mode as Matt does not match');
ok(mattJokeStorageKey(MATT) === 'cla-portal:matt-joke-broken-screen:' + MATT_JOKE_USER_ID, 'flag key is keyed to his user id');

function fakeWin() {
  const { window, document } = parseHTML('<!doctype html><html><head></head><body><button id="page">page</button></body></html>');
  const timers = [];
  window.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  window.clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; };
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const press = (key) => { const e = new window.Event('keydown', { bubbles: true }); e.key = key; document.dispatchEvent(e); };
  return { window, document, timers, storage, press };
}
const overlay = (w) => w.document.querySelector('[data-matt-joke-screen]');

// crash -> reveal
{
  const w = fakeWin();
  const el = showMattJokeOverlay({ win: w.window, storage: w.storage, user: MATT });
  ok(!!el && overlay(w) && overlay(w).getAttribute('data-matt-joke-screen') === 'crash', 'overlay shows the crash stage first');
  ok(!!overlay(w).querySelector('.matt-joke-glass') && /FATAL ERROR/.test(overlay(w).textContent), 'crash stage has the cracked glass and a fake fatal error');
  ok(!!overlay(w).querySelector('[data-matt-joke-close]'), 'a Close control is there from the start');
  ok(w.timers.length === 1 && w.timers[0].ms === MATT_JOKE_REVEAL_MS && MATT_JOKE_REVEAL_MS === 5000, 'reveal is scheduled after 5 seconds');
  ok(w.storage.getItem(mattJokeStorageKey(MATT)), 'the once-per-browser flag is saved when it shows');
  w.timers[0].fn();
  const t = overlay(w).textContent;
  ok(overlay(w).getAttribute('data-matt-joke-screen') === 'reveal' && /Just kidding, Matt!/.test(t) && /Nothing is broken\./.test(t) && /Love, John/.test(t), 'after 5 seconds it flips to the reveal');
  ok(!overlay(w).querySelector('.matt-joke-glass'), 'the cracks are gone on the reveal');
  ok(!overlay(w).querySelector('a, form, input'), 'no links or forms (asks for nothing)');
  overlay(w).querySelector('[data-matt-joke-close]').click();
  ok(!overlay(w), 'Close on the reveal removes the overlay');
  ok(!showMattJokeOverlay({ win: w.window, storage: w.storage, user: MATT }), 'second time in the same browser: not shown');
}
// Esc and X from the start (crash stage)
{
  const w = fakeWin();
  showMattJokeOverlay({ win: w.window, storage: w.storage, user: MATT });
  w.press('Escape');
  ok(!overlay(w) && w.timers[0].cleared, 'Esc closes it during the crash stage and cancels the reveal timer');
  const w2 = fakeWin();
  showMattJokeOverlay({ win: w2.window, storage: w2.storage, user: MATT });
  overlay(w2).querySelector('.matt-joke-x').click();
  ok(!overlay(w2), 'the X closes it during the crash stage');
}
// storage blocked: never show (so it cannot repeat on every load)
{
  const w = fakeWin();
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  ok(!showMattJokeOverlay({ win: w.window, storage: blocked, user: MATT }) && !overlay(w), 'blocked storage: not shown');
}

// app.js gate: host list, Matt id/email, dynamic import only inside the Matt check
{
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const mod = readFileSync(new URL('../js/matt-joke-screen.js', import.meta.url), 'utf8');
  ok(!/^import .*matt-joke-screen/m.test(app), 'app.js does not import the joke file up front');
  const gate = app.slice(app.indexOf('JOKE (John, Dec 10 2026): a one-time'), app.indexOf("catch(() => { /* a joke never breaks the page */ })"));
  ok(gate.includes("['test' + 'portal.clatitle.com', 'localhost', '127.0.0.1', '[::1]'].includes(location.hostname)"), 'app.js gate: TEST and local hosts only');
  ok(!app.includes('testportal'), 'app.js does not spell out testportal (existing scheduling pin)');
  ok(gate.includes(MATT_JOKE_USER_ID) && gate.includes("'mlandsberg@clatitle.com'"), 'app.js gate: Matt by id or email');
  ok(/jokeSeen = localStorage\.getItem\('cla-portal:matt-joke-broken-screen:' \+ jokeId\)/.test(gate) && gate.indexOf('if (!jokeSeen') < gate.indexOf("import('./matt-joke-screen.js"), 'app.js downloads the joke file only when this browser has not seen it');
  ok(!/fetch\(|supabase|rpc\(/.test(mod), 'the joke file makes no network or database calls');
  const idx = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = /js\/app\.js\?v=(\w+)/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
  ok(main && app.includes("import('./matt-joke-screen.js?v=" + main[1] + "')"), 'the joke file uses the same cache stamp as the shell (' + (main && main[1]) + ')');
}

console.log(fail ? fail + ' failed' : 'matt joke screen passed');
if (fail) process.exit(1);
