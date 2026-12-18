/* NG-7 (Nathaly Guerrero, Processor; SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
 * My Tasks > Personal information (seller questionnaire): "Subject to ground rent?" and "Subject to front foot benefit?" show a small "If applicable" note
 * beside the label, so sellers outside Maryland are not confused. Both stay optional. The same note shows on the read-only answers and on
 * Tasks > Intake by person. Display only; fake data only. */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { render as intakeByPerson } from '../js/pages/dealintake.js';
import { validateForm } from '../js/data/templates.js';
import { toText } from '../js/ui.js';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const dom = (h) => parseHTML('<!doctype html><html><body>' + toText(h) + '</body></html>').document;
const KEYS = ['ground_rent', 'front_foot'];
const noteIn = (el) => !!el && [...el.querySelectorAll('span.small[data-if-applicable]')].some((s) => s.textContent.trim() === 'If applicable' && s.classList.contains('muted'));
const formLabel = (d, k) => { const box = d.querySelector('.fld[data-k="' + k + '"]'); return box ? (box.matches('label') ? box : box.querySelector('label')) : null; };
const answerDt = (d, label) => [...d.querySelectorAll('dl.answers dt')].find((dt) => dt.textContent.trim().startsWith(label));

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
// a Florida file: the seller there is the one most likely to be confused by ground rent / front foot benefit
const deal = await api.createDeal({ street: '9 Palm Ave', city: 'Tampa', state: 'FL', zip: '33602', processorId: 'u-proc', preprocessorUserId: 'u-preproc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
const taskOf = async (who, code, role) => { await api.signInDev(who); return (await api.listTasks(deal.id)).find((t) => t.templateCode === code && t.assignedRole === role); };

// ---- seller fills Personal information ----
const sellerTask = await taskOf('u-seller', 'personal_info', 'Client-Seller');
ok(!!sellerTask, 'the seller has a Personal information task');
await api.signInDev('u-seller');
const opened = await api.getTask(sellerTask.id);
for (const k of KEYS) {
  const f = opened.fields.find((x) => x.k === k);
  ok(!!f, 'seller Personal information includes ' + k);
  ok(f && !f.req, k + ' stays optional (Nathaly: ground rent and front foot benefit stay optional)');
}
const d = dom(intakeFormHtml(opened, { page: true, state: 'FL' }));
for (const [k, label] of [['ground_rent', 'Subject to ground rent?'], ['front_foot', 'Subject to front foot benefit?']]) {
  const lab = formLabel(d, k);
  ok(!!lab && lab.textContent.includes(label), 'seller form shows "' + label + '"');
  ok(noteIn(lab), 'seller form: "' + label + '" has the small "If applicable" note beside it');
  ok(!!lab && !lab.querySelector('span.req'), 'seller form: "' + label + '" has no required asterisk');
}
// no other question gets the note
const others = [...d.querySelectorAll('[data-if-applicable]')].filter((s) => !KEYS.some((k) => s.closest('[data-k="' + k + '"]')));
ok(others.length === 0, 'only ground rent and front foot benefit get the note (' + others.length + ' elsewhere)');
// blank answers are accepted when marking complete is checked for these two fields
const errs = validateForm(opened.fields.filter((f) => KEYS.includes(f.k)), { ground_rent: '', front_foot: '' }, true).errors || [];
ok(!errs.some((e) => KEYS.includes(e.k)), 'leaving ground rent and front foot benefit blank is not an error');

// ---- buyer Personal information: no ground rent / front foot benefit, no note ----
const buyerTask = await taskOf('u-buyer', 'personal_info', 'Client-Buyer');
if (buyerTask) {
  await api.signInDev('u-buyer');
  const b = dom(intakeFormHtml(await api.getTask(buyerTask.id), { page: true, state: 'FL' }));
  ok(!b.querySelector('[data-if-applicable]'), 'buyer Personal information does not show the note (those questions are seller-only)');
}

// ---- staff edits the seller's section on the Tasks tab (same form renderer) ----
await api.signInDev('u-proc');
const staffView = await api.getTask(sellerTask.id);
if (staffView.canFill) {
  const s = dom(intakeFormHtml(staffView, { state: 'FL' }));
  for (const k of KEYS) ok(noteIn(formLabel(s, k)), 'processor editing the seller section: ' + k + ' has the "If applicable" note');
} else {
  ok(false, 'processor can open the seller section for editing (canFill)');
}

// ---- read-only answers (completed task) ----
await api.signInDev('u-seller');
const answers = { ground_rent: 'No', front_foot: 'No' };
await api.saveTaskForm(sellerTask.id, answers);
await api.signInDev('u-proc');
const saved = await api.getTask(sellerTask.id);
const ro = dom(intakeFormHtml({ ...saved, canFill: false }, { page: true, state: 'FL' }));
for (const label of ['Subject to ground rent?', 'Subject to front foot benefit?']) ok(noteIn(answerDt(ro, label)), 'read-only answers: "' + label + '" has the "If applicable" note');

// ---- Tasks > Intake by person (processor) ----
const page = await intakeByPerson({ api, deal: await api.getDeal(deal.id) });
const p = dom(page.body);
for (const label of ['Subject to ground rent?', 'Subject to front foot benefit?']) ok(noteIn(answerDt(p, label)), 'Intake by person: "' + label + '" has the "If applicable" note');

console.log(fail ? fail + ' failed' : 'ng7 if applicable passed');
process.exit(fail ? 1 : 0);
