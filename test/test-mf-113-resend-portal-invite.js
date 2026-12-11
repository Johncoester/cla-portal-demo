/* MF-113 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146): File > Contacts shows "Resend portal invite" on newly
 * opened files too. Before, the button only showed for someone with NO portal login, so agents and repeat clients (who already have one)
 * had no button. Now they get "Resend portal invite", which emails them the file link from testportal@clatitle.com. Fake data only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { OWN_SENDER_TEMPLATES, senderIdFor } from '../supabase/functions/_shared/outbox-core.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const page = readFileSync(new URL('../js/pages/dealcontacts.js', import.meta.url), 'utf8');
ok(page.includes('canInviteToPortal(user, p.role) && p.contact.profileId && !p.removed && !p.overviewOnly') && page.includes('data-access-resend="${p.contactId}"'), 'a buyer, seller, agent or agent TC WITH a login gets Resend portal invite');
ok(page.includes('canInviteToPortal(user, p.role) && !p.contact.profileId && !p.removed'), 'someone with no login keeps Invite to portal / Resend portal invite (MF-081)');
ok(page.includes('api.resendPortalAccess({ dealId: deal.id, contactId, role })') && page.includes('Not sent: '), 'the dialog sends through resendPortalAccess and says plainly when it was not sent');
ok(OWN_SENDER_TEMPLATES.includes('portal_access') && senderIdFor({ template_key: 'portal_access', sender_profile_id: 'box' }, { processor_id: 'p' }) === 'box', 'outbox-send sends portal_access rows from the portal mailbox');
const sql = readFileSync(new URL('../supabase/migrations/20261211070000_mf113_portal_access_resend.sql', import.meta.url), 'utf8');
ok(/private\.can_invite_agents\(\)/.test(sql) && /private\.can_access_deal\(p_deal\)/.test(sql) && /'portal_access', 'portal_access'/.test(sql) && /testportal@clatitle\.com/.test(sql), 'the database checks the sender and the file, and names the portal mailbox');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const deal = await api.createDeal({ street: '113 Resend Way (FAKE)', city: 'Rockville', state: 'MD', zip: '20850' });
await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');
const r = await api.resendPortalAccess({ dealId: deal.id, contactId: 'c-bagent', role: 'Buyer Agent' });
ok(r.queued && r.from === 'testportal@clatitle.com' && /@/.test(r.to), 'a new file: the buyer agent who already has a login gets a portal invite from testportal@clatitle.com');
const ob = (await api.listOutbox()).filter((o) => o.templateKey === 'portal_access');
ok(ob.length === 1 && ob[0].subject.startsWith('Your CLA Title portal link for ') && ob[0].body.includes(`#/deals/${deal.id}`), 'one outbox email with the file link');
let msg = ''; try { await api.resendPortalAccess({ dealId: deal.id, contactId: 'c-bagent', role: 'Buyer Agent' }); } catch (e) { msg = e.message; }
ok(/just sent/.test(msg), 'a second press within a minute is refused in plain words');
await api.signInDev('u-bagent');
msg = ''; try { await api.resendPortalAccess({ dealId: 'deal-1', contactId: 'c-buyer' }); } catch (e) { msg = e.message; }
ok(/Only CLA staff/.test(msg), 'an agent cannot send portal invites');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('mf-113: all passed');
