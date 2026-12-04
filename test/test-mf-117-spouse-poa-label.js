/* MF-117 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51). Fake data only.
 * A seller's Spouse information asks "Is a Power of Attorney needed?" instead of "POA given". A buyer keeps "POA given".
 * The saved answer (spousePoaGiven in the form, poaGiven in the saved row) is unchanged. */
import { spouseSectionHtml, spousePayload, spousePoaLabel, render } from '../js/pages/spouse.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const row = (role, poaGiven = 'Yes') => ({ participantId: `p-${role}`, taskId: 't1', role, fullName: 'Sam Spouse', poaGiven });

ok(spousePoaLabel('Client-Seller') === 'Is a Power of Attorney needed?', 'seller label is the new wording');
ok(spousePoaLabel('Client-Buyer') === 'POA given', 'buyer label is unchanged');

const seller = toText(spouseSectionHtml(row('Client-Seller'), false));
ok(seller.includes('Is a Power of Attorney needed?') && !seller.includes('POA given'), 'seller Personal information: new label, old label gone');
ok(/name="spousePoaGiven"/.test(seller) && /<option selected>Yes<\/option>/.test(seller), 'seller: same field name and the saved Yes is still selected');
const buyer = toText(spouseSectionHtml(row('Client-Buyer'), false));
ok(buyer.includes('POA given') && !buyer.includes('Is a Power of Attorney needed?'), 'buyer Personal information keeps POA given');

// the Spouse tab on the file page
const tab = async (role) => toText((await render({ api: { getSpouse: async () => [row(role)] }, deal: { id: 'd1' }, user: {} })).body);
const sTab = await tab('Client-Seller'); const bTab = await tab('Client-Buyer');
ok(sTab.includes('Is a Power of Attorney needed?') && !sTab.includes('POA given'), 'seller on the Spouse tab: new label');
ok(bTab.includes('POA given') && !bTab.includes('Is a Power of Attorney needed?'), 'buyer on the Spouse tab: POA given');

// saving still sends poaGiven the same way
const fakeForm = { elements: { spousePoaGiven: { value: 'No' } } };
ok(spousePayload(fakeForm).poaGiven === 'No', 'the saved key is still poaGiven');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
