/* MF-119B (Matt Landsberg, Dec 4 2026, 7:16 PM ET, Gmail 1a2438fa9dec22f2: "both buyers and sellers"). Fake data only.
 * A buyer's Spouse information no longer asks "Marital status", the same as a seller's (MF-119, PR 538).
 * A value already saved for a spouse is kept when the form is saved. The person's own Marital status (Personal information) is unchanged. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { spouseSectionHtml, spousePayload, spouseAsksMaritalStatus, spouseSectionHidden, render } from '../js/pages/spouse.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const row = (role, maritalStatus = 'Widowed', id = `p-${role}`) => ({ participantId: id, taskId: `t-${id}`, role, fullName: 'Sam Spouse', maritalStatus, poaGiven: 'No' });
const asksBox = (markup) => /<label>Marital status</.test(markup) || markup.includes('name="spouseMaritalStatus"><option') ;

ok(spouseAsksMaritalStatus('Client-Seller') === false && spouseAsksMaritalStatus('Client-Buyer') === false, 'neither a seller nor a buyer spouse is asked Marital status');

for (const role of ['Client-Buyer', 'Client-Seller']) {
  const m = toText(spouseSectionHtml(row(role), false));
  ok(!m.includes('Marital status') && !asksBox(m), `${role} Personal information: Spouse information has no Marital status`);
  ok(m.includes('Full name') && m.includes('Gender') && m.includes('Date of birth') && m.includes('Social Security number') , `${role}: the other spouse questions are all still there`);
}
ok(toText(spouseSectionHtml(row('Client-Buyer'), false)).includes('POA given'), 'buyer keeps the POA given wording (MF-117 is sellers only)');

// the whole task form, for both buyers on a file
const task = (role, id) => ({ id: `t-${id}`, templateCode: 'personal_info', assignedRole: role, canFill: true, fields: [{ k: 'marital_status', label: 'Marital status', type: 'select', req: true, opts: ['Single', 'Married', 'Divorced', 'Widowed'] }], formData: { marital_status: 'Married' }, spouseRow: row(role, 'Widowed', id), spouseStaff: false });
for (const id of ['buyer-1', 'buyer-2']) {
  const html = toText(intakeFormHtml(task('Client-Buyer', id), { page: true, state: 'MD' }));
  ok(html.includes('Spouse information') && !html.includes('name="spouseMaritalStatus"><option') && /<input type="hidden" name="spouseMaritalStatus" value="Widowed">/.test(html), `${id} task form: no spouse Marital status box, the saved value rides along`);
  ok(/name="marital_status"/.test(html) && html.includes('<option selected>Married</option>'), `${id} task form: the person's own Marital status question is unchanged`);
}
ok(spouseSectionHidden('Single') === true && spouseSectionHidden('Married') === false, 'Spouse information still hides when the person is Single (MF-098)');

// saving keeps what was already saved
document.body.innerHTML = toText(spouseSectionHtml(row('Client-Buyer', 'Widowed'), false));
const form = { elements: new Proxy({}, { get: (_, n) => document.body.querySelector(`[name="${n}"]`) }) };
ok(spousePayload(form).maritalStatus === 'Widowed', 'buyer: saving sends the old Marital status back unchanged, so it is not erased');
document.body.innerHTML = toText(spouseSectionHtml(row('Client-Buyer', ''), false));
ok(spousePayload(form).maritalStatus === '', 'buyer: a spouse with none saved still saves a blank');

// the Spouse tab on the file page, with two buyers and a seller
const rows = [row('Client-Buyer', 'Widowed', 'b1'), row('Client-Buyer', '', 'b2'), row('Client-Seller', 'Married', 's1')];
const tab = toText((await render({ api: { getSpouse: async () => rows }, deal: { id: 'd1' }, user: {} })).body);
ok(!tab.includes('<label>Marital status') && !/name="maritalStatus"><option/.test(tab), 'Spouse tab: no Marital status box for either buyer or the seller');
ok((tab.match(/<input type="hidden" name="maritalStatus"/g) || []).length === 3 && /<input type="hidden" name="maritalStatus" value="Widowed">/.test(tab), 'Spouse tab: each spouse carries the saved value (or blank) so saving does not erase it');
ok(tab.includes('Buyer spouse') && tab.includes('Seller spouse'), 'Spouse tab: buyer and seller cards are still labelled');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
