/* MF-137 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; tracker row 621): "send the portal invite every time a
 * file is opened for a user", including people who already have a portal account ("they want easy access to login and likely won't be able
 * to find the prior link or know the URL, so they should get an invite each time").
 * When Place Order opens a file, every buyer, seller, buyer agent, listing agent and agent TC on it with an email gets one email from
 * testportal@clatitle.com (rule 8):
 *   - no portal login yet: the account invite (create_portal_invite, or a fresh link on the invite already pending for that email),
 *     emailed through the existing invite send (gmail-send, from testportal@clatitle.com);
 *   - already has a login: "Your CLA Title portal link for <file>" (resend_portal_access, MF-113) through the outbox.
 * One email per person even when they hold two roles on the file (agent role first, like the invite). Never throws: each person's outcome
 * is returned so the confirmation can say who was emailed and who was not, and why. */
import { PORTAL_INVITE_ROLES, canInviteAgents, inviteKindForRole } from './agent-profile.js?v=202612080470';
import { autoSendInvite } from './invite-send.js?v=202612080470';

const nameOf = (c) => `${String((c && c.firstName) || '').trim()} ${String((c && c.lastName) || '').trim()}`.trim() || String((c && c.company) || '').trim() || 'Someone';
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const reason = (e) => String((e && e.message) || e || 'please try again').trim().replace(/[.\s]+$/, '');

/* the people to invite: one row per contact, agent role first */
export function openInvitePeople(participants = []) {
  const byContact = new Map();
  for (const p of participants || []) {
    if (!p || p.removed || !PORTAL_INVITE_ROLES.includes(p.role)) continue;
    const id = p.contactId || (p.contact && p.contact.id); if (!id) continue;
    const prev = byContact.get(id);
    if (!prev || (inviteKindForRole(p.role) === 'agent' && inviteKindForRole(prev.role) !== 'agent')) byContact.set(id, { contactId: id, role: p.role, contact: p.contact || {} });
  }
  return [...byContact.values()];
}

async function inviteOne(api, dealId, person) {
  const c = person.contact || {}; const name = nameOf(c); const email = String(c.email || '').trim();
  if (!emailRe.test(email)) return { name, sent: false, why: 'no email on the contact' };
  try {
    if (c.profileId) {
      const r = await api.resendPortalAccess({ dealId, contactId: person.contactId, role: person.role });
      return r.blocked ? { name, sent: false, why: r.blocked } : { name, sent: true, to: r.to || email, how: 'login' };
    }
    let r;
    try { r = await api.createPortalInvite({ dealId, contactId: person.contactId }); }
    catch (err) {
      if (!/pending invite/i.test(reason(err))) throw err;
      const pending = ((await api.listAgentInvites({ status: 'pending' })) || []).find((i) => String(i.email || '').trim().toLowerCase() === email.toLowerCase());
      if (!pending) throw err;
      r = await api.resendAgentInvite(pending.id);
    }
    const sendR = await autoSendInvite(api, 'agent', r.link);
    return sendR.sent ? { name, sent: true, to: sendR.to || email, how: 'invite' } : { name, sent: false, why: reason(sendR.error) };
  } catch (err) { return { name, sent: false, why: reason(err) }; }
}

/* invite everyone on a newly opened file; [] when this person may not invite (the database refuses them anyway) */
export async function inviteOnOpen(api, user, dealId, participants) {
  if (!api || !dealId || !canInviteAgents(user) || typeof api.resendPortalAccess !== 'function' || typeof api.createPortalInvite !== 'function') return [];
  const people = openInvitePeople(participants);
  return Promise.all(people.map((p) => inviteOne(api, dealId, p)));
}

/* one line for the confirmation */
export function openInviteSummary(results = []) {
  const sent = results.filter((r) => r.sent); const not = results.filter((r) => !r.sent);
  return {
    sent: sent.map((r) => `${r.name} (${r.to})`),
    notSent: not.map((r) => `${r.name}: ${r.why}`),
  };
}
