/* NG-15 (Nathaly Guerrero, Selling Agent UAT Video 04, confirmed Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a; tracker row 698):
 * 1) the dollar boxes on the Commission information task (Commission ($), Broker fee ($), Total commission ($)) show currency ($16,500.00),
 *    while editing and after saving, for every role that opens the task; saving, the total and Agent fees are unchanged.
 * 2) the internal template tag under the description ("... · template commissions v3") is gone on that task for every role, and a literal
 *    "(view : template-...)" tag in a stored description is never shown. Demo adapter, fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { render, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { render as renderTasks } from '../js/pages/dealtasks.js';
import { commissionCurrency, cleanTaskDescription, hideCommissionTemplateTag, isCommissionMoneyField, prepareCommissionEdit } from '../js/data/commission-task-edit.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
const hash = { value: '#/deals/deal-1/tasks' };
Object.defineProperty(globalThis, 'location', { configurable: true, value: { get hash() { return hash.value; }, set hash(v) { hash.value = v; }, pathname: '/', search: '' } });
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
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((res) => setTimeout(res, 0)); };

// ---- the helpers ----
ok(commissionCurrency('16500') === '$16,500.00' && commissionCurrency('15000.5') === '$15,000.50', 'plain numbers become $X,XXX.XX');
ok(commissionCurrency('16500.00') === '$16,500.00' && commissionCurrency('$16,500.00') === '$16,500.00' && commissionCurrency('16,500') === '$16,500.00', 'already formatted or stored 2-decimal values show $X,XXX.XX');
ok(commissionCurrency('') === '' && commissionCurrency(null) === '' && commissionCurrency(0) === '$0.00', 'blank stays blank; 0 shows $0.00');
ok(commissionCurrency('abc') === 'abc' && commissionCurrency('-5') === '-5', 'a bad amount is left as typed so the plain error still shows');
ok(cleanTaskDescription('Confirm your commission. (view : template-commission-v1)') === 'Confirm your commission.', 'a literal (view : template-...) tag is removed from a description');
ok(cleanTaskDescription('Confirm your commission (view:template-commission-v3) for the statement.') === 'Confirm your commission for the statement.', 'tag in the middle, no spaces, removed');
ok(cleanTaskDescription('Confirm your brokerage and license.') === 'Confirm your brokerage and license.', 'a normal description is unchanged');
ok(cleanTaskDescription(null) === null, 'a missing description stays missing');
ok(hideCommissionTemplateTag({ templateCode: 'commissions' }) && !hideCommissionTemplateTag({ templateCode: 'lender_info' }), 'the template tag is hidden on Commission information only');
ok(isCommissionMoneyField({ templateCode: 'commissions' }, { k: 'broker_fee', type: 'money' }) && !isCommissionMoneyField({ templateCode: 'home_warranty' }, { k: 'price', type: 'money' }), 'only Commission information dollar boxes are formatted');

// ---- the task page ----
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
async function who(userId, dealId) {
  await api.signInDev(userId); const session = await api.getSession(); const deal = await api.getDeal(dealId);
  const user = session.role === 'Outside user' && deal.myRole ? { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role } : session;
  return { user, deal };
}
async function openTask(userId, taskId, dealId = 'deal-1', shape = (t) => t) {
  const { user, deal } = await who(userId, dealId);
  const real = api.getTask.bind(api);
  api.getTask = async (id) => shape(await real(id));
  hash.value = `#/deals/${dealId}/tasks/${taskId}`;
  let view;
  try { view = await render({ api, user, deal, refresh() {}, go() {}, params: { sub: taskId } }); } finally { api.getTask = real; }
  const text = toText(view.body);
  document.body.innerHTML = text;
  return { user, deal, html: text, view };
}
const val = (name) => { const el = document.querySelector(`#tform [name="${name}"]`); return el ? el.value : null; };
const money = (v) => v === '' || /^\$\d{1,3}(,\d{3})*\.\d\d$/.test(v);
const buyerTask = 't-1-commissions-bagent';

// buyer agent types amounts, leaves the boxes, saves
let p = await openTask('u-bagent', buyerTask);
ok(!/template commissions/.test(p.html) && !/\(view\s*:/.test(p.html), 'buyer agent: no "template commissions" tag under the description');
const form = document.querySelector('#tform');
ok(!!form, 'buyer agent: the form is on the page');
{
  const { user, deal } = await who('u-bagent', 'deal-1');
  const t = await api.getTask(buyerTask);
  await prepareCommissionEdit({ api, deal, user, t });
  mountIntakeForm(document.body, { api, t, afterSave() {} });
}
const cbox = document.querySelector('#tform [name="commission_shown"]');
const bbox = document.querySelector('#tform [name="broker_fee"]');
const tbox = document.querySelector('#tform [name="total_commission"]');
ok(cbox && !cbox.readOnly, 'buyer agent: Commission ($) can be typed in');
ok(money(cbox.value) && money(bbox.value) && money(tbox.value), `buyer agent: boxes open as currency or blank (${cbox.value} | ${bbox.value} | ${tbox.value})`);
cbox.value = '16500'; cbox.dispatchEvent(new Event('input', { bubbles: true }));
bbox.value = '1500'; bbox.dispatchEvent(new Event('input', { bubbles: true }));
ok(tbox.value === '$18,000.00', `total follows typing and shows currency (${tbox.value})`);
cbox.dispatchEvent(new Event('blur', { bubbles: true }));
bbox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(cbox.value === '$16,500.00' && bbox.value === '$1,500.00', `leaving the boxes shows currency (${cbox.value}, ${bbox.value})`);
cbox.value = 'abc'; cbox.dispatchEvent(new Event('blur', { bubbles: true }));
const ferr = document.querySelector('#tform .fld[data-k="commission_shown"] .ferr');
ok(cbox.value === 'abc' && ferr && /dollar amount/.test(ferr.textContent), 'a bad amount stays as typed and still shows the plain error');
cbox.value = '$16,500.00'; cbox.dispatchEvent(new Event('blur', { bubbles: true }));
const payout = document.querySelector('#tform [name="payout_method"]'); if (payout) { const o = [...payout.querySelectorAll('option')].find((x) => x.textContent === 'At settlement'); if (o) o.setAttribute('selected', ''); }
form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await settle();
const fees = await api.getAgentFees('deal-1');
ok(fees.fees.buyer.commission && fees.fees.buyer.commission.amount === 16500, `saving "$16,500.00" stores 16500 in Agent fees (${fees.fees.buyer.commission && fees.fees.buyer.commission.amount})`);
const saved = await api.getTask(buyerTask);
ok(Number(String(saved.formData.broker_fee).replace(/[$,]/g, '')) === 1500 && Number(saved.formData.total_commission) === 18000, `broker fee and total saved correctly (${saved.formData.broker_fee}, ${saved.formData.total_commission})`);

// reopen as every role that can see the task
for (const [id, label] of [['u-bagent', 'buyer agent'], ['u-proc', 'processor'], ['u-preproc', 'preprocessor'], ['u-admin', 'super admin'], ['u-adam', 'admin'], ['u-tc', 'transaction coordinator'], ['u-sp', 'sales person']]) {
  let x;
  try { x = await openTask(id, buyerTask); } catch (e) { ok(false, `${label}: could not open the task (${e.message})`); continue; }
  const shown = ['commission_shown', 'broker_fee', 'total_commission'].map((k) => [k, val(k)]).filter(([, v]) => v != null);
  const answers = [...document.querySelectorAll('dl.answers dd')].map((d) => d.textContent.trim());
  if (shown.length) {
    ok(shown.every(([, v]) => money(v)), `${label}: dollar boxes show currency (${shown.map(([k, v]) => `${k}=${v}`).join(', ')})`);
    if (document.querySelector('#tform')) {
      const tt = await api.getTask(buyerTask);
      mountIntakeForm(document.body, { api, t: { ...tt, fields: tt.fields || [] }, afterSave() {} });
      const again = ['commission_shown', 'broker_fee', 'total_commission'].map((k) => [k, val(k)]).filter(([, v]) => v != null);
      ok(again.every(([, v]) => money(v)), `${label}: still currency after the form starts (${again.map(([k, v]) => `${k}=${v}`).join(', ')})`);
    }
  } else if (answers.length) ok(!answers.some((a) => /^\d+(\.\d+)?$/.test(a)), `${label}: saved answers show currency, no plain numbers (${answers.join(' | ').slice(0, 140)})`);
  else ok(/can see these answers/.test(document.body.textContent) && !/\$\d/.test([...document.querySelectorAll('.card')].map((c) => c.textContent).join(' ')), `${label}: answers are hidden from this role (nothing to format): "${document.body.textContent.replace(/\s+/g, ' ').slice(0, 600)}"`);
  ok(!/template commissions/.test(x.html) && !/\(view\s*:/.test(x.html), `${label}: no internal template tag on the page`);
}
// listing agent on deal-2
p = await openTask('u-lagent', 't-2-commissions-lagent', 'deal-2');
ok(!/template commissions/.test(p.html), 'listing agent: no internal template tag');
ok(['commission_shown', 'broker_fee', 'total_commission'].every((k) => val(k) == null || money(val(k))), `listing agent: dollar boxes show currency (${['commission_shown', 'broker_fee', 'total_commission'].map(val).join(' | ')})`);

// a stored description that carries the literal tag (as if saved in the database) is not shown
p = await openTask('u-bagent', buyerTask, 'deal-1', (t) => ({ ...t, description: `${t.description} (view : template-commission-v1)` }));
ok(!/\(view\s*:/.test(p.html) && !/template-commission-v1/.test(p.html), 'a stored "(view : template-commission-v1)" in the description is not shown');

// other tasks keep their template line (the walkthrough uses "template lender_info")
{
  await api.signInDev('u-proc');
  const list = await api.listTasks('deal-1');
  const other = list.find((t) => t.kind === 'form' && t.templateCode && t.templateCode !== 'commissions');
  if (other) { const x = await openTask('u-proc', other.id); ok(new RegExp(`template ${other.templateCode}`).test(x.html), `another task (${other.templateCode}) still shows its template line`); }
}

// the Tasks list
{
  const { user, deal } = await who('u-proc', 'deal-1');
  const body = toText((await renderTasks({ api, user, deal, refresh() {}, go() {} })).body);
  ok(!/\(view\s*:\s*template-/.test(body), 'Tasks list: no literal view tag');
}

process.exit(fail ? 1 : 0);
