/* BOOT-RETRY-1 (Dec 23 2026): a GitHub Pages HTTP 503 on one startup script file left a blank page. index.html now carries a small
 * inline script that reloads at most twice, then shows a plain message with a Reload button; app.js marks the portal started.
 * This runs that inline script (read from index.html) against a small fake page. Pure Node, no browser. */
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');

const start = html.indexOf('<script>/* BOOT-RETRY-1');
const end = html.indexOf('})();</script>', start);
ok(start > 0 && end > start, 'index.html has the startup-recovery script');
const code = html.slice(start + "<script>".length, end + "})();".length); try { new Function(code); } catch (e) { console.log("SYNTAX", e.message); }
ok(start < html.indexOf('<!-- modulepreload:app:begin'), 'the recovery script runs before the modulepreload list, so it sees a failed preload');
ok(html.indexOf('<!-- modulepreload:app:begin') < html.indexOf('<script type="module" src="js/app.js'), 'the modulepreload list still sits before the app.js script tag');
ok(/try \{ window\.__CLA_BOOTED = true; sessionStorage\.removeItem\('cla_boot_retry'\); \} catch/.test(app), 'app.js marks the portal started and clears the retry count');
ok(app.indexOf('window.__CLA_BOOTED = true') < app.lastIndexOf('\nrender();'), 'app.js marks the portal started before it draws the first page');
ok(app.indexOf("from './data/adapter.js") < app.indexOf('window.__CLA_BOOTED = true'), 'the mark comes after the static imports, which only run once every startup file loaded');

function makeEl(tag) {
  const el = { tagName: tag.toUpperCase(), children: [], attrs: {}, listeners: {}, style: {}, textContent: '', type: '', className: '' };
  el.appendChild = (c) => { el.children.push(c); return c; };
  el.setAttribute = (k, v) => { el.attrs[k] = String(v); };
  el.addEventListener = (k, f) => { (el.listeners[k] = el.listeners[k] || []).push(f); };
  el.querySelector = (sel) => { const key = sel.replace(/^\[|\]$/g, ''); const walk = (n) => { for (const c of n.children) { if (key in c.attrs) return c; const d = walk(c); if (d) return d; } return null; }; return walk(el); };
  Object.defineProperty(el, 'text', { get() { return el.textContent + el.children.map((c) => c.text).join(' '); } });
  return el;
}

// opts: stored (sessionStorage value), booted, appChildren, bodyMissing, storageThrows, now
function page(opts = {}) {
  const listeners = {};
  const timers = [];
  const store = new Map();
  if (opts.stored !== undefined) store.set('cla_boot_retry', opts.stored);
  const appEl = makeEl('div');
  for (let i = 0; i < (opts.appChildren || 0); i += 1) appEl.appendChild(makeEl('p'));
  let bodyReady = !opts.bodyMissing;
  const doc = {
    readyState: 'loading',
    body: bodyReady ? makeEl('body') : null,
    getElementById: (id) => (id === 'app' && bodyReady ? appEl : null),
    createElement: makeEl,
    addEventListener: (k, f) => { (listeners['doc:' + k] = listeners['doc:' + k] || []).push(f); },
  };
  const win = {
    addEventListener: (k, f, capture) => { (listeners[k] = listeners[k] || []).push({ f, capture }); },
  };
  if (opts.booted) win.__CLA_BOOTED = true;
  let reloads = 0;
  const location = { href: 'https://testportal.clatitle.com/', origin: 'https://testportal.clatitle.com', reload: () => { reloads += 1; } };
  const sessionStorage = {
    getItem: (k) => { if (opts.storageThrows) throw new Error('denied'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { if (opts.storageThrows) throw new Error('denied'); store.set(k, String(v)); },
    removeItem: (k) => { if (opts.storageThrows) throw new Error('denied'); store.delete(k); },
  };
  const now = opts.now || 1_800_000_000_000;
  const FakeDate = { now: () => now };
  try { new Function('window', 'document', 'location', 'sessionStorage', 'Date', 'URL', code)(win, doc, location, sessionStorage, FakeDate, URL); } catch (e) { console.log('RUNERR', e.stack); }
  const fire = (k, ev, onDoc) => { for (const l of listeners[(onDoc ? 'doc:' : '') + k] || []) (l.f || l)(ev); };
  const runTimers = () => { const due = timers.splice(0); for (const t of due) t.f(); };
  return {
    win, doc, appEl, store, listeners,
    reloads: () => reloads,
    error: (target) => fire('error', { target }),
    load: () => { doc.readyState = 'complete'; fire('load', {}); },
    domReady: () => { bodyReady = true; doc.body = makeEl('body'); fire('DOMContentLoaded', {}, true); },
    timers, runTimers,
  };
}

// The script calls the global setTimeout; give it a queue through a wrapper.
function boot(opts) {
  const saved = globalThis.setTimeout;
  const q = [];
  globalThis.setTimeout = (f, ms) => { q.push({ f, ms }); return q.length; };
  const p = page(opts); p.queue = q; p.savedTimeout = saved; return p;
}
function flush(p, filter = () => true) {
  const saved = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms) => { p.queue.push({ f, ms }); return 0; };
  globalThis.setTimeout = (f, ms) => { p.queue.push({ f, ms }); return 0; };
  try { const due = p.queue.filter(filter); p.queue = p.queue.filter((t) => !filter(t)); for (const t of due) t.f(); } finally { globalThis.setTimeout = saved; }
}
const link = (href, rel = 'modulepreload') => ({ tagName: 'LINK', rel, href });
const script = (src, type = 'module') => ({ tagName: 'SCRIPT', type, src });
const stored = (p) => JSON.parse(p.store.get('cla_boot_retry') || 'null');
const NOW = 1_800_000_000_000;

// healthy load: nothing scheduled, nothing shown
{
  const p = boot();
  p.win.__CLA_BOOTED = true;
  p.load(); const armed = p.queue.length === 1 && p.queue[0].ms === 6000; flush(p);
  ok(armed && p.reloads() === 0 && p.queue.length === 0 && p.appEl.children.length === 0 && !p.store.has('cla_boot_retry'), 'a healthy load schedules only the backstop timer, which does nothing once the portal started');
  ok(p.listeners.error && p.listeners.error[0].capture === true, 'the error listener uses the capture phase, so it sees link and script load errors');
}

// one failed preload: reload once after 500 ms, count 1
{
  const p = boot();
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=202611314630'));
  const waits = p.queue.filter((t) => t.ms === 500);
  ok(waits.length === 1 && p.reloads() === 0, 'a failed startup file schedules one reload after 500 ms');
  flush(p, (t) => t.ms === 500);
  ok(p.reloads() === 1 && stored(p) && stored(p).n === 1, 'the page reloads once and remembers 1 try');
}

// burst of failures (two preloads and app.js) in the same load: still one reload
{
  const p = boot();
  p.error(link('https://testportal.clatitle.com/js/workspace.js?v=202612151830'));
  p.error(link('https://testportal.clatitle.com/js/data/voice-file.js?v=202611091110'));
  p.error(script('https://testportal.clatitle.com/js/app.js?v=202612221820'));
  flush(p, (t) => t.ms !== 6000);
  ok(p.reloads() === 1, 'several failed startup files in one load reload the page only once');
}

// failure while still in <head> (no #app yet) still counts as not started
{
  const p = boot({ bodyMissing: true });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  flush(p, (t) => t.ms === 500);
  ok(p.reloads() === 1, 'a preload that fails before the page body exists still reloads');
}

// second retry waits 1200 ms
{
  const p = boot({ stored: JSON.stringify({ n: 1, t: NOW - 1000 }), now: NOW });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  ok(p.queue.some((t) => t.ms === 1200) && !p.queue.some((t) => t.ms === 500), 'the second retry waits 1200 ms');
  flush(p, (t) => t.ms === 1200);
  ok(p.reloads() === 1 && stored(p).n === 2, 'the second retry reloads and remembers 2 tries');
}

// after 2 retries: no reload, plain message and Reload button
{
  const p = boot({ stored: JSON.stringify({ n: 2, t: NOW - 1000 }), now: NOW });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  flush(p);
  ok(p.reloads() === 0, 'after 2 automatic reloads the page stops reloading');
  const note = p.appEl.querySelector('[data-boot-load-error]');
  ok(note && /The portal didn't load\. Check your connection and try again\./.test(note.text), 'it shows "The portal didn\'t load. Check your connection and try again."');
  const btn = note && note.children.find((c) => c.tagName === 'BUTTON');
  ok(btn && btn.type === 'button' && btn.className === 'm-btn' && btn.textContent === 'Reload', 'the message has a normal Reload button');
  ok(note && !/503|\.js|gmail/i.test(note.text), 'the message shows no status code or file name');
  btn.listeners.click[0]();
  ok(p.reloads() === 1 && !p.store.has('cla_boot_retry'), 'Reload clears the retry count and reloads');
}

// message before body exists waits for the body
{
  const p = boot({ stored: JSON.stringify({ n: 2, t: NOW - 1000 }), now: NOW, bodyMissing: true });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  p.domReady();
  ok(p.appEl.querySelector('[data-boot-load-error]'), 'the message appears once the page body exists');
}

// stale count (older than 60 s) starts over
{
  const p = boot({ stored: JSON.stringify({ n: 2, t: NOW - 61000 }), now: NOW });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  ok(p.queue.some((t) => t.ms === 500), 'a retry count older than a minute is forgotten, so a later visit gets fresh tries');
}

// third-party and non-script errors are ignored
{
  const p = boot();
  p.error(script('https://esm.sh/@supabase/supabase-js@2.45.4'));
  p.error(link('https://cdn.example.com/js/x.js'));
  p.error({ tagName: 'LINK', rel: 'stylesheet', href: 'https://testportal.clatitle.com/css/portal.css?v=1' });
  p.error({ tagName: 'IMG', src: 'https://testportal.clatitle.com/js/x.js' });
  p.error(script('https://testportal.clatitle.com/config.js?v=1', ''));
  p.error(undefined);
  ok(!p.queue.some((t) => t.ms !== 6000), 'errors from other sites, stylesheets, images and plain scripts do not reload the page');
}

// booted or #app already has content: no reload
{
  const p = boot({ booted: true });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  p.load(); flush(p);
  ok(p.reloads() === 0 && !p.queue.some((t) => t.ms !== 6000) && p.appEl.children.length === 0, 'no reload and no message once the portal has started');
}
{
  const p = boot({ appChildren: 1 });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  p.load(); flush(p);
  ok(p.reloads() === 0 && !p.queue.some((t) => t.ms !== 6000) && p.appEl.children.length === 1, 'no reload when the page area already shows something');
}

// backstop: page finished loading, portal never started, no error seen
{
  const p = boot();
  p.load();
  ok(p.queue.some((t) => t.ms === 6000), 'the backstop checks 6 seconds after the page finishes loading');
  flush(p, (t) => t.ms === 6000);
  flush(p, (t) => t.ms === 500);
  ok(p.reloads() === 1, 'a finished page where the portal never started reloads');
}
{
  const p = boot({ stored: JSON.stringify({ n: 2, t: NOW - 1000 }), now: NOW });
  p.load(); flush(p, (t) => t.ms === 6000);
  ok(p.reloads() === 0 && p.appEl.querySelector('[data-boot-load-error]'), 'the backstop shows the message after 2 retries');
}

// storage blocked (private mode): no reload loop, show the message instead
{
  const p = boot({ storageThrows: true });
  p.error(link('https://testportal.clatitle.com/js/data/gmail-status.js?v=1'));
  flush(p, (t) => t.ms === 500);
  ok(p.reloads() === 0 && p.appEl.querySelector('[data-boot-load-error]'), 'when the browser blocks saved data, the page shows the message instead of reloading without a count');
}

console.log(fail ? fail + ' failed' : 'boot retry passed');
if (fail) process.exit(1);
