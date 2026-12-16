/* FF-129 (Francis Santos, Dec 16 2026 1:48 PM ET, Gmail 1a2802fd2d92a272; confirmed 2:29 PM ET, Gmail 1a280548d4515d95):
 * payoff auto-save: debounce, flush on leave, validation, failure handling. Fake data only; fake clock, no network. */
import { readFileSync } from 'node:fs';
import { createPayoffAutosave, PAYOFF_AUTOSAVE_DELAY_MS, autosaveErrorText } from '../js/data/payoff-autosave.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const tick = () => new Promise((r) => setImmediate(r));

function clock() {
  let now = 0; let id = 0; const q = new Map();
  return { setTimer(fn, ms) { q.set(++id, { at: now + ms, fn }); return id; }, clearTimer(i) { q.delete(i); },
    async advance(ms) { const end = now + ms; for (;;) { let next = null; for (const [k, t] of q) if (t.at <= end && (!next || t.at < next[1].at)) next = [k, t];
        if (!next) break; now = next[1].at; q.delete(next[0]); next[1].fn(); await tick(); await tick(); }
      now = end; await tick(); await tick(); } };
}
function setup(opts = {}) {
  const c = clock(); let form = { position: 1, lender: { name: 'Fake Lender' }, principal: '100000.00', interest: '1000.00' };
  const saves = []; const states = [];
  const inner = opts.save || (async (v) => ({ ...v, total: 101000 }));
  const a = createPayoffAutosave({ read: () => form, save: async (v) => { saves.push(JSON.parse(JSON.stringify(v))); return inner(v); },
    onStatus: (s, t) => states.push([s, t]), setTimer: c.setTimer, clearTimer: c.clearTimer });
  a.setBaseline(form);
  return { c, a, saves, states, set: (patch) => { form = { ...form, ...patch }; } };
}

ok(PAYOFF_AUTOSAVE_DELAY_MS >= 600 && PAYOFF_AUTOSAVE_DELAY_MS <= 800, `debounce is 600-800 ms (${PAYOFF_AUTOSAVE_DELAY_MS})`);

// debounce: typing 5 characters = one save, after the delay
{ const t = setup();
  for (const v of ['1', '10', '100', '1000', '10000']) { t.set({ principal: v }); t.a.changed(); await t.c.advance(150); }
  ok(t.saves.length === 0, 'no save while typing (never one per keystroke)');
  await t.c.advance(PAYOFF_AUTOSAVE_DELAY_MS);
  ok(t.saves.length === 1 && t.saves[0].principal === '10000', `one save after the last change (got ${t.saves.length})`);
  ok(t.states.some(([s]) => s === 'saving') && t.a.state() === 'saved', 'status goes Saving… then Saved');
  t.a.changed(); await t.c.advance(2000);
  ok(t.saves.length === 1, 'a change that leaves the payoff the same (tab through) does not save again'); }

// flush on leave mid-debounce
{ const t = setup(); t.set({ interest: '2000.00' }); t.a.changed(); await t.c.advance(200);
  ok(t.saves.length === 0 && t.a.pending(), 'change is pending before the delay ends');
  const s = await t.a.flush();
  ok(t.saves.length === 1 && t.saves[0].interest === '2000.00' && s === 'saved', 'leaving the page mid-debounce saves the pending change');
  await t.c.advance(2000); ok(t.saves.length === 1, 'the flushed save is not repeated by the timer'); }

// invalid: amount on a line item with no label (existing rule; FF-130 makes the description required) is not saved
{ const t = setup(); t.set({ items: [{ label: '', amount: '50.00' }] }); t.a.changed(); await t.c.advance(2000);
  ok(t.saves.length === 0 && t.a.state() === 'invalid', 'invalid row is not auto-saved');
  ok(/label|description/i.test(t.states.at(-1)[1]), `the validation message is shown (${t.states.at(-1)[1]})`);
  ok(t.a.pending(), 'the invalid change stays pending (not dropped)');
  t.set({ items: [{ label: 'Late Fees Unpaid/Due', amount: '50.00' }] }); t.a.changed(); await t.c.advance(2000);
  ok(t.saves.length === 1 && t.a.state() === 'saved', 'once fixed, the payoff auto-saves'); }

// failure: reported, kept pending, retried on the next flush
{ let calls = 0; const t = setup({ save: async (v) => { calls++; if (calls === 1) throw new Error('Failed to fetch'); return { ...v, total: 1 }; } });
  t.set({ escrow: '300.00' }); t.a.changed(); await t.c.advance(2000);
  ok(calls === 1 && t.a.state() === 'error', 'a failed save shows an error');
  ok(/^Not saved:/.test(t.states.at(-1)[1]) && /still here/.test(t.states.at(-1)[1]), `error says it was not saved and what to do (${t.states.at(-1)[1]})`);
  ok(t.a.pending(), 'after a failure the change is still pending (no silent loss)');
  const s = await t.a.flush();
  ok(calls === 2 && s === 'saved' && !t.a.pending(), 'flush retries the failed save'); }

// a change made while a save is running is saved afterwards; saves never overlap
{ let active = 0; let maxActive = 0; const done = [];
  const t = setup({ save: async (v) => { active++; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, 20)); active--; done.push(v.principal); return { ...v }; } });
  t.set({ principal: '1' }); t.a.changed(); await t.c.advance(PAYOFF_AUTOSAVE_DELAY_MS);
  t.set({ principal: '2' }); t.a.changed(); await new Promise((r) => setTimeout(r, 40)); await t.c.advance(2000); await new Promise((r) => setTimeout(r, 40));
  ok(maxActive === 1, 'saves run one at a time');
  ok(done.at(-1) === '2', `the change made during a save is saved after it (saved: ${done.join(',')})`); }

ok(/could not reach the server/.test(autosaveErrorText(new Error('Failed to fetch'))), 'network failure gets plain words');

// page wiring
const src = readFileSync(new URL('../js/pages/dealpayoffs.js', import.meta.url), 'utf8');
ok(/createPayoffAutosave\(/.test(src) && /save: \(v\) => api\.savePayoff\(deal\.id, v\)/.test(src), 'page uses the existing api.savePayoff path');
ok(/window\.addEventListener\('hashchange', leave\)/.test(src) && /pagehide/.test(src), 'page flushes on leaving (hash change, closing)');
ok(/data-po-autosave/.test(src) && /data-po-save/.test(src), 'status line added and the Save payoff button kept');
ok(!/location\.reload/.test(src.slice(src.indexOf('FF-129 (Francis'), src.indexOf("f.addEventListener('submit'"))), 'auto-save block does not reload the page');

// page level, on the fake (mock) data: typing saves once, the fee-ledger line (Settlement Statement) follows, leaving flushes
{
  const { parseHTML } = await import('/tmp/domtest/node_modules/linkedom/worker.js');
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
const withElements = (root) => root.querySelectorAll('form').forEach((f) => Object.defineProperty(f, 'elements', { configurable: true, get() { return new Proxy({}, { get: (_, n) => (typeof n === 'string' ? f.querySelector('[name="' + n + '"]') : undefined) }); } }));
  globalThis.location = { hash: '#/deals/x/accounting', reload() {} };
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const { createMockAdapter } = await import('../js/data/mock-adapter.js');
  const { payoffsView } = await import('../js/pages/dealpayoffs.js');
  const { toText } = await import('../js/ui.js');
  const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true, title: true } });
  await api.signInDev('u-admin');
  const d = await api.createDeal({ street: '27 Autosave Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
  await api.signInDev('u-proc');
  await api.savePayoff(d.id, { position: 1, lender: { name: 'Payoff Example Bank (fake)' }, principal: '100000', interest: '1000' });
  let saves = 0; let failNext = false; const orig = api.savePayoff.bind(api);
  api.savePayoff = async (...a) => { saves++; if (failNext) { failNext = false; throw new Error('Failed to fetch'); } return orig(...a); };
  let refreshed = 0;
  const v = await payoffsView(api, d, {}, new URLSearchParams('v=payoffs&p=1'), '#/deals/' + d.id + '/accounting', {});
  document.body.innerHTML = toText(v.body); withElements(document.body); v.mount(document.body, { refresh() { refreshed++; } });
  const f = document.querySelector('[data-po-form]'); const st = () => document.querySelector('[data-po-autosave]').textContent;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const type = (name, val) => { const i = f.elements[name]; i.value = val; i.dispatchEvent(new window.Event('input', { bubbles: true })); };
  ok(!!document.querySelector('[data-po-autosave]') && !!document.querySelector('[data-po-save]'), 'page: status line and Save payoff button are both shown');
  for (const x of ['100001', '100002', '100003']) { type('principal', x); await wait(100); }
  ok(saves === 0, 'page: nothing saved while typing');
  await wait(1000);
  let P = await api.listPayoffs(d.id);
  ok(saves === 1 && P.payoffs[0].principal === 100003, 'page: one auto-save after typing stops (saves ' + saves + ', principal ' + P.payoffs[0].principal + ')');
  ok(st() === 'Saved', 'page: status shows Saved (got "' + st() + '")');
  ok((document.querySelector('[data-po-all-total]') || {}).textContent === '$101,003.00', 'page: the page total updates in place');
  const fee = (await api.getAccounting(d.id)).entries.find((e) => /payoff/i.test(e.description));
  ok(fee && Number(fee.amount) === 101003, 'page: the Settlement Statement payoff line follows (' + (fee && fee.amount) + ')');
  ok(refreshed === 0, 'page: auto-save does not refresh the page');
  type('interest', '5000'); await wait(100);
  window.dispatchEvent(new window.Event('hashchange')); await wait(300);
  P = await api.listPayoffs(d.id);
  ok(saves === 2 && P.payoffs[0].interest === 5000, 'page: leaving the page mid-debounce saves the pending change (saves ' + saves + ', interest ' + P.payoffs[0].interest + ')');
  failNext = true; type('escrow', '250'); await wait(1100);
  P = await api.listPayoffs(d.id);
  ok(P.payoffs[0].escrow == null && /^Not saved:/.test(st()), 'page: a failed auto-save says so (status "' + st() + '")');
  ok(f.elements.escrow.value === '250', 'page: the typed value stays after a failed save');
  window.dispatchEvent(new window.Event('hashchange')); await wait(300);
  P = await api.listPayoffs(d.id);
  ok(Number(P.payoffs[0].escrow) === 250, 'page: leaving retries the failed save (escrow ' + P.payoffs[0].escrow + ')');
}

console.log(fail ? fail + ' failed' : 'FF-129 payoff auto-save passed');
process.exit(fail ? 1 : 0);
