/* Broker fee ($): same pattern as MF-127 for Commission ($). A typed "abc" or a negative amount
 * must show a field error on blur and on Save, before any request, so a Demo 403 (or a server
 * trigger) cannot hide it. The typed value stays. A blank box is allowed. Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { prepareCommissionEdit, parseBrokerFeeTyped, BROKER_FEE_ERROR } from '../js/data/commission-task-edit.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';
import { readFileSync } from 'node:fs';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [...((form && form.querySelectorAll) ? form.querySelectorAll('input,select,textarea') : [])]
      .filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button')
      .map((el) => [el.name, el.value == null ? '' : String(el.value)]);
  }
  *entries() { yield* this.pairs; }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
  get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; }
};
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
const asUser = async (id) => { await api.signInDev(id); return api.getSession(); };
const buyerTask = 't-1-commissions-bagent';
const prep = async (id, taskId, dealId = 'deal-1') => {
  const user = await asUser(id); const deal = await api.getDeal(dealId); const t = await api.getTask(taskId);
  await prepareCommissionEdit({ api, deal, user, t });
  return { user, deal, t, html: toText(intakeFormHtml(t, { page: true, state: 'MD' })) };
};

const expectFeeErr = (fn, label) => {
  try { fn(); ok(false, label); } catch (e) {
    ok(e.message === BROKER_FEE_ERROR && e.fieldErrors && e.fieldErrors[0].k === 'broker_fee', label);
  }
};
expectFeeErr(() => parseBrokerFeeTyped('abc'), 'parseBrokerFeeTyped("abc") is the exact field error, with no save');
expectFeeErr(() => parseBrokerFeeTyped('-5'), 'parseBrokerFeeTyped("-5") is the same exact field error, with no save');
ok(parseBrokerFeeTyped('').n == null && parseBrokerFeeTyped('   ').n == null, 'a blank box is allowed (nothing changes)');
ok(parseBrokerFeeTyped('1,234.56').n === 1234.56, 'a dollar amount parses');

const r = await prep('u-bagent', buyerTask);
let writes = 0;
const watch = (name) => { const orig = api[name]; if (typeof orig === 'function') api[name] = (...args) => { writes += 1; return orig.apply(api, args); }; };
['saveAgentFees', 'saveTaskForm', 'uploadForTask', 'saveSpouse', 'savePartySsn', 'saveBuyerSsn'].forEach(watch);
document.body.innerHTML = r.html;
const root = document.body;
const formEl = document.querySelector('#tform');
ok(!!formEl && !!document.querySelector('#tform [name="broker_fee"]'), 'the agent form is on the page and has Broker fee ($)');
mountIntakeForm(root, { api, t: r.t, afterSave() { writes += 100; } });
const feeBox = document.querySelector('#tform [name="broker_fee"]');
const ferr = document.querySelector('#tform .fld[data-k="broker_fee"] .ferr');
ok(!!feeBox && !feeBox.readOnly && !!ferr, 'Broker fee ($) can be typed and has a field error slot');
feeBox.value = 'abc';
feeBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr && ferr.textContent === BROKER_FEE_ERROR && feeBox.value === 'abc', 'blur on "abc" shows the exact message, keeps what was typed, and makes no request');
feeBox.value = '-5';
feeBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr.textContent === BROKER_FEE_ERROR && feeBox.value === '-5', 'blur on -5 shows the exact message, keeps what was typed, and makes no request');
feeBox.value = '100';
feeBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr.textContent === '', 'blur on a good amount clears the message and still makes no request');
feeBox.value = 'abc';
formEl.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await new Promise((res) => setTimeout(res, 0));
await new Promise((res) => setTimeout(res, 0));
ok(writes === 0 && ferr.textContent === BROKER_FEE_ERROR && feeBox.value === 'abc', 'Save on "abc" shows the exact message, keeps what was typed, and makes no request');

const form = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok(form.includes('parseBrokerFeeTyped') && form.includes("addEventListener('blur'"), 'Save checks Broker fee ($) before any request, and blur shows the same message');
ok(form.includes('[name="broker_fee"]'), 'the check is wired to the Broker fee ($) box');

process.exit(fail ? 1 : 0);
