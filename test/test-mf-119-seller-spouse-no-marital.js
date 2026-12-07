/* MF-119 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51). Fake data only.
 * A seller's Spouse information no longer asks "Marital status". (MF-119B, rule 5: buyers stopped being asked too, so the buyer lines below now check that.) A value already saved for a seller's spouse is kept when the form is saved. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { spouseSectionHtml, spousePayload, spouseAsksMaritalStatus, render } from '../js/pages/spouse.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const row = (role, maritalStatus = 'Widowed') => ({ participantId: `p-${role}`, taskId: 't1', role, fullName: 'Sam Spouse', maritalStatus, poaGiven: 'No' });
const visibleLabel = (markup) => /<label>Marital status</.test(markup);

ok(spouseAsksMaritalStatus('Client-Seller') === false && spouseAsksMaritalStatus('Client-Buyer') === false, 'neither the seller nor the buyer is asked (MF-119B)');

const seller = toText(spouseSectionHtml(row('Client-Seller'), false));
ok(!visibleLabel(seller) && !seller.includes('Marital status'), 'seller Personal information: Spouse information has no Marital status');
ok(seller.includes('Full name') && seller.includes('Gender') && seller.includes('Date of birth') && seller.includes('Social Security number'), 'seller: the other spouse questions are all still there');
const buyer = toText(spouseSectionHtml(row('Client-Buyer'), false));
ok(!visibleLabel(buyer) && !buyer.includes('Marital status') && /<input type="hidden" name="spouseMaritalStatus" value="Widowed">/.test(buyer), 'buyer Personal information no longer asks spouse Marital status, the saved answer rides along (MF-119B)');

// the whole task form
const task = (role) => ({ id: 't1', templateCode: 'personal_info', assignedRole: role, canFill: true, fields: [], formData: { marital_status: 'Married' }, spouseRow: row(role), spouseStaff: false });
ok(!toText(intakeFormHtml(task('Client-Seller'), { page: true, state: 'MD' })).includes('<label>Marital status<select name="spouseMaritalStatus"'), 'seller task form: no spouse Marital status box');
ok(!toText(intakeFormHtml(task('Client-Buyer'), { page: true, state: 'MD' })).includes('<label>Marital status<select name="spouseMaritalStatus"'), 'buyer task form: no spouse Marital status box (MF-119B)');

// saving keeps what was already saved for a seller's spouse
document.body.innerHTML = toText(spouseSectionHtml(row('Client-Seller', 'Widowed'), false));
const form = { elements: new Proxy({}, { get: (_, n) => document.body.querySelector(`[name="${n}"]`) }) };
ok(spousePayload(form).maritalStatus === 'Widowed', 'seller: saving sends the old Marital status back unchanged, so it is not erased');
document.body.innerHTML = toText(spouseSectionHtml(row('Client-Seller', ''), false));
ok(spousePayload(form).maritalStatus === '', 'seller: a spouse with none saved still saves a blank');

// the Spouse tab on the file page
const tab = async (r) => toText((await render({ api: { getSpouse: async () => [r] }, deal: { id: 'd1' }, user: {} })).body);
const sTab = await tab(row('Client-Seller')); const bTab = await tab(row('Client-Buyer'));
ok(!sTab.includes('<label>Marital status') && /<input type="hidden" name="maritalStatus" value="Widowed">/.test(sTab), 'seller on the Spouse tab: no Marital status box, saved value carried');
ok(!bTab.includes('<label>Marital status') && /<input type="hidden" name="maritalStatus" value="Widowed">/.test(bTab), 'buyer on the Spouse tab: no Marital status box, saved value carried (MF-119B)');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
