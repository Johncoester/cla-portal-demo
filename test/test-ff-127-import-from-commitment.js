/* FF-127 (Francis, Dec 15 2026 3:02 PM ET; confirmed 3:59 PM ET; Gmail 1a27b4c94f1deed0, 1a27b80ab8c2ed9a). Fake data only.
 * Payoffs > Recording Info > "Import From Commitment" reads the file's Deed of Trust requirements (Title, Schedule B-I) and fills the BLANK Recording Info boxes.
 * 0 Deeds of Trust: a plain message. 1: filled. More than 1: a dropdown "original mortgagee - $amount", filled when one is picked.
 * Typed values are never overwritten. Cert of Title # and Doc # are left alone. Nothing saves until the user presses Save payoff. Nothing is read on page load. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import * as IMP from '../js/data/payoff-commitment-import.js';
import { payoffsView } from '../js/pages/dealpayoffs.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
// linkedom has no form.elements; the page reads boxes by name the way a browser does
const withElements = (root) => root.querySelectorAll('form').forEach((f) => Object.defineProperty(f, 'elements', { configurable: true, get() { return new Proxy({}, { get: (_, n) => (typeof n === 'string' ? f.querySelector('[name="' + n + '"]') : undefined) }); } }));
globalThis.location = { hash: '#/deals/x/accounting', reload() {} };
globalThis.confirm = () => true;
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const choose = (sel, i) => { [...sel.options].forEach((o, n) => { if (n === i) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); };   // linkedom's select.value has no setter
const tick = () => new Promise((r) => setTimeout(r, 25));

// 1. The pure rules
const dotA = { id: 'a', dotLender: 'First Example Bank (fake)', dotTrustee: 'Trustee One (fake)', dotAmount: 240000, dotDate: '2016-08-12', dotRecordedDate: '2016-09-01', dotInstrumentNumber: '2016-0001', dotBook: '55501', dotPage: '115' };
const dotB = { id: 'b', dotLender: 'Second Example Credit Union (fake)', dotAmount: 35000.5 };
ok(IMP.dotLabel(dotA) === 'First Example Bank (fake) \u2014 $240,000.00', 'the label is the original mortgagee, a dash and the amount');
ok(IMP.dotLabel({ id: 'z' }) === 'Lender not entered \u2014 amount not entered', 'a requirement with nothing typed still gets a readable label');
const ch = IMP.dotChoices([dotA, { ...dotA, id: 'a2' }, dotB]);
ok(ch.length === 3 && ch[0].label.endsWith('(Deed of Trust 1)') && ch[1].label.endsWith('(Deed of Trust 2)') && ch[2].label === 'Second Example Credit Union (fake) \u2014 $35,000.50', 'two Deeds of Trust with the same lender and amount are told apart; others keep the plain label');
const fillAll = IMP.recordingFill(dotA, {});
ok(JSON.stringify(Object.keys(fillAll)) === JSON.stringify(['originalMortgagee', 'originalTrustee', 'originalAmount', 'dotDate', 'dateRecorded', 'instrument', 'book', 'page']), 'all eight mapped boxes fill, in order');
ok(fillAll.originalMortgagee === 'First Example Bank (fake)' && fillAll.originalTrustee === 'Trustee One (fake)' && fillAll.originalAmount === 240000 && fillAll.dotDate === '2016-08-12' && fillAll.dateRecorded === '2016-09-01' && fillAll.instrument === '2016-0001' && fillAll.book === '55501' && fillAll.page === '115', 'each requirement field lands in its own box');
ok(!('certOfTitle' in fillAll) && !('docNo' in fillAll), 'Cert of Title # and Doc # are never filled');
const keep = IMP.recordingFill(dotA, { originalMortgagee: 'Typed Bank', book: '  ', page: '9' });
ok(!('originalMortgagee' in keep) && !('page' in keep) && keep.book === '55501', 'a typed box is never overwritten; a box with only spaces counts as blank');
ok(IMP.skippedCount(dotA, { originalMortgagee: 'Typed Bank', page: '9' }) === 2, 'the number of boxes left as typed is counted');
ok(Object.keys(IMP.recordingFill(dotB, {})).join() === 'originalMortgagee,originalAmount', 'a requirement with only a lender and an amount fills only those two boxes');
const long = IMP.recordingFill({ dotLender: 'L'.repeat(90), dotBook: ' ' + 'B'.repeat(70) }, {});
ok(long.originalMortgagee.length === 60 && long.book.length === 60 && long.book[0] === 'B', 'text is trimmed and cut to the 60-character limit of a Recording Info box');
ok(Object.keys(IMP.recordingFill({ dotAmount: 'abc' }, {})).length === 0, 'an amount that is not a number is skipped, not filled');
const row = IMP.dotFromRow({ id: 'r', dot_lender: 'Snake Bank', dot_amount: '120000.00', dot_recorded_date: '2020-01-02', dot_instrument_number: 'I-1', dot_book: '1', dot_page: '2', dot_trustee: 'T', dot_date: '2019-12-31' });
ok(row.dotLender === 'Snake Bank' && row.dotAmount === '120000.00' && row.dotRecordedDate === '2020-01-02' && row.dotInstrumentNumber === 'I-1' && IMP.recordingFill(row, {}).originalAmount === 120000, 'a Supabase row (snake_case) reads the same as a mock row');
ok(IMP.fillMessage(0, 0, 'x').includes('no recording details') && IMP.fillMessage(0, 3, 'x').includes('already have a value') && /Filled 1 box from X\. /.test(IMP.fillMessage(1, 0, 'X')) && IMP.fillMessage(5, 2, 'X').includes('2 already had a value'), 'the messages say what happened in plain words');

// 2. The adapters (mock here; the Supabase adapter has the same method, checked below)
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true, title: true } });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '27 Commitment Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
const deal2 = await api.createDeal({ street: '28 Commitment Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
const deal0 = await api.createDeal({ street: '29 Commitment Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
const addDot = (d, fields) => api.addTitleItem(d.id, { kind: 'requirement', templateKey: 'dot_release', fields });
await addDot(deal, { dotLender: dotA.dotLender, dotTrustee: dotA.dotTrustee, dotAmount: 240000, dotDate: '2016-08-12', dotRecordedDate: '2016-09-01', dotInstrumentNumber: '2016-0001', dotBook: '55501', dotPage: '115' });
await addDot(deal, { dotLender: dotB.dotLender, dotAmount: 35000.5, dotBook: '60001' });
await addDot(deal2, { dotLender: 'Only Example Bank (fake)', dotTrustee: 'Only Trustee (fake)', dotAmount: 150000 });
await api.addTitleItem(deal.id, { kind: 'requirement', templateKey: 'tax' });   // another requirement: not a Deed of Trust, never listed
const list = await api.listDotRequirements(deal.id);
ok(list.length === 2 && list[0].dotLender === dotA.dotLender && list[1].dotLender === dotB.dotLender && list.every((z) => z.dotBook !== undefined), 'the Deeds of Trust on the file come back in commitment order (the tax requirement is left out)');
ok((await api.listDotRequirements(deal0.id)).length === 0, 'a file with no Deed of Trust requirement returns none');
ok((await api.listDotRequirements(deal2.id)).length === 1, 'another file does not see this file\'s Deeds of Trust');
for (const [id, who] of [['u-sp', 'Sales Person'], ['u-tc', 'Transaction Coordinator'], ['u-buyer', 'a buyer'], ['u-bagent', 'an agent']]) {
  await api.signInDev(id); let blocked = false; try { await api.listDotRequirements(deal.id); } catch (e) { blocked = true; }
  ok(blocked, who + ' cannot use the import (it needs the right to edit payoffs)');
}
for (const id of ['u-proc', 'u-preproc', 'u-admin', 'u-adam']) { await api.signInDev(id); let n = -1; try { n = (await api.listDotRequirements(deal.id)).length; } catch (e) { n = e.message; } ok(n === 2, id + ' can read the Deeds of Trust for the import (' + n + ')'); }
const sb = readFileSync(new URL('../js/data/supabase-payoffs.js', import.meta.url), 'utf8');
ok(/async listDotRequirements\(dealId\) \{ await editor\(dealId\);/.test(sb) && /from\('title_items'\)\.select\('id,position,status,dot_lender,dot_trustee,dot_amount,dot_date,dot_recorded_date,dot_instrument_number,dot_book,dot_page'\)/.test(sb) && sb.includes("eq('template_key', 'dot_release')") && sb.includes("is('deleted_at', null)"), 'the Supabase adapter has the same method: editors only, one read of title_items, only dot_release rows that are not deleted');

// 3. The page: the button, the dropdown and the fill
await api.signInDev('u-proc');
const mkPage = async (d, user) => {
  const acc = {}; const q = new URLSearchParams('v=payoffs&p=1');
  let P = await api.listPayoffs(d.id);
  if (!P.payoffs.length) await api.savePayoff(d.id, { position: 1, lender: { name: 'Payoff Example Bank (fake)' }, loanNumber: '000111', isMortgage: true });
  const v = await payoffsView(api, d, acc, q, '#/deals/' + d.id + '/accounting', user || {});
  document.body.innerHTML = toText(v.body); withElements(document.body); v.mount(document.body, { refresh() {} }); return document.body;
};
const calls = []; const origList = api.listDotRequirements.bind(api); api.listDotRequirements = async (...a) => { calls.push(a[0]); return origList(...a); };
let root = await mkPage(deal);
ok(calls.length === 0, 'opening the Payoffs page reads no Deeds of Trust (nothing extra on page load)');
const btn = root.querySelector('[data-po-import]'); const f = root.querySelector('[data-po-form]'); const rec = (k) => f.elements['rec_' + k];
ok(!!btn && !btn.disabled && btn.textContent.trim() === 'Import From Commitment', 'a Processor sees an enabled Import From Commitment button');
ok(!!root.querySelector('[data-po-import-msg][hidden]') && !!root.querySelector('[data-po-import-pick][hidden]'), 'the message and the dropdown start hidden');
rec('book').value = '777';   // typed by the user
btn.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })); await tick(); await tick();
ok(calls.length === 1 && calls[0] === deal.id, 'the click reads the file\'s Deeds of Trust once');
const pick = root.querySelector('[data-po-import-pick]');
ok(!pick.hidden && pick.options.length === 3 && pick.options[0].value === '' && pick.options[1].textContent === 'First Example Bank (fake) \u2014 $240,000.00' && pick.options[2].textContent === 'Second Example Credit Union (fake) \u2014 $35,000.50', 'two Deeds of Trust: a dropdown appears, one line each "mortgagee \u2014 $amount"');
ok(rec('originalMortgagee').value === '', 'nothing is filled until one is picked');
choose(pick, 1); pick.dispatchEvent(new window.Event('change', { bubbles: true })); await tick();
ok(rec('originalMortgagee').value === 'First Example Bank (fake)' && rec('originalTrustee').value === 'Trustee One (fake)' && rec('originalAmount').value === '$240,000.00' && rec('dotDate').value === '2016-08-12' && rec('dateRecorded').value === '2016-09-01' && rec('instrument').value === '2016-0001' && rec('page').value === '115', 'picking one fills the blank Recording Info boxes');
ok(rec('book').value === '777', 'the Book the user typed is left alone');
ok(rec('certOfTitle').value === '' && rec('docNo').value === '', 'Cert of Title # and Doc # stay blank');
ok(root.querySelector('[data-po-form] [name=loanNumber]').value === '000111' && root.querySelector('[name=lienHolder]').value === '' && root.querySelector('[name=trustee]').value === '', 'Payoff Info (loan #, lien holder, trustee) is not touched');
const msg = root.querySelector('[data-po-import-msg]');
ok(!msg.hidden && msg.textContent.includes('Filled 7 boxes from First Example Bank (fake)') && msg.textContent.includes('1 already had a value') && msg.textContent.includes('Save payoff') && pick.hidden, 'a plain sentence says what was filled, what was left as typed, and to press Save payoff');
ok(((await api.listPayoffs(deal.id)).payoffs[0].recording || {}).originalMortgagee === undefined, 'nothing is saved by the import itself');
// pick the other one now: boxes are already filled, so only blanks could change
btn.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })); await tick(); await tick();
choose(pick, 2); pick.dispatchEvent(new window.Event('change', { bubbles: true })); await tick();
ok(rec('originalMortgagee').value === 'First Example Bank (fake)' && rec('originalAmount').value === '$240,000.00', 'a second import never overwrites boxes that already have a value');
ok(msg.textContent.includes('Nothing was filled'), 'and says so');
// save: the filled values go through the existing Save payoff
f.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
const saved = (await api.listPayoffs(deal.id)).payoffs[0].recording || {};
ok(saved.originalMortgagee === 'First Example Bank (fake)' && saved.originalAmount === 240000 && saved.book === '777' && saved.dateRecorded === '2016-09-01', 'Save payoff keeps the imported values through the normal save');

root = await mkPage(deal2);
root.querySelector('[data-po-import]').dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })); await tick(); await tick();
const f2 = root.querySelector('[data-po-form]');
ok(root.querySelector('[data-po-import-pick]').hidden && f2.elements.rec_originalMortgagee.value === 'Only Example Bank (fake)' && f2.elements.rec_originalTrustee.value === 'Only Trustee (fake)' && f2.elements.rec_originalAmount.value === '$150,000.00', 'one Deed of Trust: no dropdown, filled straight away');

root = await mkPage(deal0);
root.querySelector('[data-po-import]').dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })); await tick(); await tick();
const m0 = root.querySelector('[data-po-import-msg]');
ok(m0.textContent === 'No Deed of Trust requirement on this title commitment yet.' && !m0.hidden && root.querySelector('[data-po-import-pick]').hidden, 'no Deed of Trust: the plain message, no dropdown');

// a read-only viewer (Sales / TC: listPayoffs says canEdit false) does not get the button (rule 13: no button that does nothing)
const roApi = Object.create(api); roApi.listPayoffs = async (id) => ({ ...(await api.listPayoffs(id)), canEdit: false });
const ro = await payoffsView(roApi, deal, {}, new URLSearchParams('v=payoffs&p=1'), '#/x', {});
const roText = toText(ro.body);
ok(roText.includes('data-po-form') && !roText.includes('data-po-import'), 'a read-only viewer sees the Recording Info boxes but no Import From Commitment button');
const src = readFileSync(new URL('../js/pages/dealpayoffs.js', import.meta.url), 'utf8');
ok(!src.includes('Not in the test portal.">Import From Commitment'), 'the old greyed-out button is gone');
ok(!/listDotRequirements/.test(src.slice(0, src.indexOf('function mountPayoffs'))), 'the page view does not call the import read; only the click handler does');

console.log(fail ? fail + ' failed' : 'ff-127 import from commitment passed');
if (fail) process.exit(1);
