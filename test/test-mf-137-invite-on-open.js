/* MF-137 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146): every time a file is opened (Place Order), each buyer,
 * seller, agent and agent TC on it with an email gets a portal invite from testportal@clatitle.com, including people who already have a login.
 * Mock data; sendInviteEmail is a fake, nothing is sent. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { inviteOnOpen, openInvitePeople, openInviteSummary } from '../js/data/open-invites.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const people = openInvitePeople([
  { role: 'Client-Buyer', contactId: 'a', contact: { id: 'a' } }, { role: 'Buyer Agent', contactId: 'a', contact: { id: 'a' } },
  { role: 'Lender', contactId: 'l', contact: { id: 'l' } }, { role: 'Processor', contactId: 'p', contact: { id: 'p' } },
  { role: 'Listing Agent TC', contactId: 't', contact: { id: 't' } }, { role: 'Client-Seller', contactId: 's', contact: { id: 's' }, removed: true },
]);
ok(people.length === 2 && people[0].role === 'Buyer Agent' && people.some((p) => p.contactId === 't'), 'one invite per person (agent role first); lenders, staff and removed people are left out');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const me = await api.getSession();
const sends = [];
api.sendInviteEmail = async ({ kind, token }) => { sends.push({ kind, token }); return { sent: true, to: 'new.buyer137@example.test', from: 'testportal@clatitle.com' }; };
const deal = await api.createDeal({ street: '137 Invite Ave (FAKE)', city: 'Rockville', state: 'MD', zip: '20850' });
await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');                       // already has a login
const nb = await api.createContact({ firstName: 'Nia', lastName: 'Newbuyer', email: 'new.buyer137@example.test', phone: '', company: '', contactType: 'buyer_seller' });
await api.addParticipant(deal.id, nb.id, 'Client-Buyer');                             // no login yet
const noMail = await api.createContact({ firstName: 'Ned', lastName: 'Nomail', email: '', phone: '', company: '', contactType: 'buyer_seller' });
await api.addParticipant(deal.id, noMail.id, 'Client-Seller');
const fresh = await api.getDeal(deal.id);
const res = await inviteOnOpen(api, me, deal.id, fresh.participants);
const sum = openInviteSummary(res);
ok(res.length === 3, 'agent, new buyer and the seller with no email are all considered');
ok(res.some((r) => r.sent && r.how === 'login') && (await api.listOutbox()).some((o) => o.templateKey === 'portal_access' && o.dealId === deal.id), 'the agent who already has a login gets the file link (MF-113 portal invite)');
ok(res.some((r) => r.sent && r.how === 'invite') && sends.length === 1 && sends[0].kind === 'agent', 'the new buyer gets the account invite, emailed through the invite send');
ok(sum.notSent.length === 1 && /Ned Nomail: no email on the contact/.test(sum.notSent[0]), 'someone with no email is listed as not invited, with why');
// a second file for the same new buyer: the pending invite gets a fresh link and is emailed again ("an invite each time")
const deal2 = await api.createDeal({ street: '138 Invite Ave (FAKE)', city: 'Rockville', state: 'MD', zip: '20850' });
await api.addParticipant(deal2.id, nb.id, 'Client-Buyer');
const res2 = await inviteOnOpen(api, me, deal2.id, (await api.getDeal(deal2.id)).participants);
ok(res2.length === 1 && res2[0].sent && sends.length === 2, 'the same person on another new file is invited again');
await api.signInDev('u-bagent');
ok((await inviteOnOpen(api, await api.getSession(), deal.id, fresh.participants)).length === 0, 'someone who may not invite sends nothing');

const page = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(page.includes('inviteOnOpen(api, user, deal.id') && page.indexOf('inviteOnOpen(api, user') > page.indexOf('api.addParticipant(deal.id, contactId, role') && page.includes('if (!asDraft)'), 'Place Order invites after the people are on the file, and not for a draft');
ok(!page.includes('No emails, texts or invites are sent') && page.includes('gets a portal invite from testportal@clatitle.com'), 'Place Order no longer says no invites are sent');
const dealPage = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
ok(dealPage.includes('data-placed-invites') && dealPage.includes('Not invited: '), 'the confirmation lists who was invited and who was not');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('mf-137: all passed');
