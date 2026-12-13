// AGENT INVITE + ACCOUNT SETUP + "Your agent" card, mock adapter (John, Nov 4). FAKE DATA ONLY. Mirrored by migration 41 (SQL).
//  d.agentInvites  [{id, token, contactId, dealId, firstName, lastName, email, status: pending|accepted|revoked, expiresAt, resentCount, createdBy, createdAt,
//                    acceptedAt, acceptedProfileId, revokedAt, revokedBy}]   (no deletes: Revoke retires the row; Resend swaps the token)
//  d.agentProfiles {profileId: {cellPhone, officePhone, brokerage, licenseNumber, street, city, state, zip, otherContact, photo (data URL), photoShape, updatedAt}}
//  d.agentBirthMD  {profileId: 'MM-DD'}  (month / day only; kept apart like d.agentBirthdates, the existing optional birthdate it reuses)
// NOTHING IS SENT. createAgentInvite / resendAgentInvite return the one-time link path; the page shows it for staff to copy.
import { canInviteAgents, PORTAL_INVITE_ROLES, inviteKindForRole, inviteStatus, INVITE_DAYS, cleanAgentProfile, monthDayFromBirthdate, initialsAvatar, cardOf } from './agent-profile.js?v=202612080470';
import { isClient, isAgent, isOutside, sideOf } from './constants.js?v=202612080470';
import { cleanWireDefault } from './wire-default.js?v=202612080540';
import { canEditAgentProfiles, cleanAdminAgentPatch, AGENT_EDIT_DENIED, AGENT_EDIT_NOT_FOUND, AGENT_FILE_ROLES } from './agent-profile-admin.js?v=202612080470';
const rnd = () => { const a = new Uint8Array(16); (globalThis.crypto || { getRandomValues: (x) => x.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); };
const plusDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString();
const fromNow = (n) => new Date(Date.now() + n * 864e5).toISOString();
// demo data (fake, lazily added once): Bianca + Larry accepted (placeholder initials avatars).
// Lena stays pending (7 days from now) and Evan stays expired (1 day ago). A fixed calendar date was going stale.
export function ensureAgentInvites(d) {
  if (Array.isArray(d.agentInvites)) return d;
  d.agentInvites = []; d.agentProfiles = d.agentProfiles || {}; d.agentBirthMD = d.agentBirthMD || {};
  const base = { resentCount: 0, createdBy: 'u-proc', dealId: null, revokedAt: null, revokedBy: null };
  const acc = (id, pid, cid, dealId, extra) => { const p = d.profiles.find((x) => x.id === pid); if (!p) return;
    d.agentInvites.push({ ...base, id, token: 'demo-used-' + id, contactId: cid, dealId, firstName: p.firstName, lastName: p.lastName, email: p.email, status: 'accepted', createdAt: '2026-10-20T14:00:00Z', expiresAt: '2026-11-03T14:00:00Z', acceptedAt: '2026-10-21T16:30:00Z', acceptedProfileId: pid });
    d.agentProfiles[pid] = { cellPhone: p.phone, officePhone: '', brokerage: '', licenseNumber: '', street: '', city: '', state: '', zip: '', otherContact: '', photo: null, photoShape: 'circle', updatedAt: '2026-10-21T16:30:00Z', ...extra }; };
  acc('ai-1', 'u-bagent', 'c-bagent', 'deal-1', { brokerage: 'Harbor Realty (fake)', licenseNumber: 'FAKE-MD-0505', officePhone: '410-555-0150', city: 'Annapolis', state: 'MD', photo: initialsAvatar('Bianca', 'Buyer-Agent', '#89cff0'), photoShape: 'circle' });
  acc('ai-2', 'u-lagent', 'c-lagent', 'deal-1', { brokerage: 'Oak Street Realty (fake)', licenseNumber: 'FAKE-MD-0606', city: 'Rockville', state: 'MD', photo: initialsAvatar('Larry', 'Listing-Agent', '#bfe6f8'), photoShape: 'square' });
  const lena = d.contacts.find((c) => c.id === 'c-lena');
  if (lena) d.agentInvites.push({ ...base, id: 'ai-3', token: 'demo-lena-pending-0001', contactId: 'c-lena', dealId: 'deal-4', firstName: lena.firstName, lastName: lena.lastName, email: lena.email, status: 'pending', createdAt: '2026-11-03T15:00:00Z', expiresAt: fromNow(7), acceptedAt: null, acceptedProfileId: null });
  d.agentInvites.push({ ...base, id: 'ai-4', token: 'demo-expired-0001', contactId: null, firstName: 'Evan', lastName: 'Example', email: 'evan.example@example.test', status: 'pending', createdAt: '2026-10-01T15:00:00Z', expiresAt: fromNow(-1), acceptedAt: null, acceptedProfileId: null });
  return d;
}
export function agentInvitePart(x) {
  const { load, save, nid, needUser, fail, prof, contactOf, dealsFor, clone, now, sess, SESSION_KEY, log } = x;
  const db = () => ensureAgentInvites(load());
  const needInviter = () => { const u = needUser(); if (!canInviteAgents(u)) fail('Only CLA staff (Processor, Preprocessor, Sales Person, Sales Team, Transaction Coordinator, Admin, or Super admin) can invite people to the portal.'); return u; };
  const linkOf = (inv) => '#/agent-invite/' + inv.token;
  const row = (inv, withLink) => { const st = inviteStatus(inv, now()); return { id: inv.id, contactId: inv.contactId, dealId: inv.dealId, fileNumber: ((db().deals.find((z) => z.id === inv.dealId) || {}).fileNumber) || '',
    firstName: inv.firstName, lastName: inv.lastName, email: inv.email, status: st, createdAt: inv.createdAt, createdByName: x.nameOf(inv.createdBy), expiresAt: inv.expiresAt, acceptedAt: inv.acceptedAt,
    revokedAt: inv.revokedAt, resentCount: inv.resentCount || 0, inviteKind: inv.inviteKind || 'agent', sentAt: inv.sentAt || null, sentTo: inv.sentTo || '', sendCount: inv.sendCount || 0, sendError: inv.sendError || '', ...(withLink && st === 'pending' ? { link: linkOf(inv) } : {}) }; };
  const tcScope = () => true;   // every CLA staff inviter (including a Transaction Coordinator) sees every invite
  const byToken = (t) => db().agentInvites.find((i) => i.token && i.token === String(t || ''));
  const mdOf = (pid) => { const d = db(); const v = d.agentBirthMD[pid]; if (v) { const [m, dd] = v.split('-').map(Number); return { birthMonth: m, birthDay: dd }; } return monthDayFromBirthdate((d.agentBirthdates || {})[pid]); };
  // MF-130: a real estate agent = an outside login whose contact is a realtor, or who already has an agent profile (mirrors private.is_agent_for_wire_default)
  const wireAgent = (u) => { if (!u || !isOutside(u.role) || u.status !== 'active') return false; const c = contactOf(u.id); return !!db().agentProfiles[u.id] || !!(c && c.contactType === 'realtor'); };
  const fullProfile = (pid) => { const d = db(); const p = prof(pid); const a = d.agentProfiles[pid]; if (!p || !a) return null;
    return { profileId: pid, firstName: p.firstName, lastName: p.lastName, email: p.email, ...clone(a), ...mdOf(pid) }; };
  // JC-AGENT-EDIT-1: who an Admin may edit (mirrors private.admin_agent_target): an active outside login who is a real estate agent
  const agentEditTarget = (userId) => { const u = needUser(); if (!canEditAgentProfiles(u)) fail(AGENT_EDIT_DENIED); const d = db(); const p = prof(String(userId || ''));
    if (!p || p.status !== 'active' || !isOutside(p.role)) fail(AGENT_EDIT_NOT_FOUND);
    const c = contactOf(p.id); const onFile = !!c && d.participants.some((q) => q.contactId === c.id && AGENT_FILE_ROLES.includes(q.role));
    if (!(d.agentProfiles[p.id] || (c && c.contactType === 'realtor') || onFile)) fail(AGENT_EDIT_NOT_FOUND);
    return p.id; };
  function writeProfile(pid, v) {
    const d = db(); const p = prof(pid); const a = d.agentProfiles[pid] || (d.agentProfiles[pid] = { cellPhone: '', officePhone: '', brokerage: '', licenseNumber: '', street: '', city: '', state: '', zip: '', otherContact: '', photo: null, photoShape: 'circle' });
    if (v.firstName != null) p.firstName = v.firstName; if (v.lastName != null) p.lastName = v.lastName; if (v.cellPhone != null) p.phone = v.cellPhone;
    for (const k of ['cellPhone', 'officePhone', 'brokerage', 'licenseNumber', 'street', 'city', 'state', 'zip', 'otherContact', 'photo', 'photoShape']) if (k in v) a[k] = v[k];
    a.updatedAt = now();
    if ('birthMonth' in v) { if (v.birthMonth) d.agentBirthMD[pid] = String(v.birthMonth).padStart(2, '0') + '-' + String(v.birthDay).padStart(2, '0'); else delete d.agentBirthMD[pid]; }
    const c = contactOf(pid); if (c) { c.firstName = p.firstName; c.lastName = p.lastName; c.phone = p.phone; if (a.brokerage) c.company = a.brokerage; if (!c.contactType) c.contactType = 'realtor'; }
  }
  return {
    // ---------- staff ----------
    async listAgentInvites({ status = '' } = {}) { const u = needInviter(); return db().agentInvites.filter((i) => tcScope(u, i)).map((i) => row(i, true)).filter((r) => !status || r.status === status)
      .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)); },
    // contacts staff may invite (realtors, or anyone who is an agent on a file), each with their portal status
    async listAgentInviteCandidates() { const u = needInviter(); const d = db(); const seen = new Set(dealsFor(u).map((z) => z.id));
      const agentOn = (cid) => d.participants.filter((p) => p.contactId === cid && isAgent(p.role) && seen.has(p.dealId));
      return d.contacts.filter((c) => c.contactType === 'realtor' || agentOn(c.id).length).map((c) => {
        const p = c.profileId && prof(c.profileId); const pend = d.agentInvites.find((i) => i.contactId === c.id && inviteStatus(i, now()) === 'pending');
        return { contactId: c.id, firstName: c.firstName, lastName: c.lastName, email: c.email, company: c.company, hasLogin: !!(p && p.status === 'active'), pendingInviteId: pend ? pend.id : null,
          files: agentOn(c.id).map((q) => ({ dealId: q.dealId, role: q.role, fileNumber: (d.deals.find((z) => z.id === q.dealId) || {}).fileNumber })) }; }); },
    async createAgentInvite(input = {}) { const u = needInviter(); const d = db(); let { contactId = null, dealId = null } = input; let first, last, email;
      if (contactId) { const c = d.contacts.find((z) => z.id === contactId) || fail('Contact not found.');
        if (c.profileId && (prof(c.profileId) || {}).status === 'active') fail(`${c.firstName} ${c.lastName} already has a portal login.`);
        first = c.firstName; last = c.lastName; email = c.email; }
      else { first = String(input.firstName || '').trim(); last = String(input.lastName || '').trim(); email = String(input.email || '').trim(); }
      const v = cleanAgentProfile({ firstName: first, lastName: last, email, cellPhone: '301-555-0000' });   // name + email checked like the sign-up form (the agent adds the cell)
      if (d.profiles.some((p) => p.email.toLowerCase() === v.email && p.status === 'active')) fail('Someone with that email already has a portal login.');
      if (d.agentInvites.some((i) => i.email.toLowerCase() === v.email && inviteStatus(i, now()) === 'pending')) fail('There is already a pending invite for that email. Use Resend to make a new link.');
      if (dealId) { if (!dealsFor(u).some((z) => z.id === dealId)) fail('Order not found.'); } else dealId = null;
      const at = now(); const inv = { id: nid('inv'), token: rnd() + rnd(), contactId, dealId, firstName: v.firstName, lastName: v.lastName, email: v.email, status: 'pending', expiresAt: plusDays(at, INVITE_DAYS),
        resentCount: 0, createdBy: u.id, createdAt: at, acceptedAt: null, acceptedProfileId: null, revokedAt: null, revokedBy: null };
      d.agentInvites.push(inv); if (dealId) log(dealId, u.id, 'agent.invited', 'agent_invite', inv.id, `${v.firstName} ${v.lastName} invited to the portal (link shown, nothing sent)`); save();
      return { ...row(inv, true), sent: false }; },
    // File Contacts tab "Invite to portal" (Nov 9): a Client-Buyer, Client-Seller, Buyer Agent or Listing Agent on a file this staff member can open.
    // A contact with no email takes the email typed in the dialog (saved on the contact). Mirrors public.create_portal_invite. Nothing is sent.
    async createPortalInvite({ dealId = null, contactId = null, email = '' } = {}) { const u = needInviter(); const d = db();
      if (!dealId || !dealsFor(u).some((z) => z.id === dealId)) fail('Order not found.');
      const c = d.contacts.find((z) => z.id === contactId) || fail('Contact not found.');
      const parts = d.participants.filter((p) => p.dealId === dealId && p.contactId === c.id && !p.removed && PORTAL_INVITE_ROLES.includes(p.role));
      if (!parts.length) fail("Only a buyer, seller, buyer agent or listing agent on this file, or an agent's transaction coordinator, can be invited.");
      const role = (parts.find((p) => inviteKindForRole(p.role) === 'agent') || parts[0]).role; const kind = inviteKindForRole(role);
      if (c.profileId && (prof(c.profileId) || {}).status === 'active') fail(`${c.firstName} ${c.lastName} already has a portal login.`);
      if (!String(c.firstName || '').trim() || !String(c.lastName || '').trim()) fail('Add a first and last name to this contact (Edit) before inviting.');
      const em = String(c.email || '').trim() || String(email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) fail('Enter a valid email for this person.');
      const v = { firstName: c.firstName.trim(), lastName: c.lastName.trim(), email: em.toLowerCase() };
      if (d.profiles.some((p) => p.email.toLowerCase() === v.email && p.status === 'active')) fail('Someone with that email already has a portal login.');
      if (d.agentInvites.some((i) => i.email.toLowerCase() === v.email && inviteStatus(i, now()) === 'pending')) fail('There is already a pending invite for that email. Use Resend on Agent Invites.');
      if (!String(c.email || '').trim()) c.email = v.email;
      const at = now(); const inv = { id: nid('inv'), token: rnd() + rnd(), contactId: c.id, dealId, firstName: v.firstName, lastName: v.lastName, email: v.email, status: 'pending', expiresAt: plusDays(at, INVITE_DAYS),
        resentCount: 0, createdBy: u.id, createdAt: at, acceptedAt: null, acceptedProfileId: null, revokedAt: null, revokedBy: null, inviteKind: kind };
      d.agentInvites.push(inv); log(dealId, u.id, kind === 'agent' ? 'agent.invited' : 'client.invited', 'agent_invite', inv.id, `${v.firstName} ${v.lastName} (${role}) invited to the portal (link shown, nothing sent)`); save();
      return { ...row(inv, true), role, sent: false }; },
    // FF-073e: a new invite for a changed buyer / seller / agent email. Revokes this contact's
    // pending invites first. Does not refuse just because they already had a login on the old email;
    // it does refuse when the new email already belongs to someone else's login.
    // MF-113: mirrors public.resend_portal_access (20261211070000). A buyer, seller, agent or agent TC on the file who already has an
    // active login gets one "Your CLA Title portal link" email in the outbox, from testportal@clatitle.com. Nothing is really sent in the demo.
    async resendPortalAccess({ dealId = null, contactId = null, role = null } = {}) { const u = needInviter(); const d = db();
      if (!dealId || !dealsFor(u).some((z) => z.id === dealId)) fail('Order not found.');
      const c = d.contacts.find((z) => z.id === contactId) || fail('Contact not found.');
      const parts = d.participants.filter((p) => p.dealId === dealId && p.contactId === c.id && !p.removed && PORTAL_INVITE_ROLES.includes(p.role) && (!role || p.role === role));
      if (!parts.length) fail("Only a buyer, seller, buyer agent or listing agent on this file, or an agent's transaction coordinator, can get a portal invite.");
      const r = (parts.find((p) => inviteKindForRole(p.role) === 'agent') || parts[0]).role;
      const pr = c.profileId ? prof(c.profileId) : null;
      if (!pr || pr.status !== 'active') fail('This person has no portal login yet. Use Invite to portal.');
      const to = String(pr.email || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) fail("This person's portal login has no email address, so nothing was sent.");
      const deal = d.deals.find((z) => z.id === dealId);
      if (['Closed', 'Cancelled'].includes(deal.status)) fail(`This order is ${deal.status.toLowerCase()} so no portal invite was sent.`);
      d.outbox = d.outbox || [];
      const at = now(); const recent = d.outbox.find((o) => o.templateKey === 'portal_access' && o.dealId === dealId && o.toProfileId === pr.id && Date.parse(at) - Date.parse(o.createdAt) < 60000);
      if (recent) fail('A portal invite was just sent to this person. Wait a minute before sending another.');
      const fno = deal.fileNumber || 'your order';
      const ob = { id: nid('ob'), channel: 'email', kind: 'portal_access', templateKey: 'portal_access', status: 'queued', sentAt: null, toEmail: to, toName: `${pr.firstName} ${pr.lastName}`.trim(), toProfileId: pr.id,
        subject: `Your CLA Title portal link for ${fno}`, body: `Hello ${pr.firstName || 'there'},\n\nOpen the order here:\n#/deals/${dealId}\n\nSign in with your email (${to}) and your portal password.\n\nC.L.A. Title & Escrow`,
        dealId, createdBy: u.id, createdAt: at, fromEmail: 'testportal@clatitle.com', fromName: 'CLA Title Portal', senderType: 'other', sendBlocked: '' };
      d.outbox.filter((o) => o.templateKey === 'added_to_order' && o.dealId === dealId && o.toProfileId === pr.id && ['queued', 'blocked'].includes(o.status)).forEach((o) => { o.status = 'skipped'; o.statusReason = 'Not sent: replaced by the portal invite from testportal@clatitle.com.'; });
      d.outbox.push(ob); log(dealId, u.id, 'portal.access_resent', 'outbox', ob.id, `${c.firstName} ${c.lastName} (${r}) was emailed a portal invite (already has a login)`); save();
      return { queued: true, to, from: 'testportal@clatitle.com', blocked: '', role: r, outboxId: ob.id }; },
    async inviteAfterEmailChange({ dealId = null, contactId = null } = {}) { const u = needInviter(); const d = db();
      if (!dealId || !dealsFor(u).some((z) => z.id === dealId)) fail('Order not found.');
      const c = d.contacts.find((z) => z.id === contactId) || fail('Contact not found.');
      const parts = d.participants.filter((p) => p.dealId === dealId && p.contactId === c.id && !p.removed && PORTAL_INVITE_ROLES.includes(p.role) && !/ TC$/.test(p.role));   // TC-INVITE-1: email-change invites stay buyer / seller / agent (mirrors rpc_invite_after_email_change)
      if (!parts.length) fail('Only a buyer, seller, buyer agent or listing agent on this file can be invited.');
      const role = (parts.find((p) => inviteKindForRole(p.role) === 'agent') || parts[0]).role; const kind = inviteKindForRole(role);
      if (!String(c.firstName || '').trim() || !String(c.lastName || '').trim()) fail('Add a first and last name to this contact (Edit) before inviting.');
      const em = String(c.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) fail('Enter a valid email for this person.');
      const ownProfile = c.profileId && prof(c.profileId);
      if (d.profiles.some((p) => p.email.toLowerCase() === em && p.status === 'active' && p.id !== (ownProfile && ownProfile.id))) fail('Someone with that email already has a portal login.');
      d.agentInvites.forEach((i) => {
        if (i.contactId === c.id && inviteStatus(i, now()) === 'pending') { i.status = 'revoked'; i.revokedAt = now(); i.revokedBy = u.id; i.token = null; }
      });
      const at = now(); const inv = { id: nid('inv'), token: rnd() + rnd(), contactId: c.id, dealId, firstName: c.firstName.trim(), lastName: c.lastName.trim(), email: em, status: 'pending', expiresAt: plusDays(at, INVITE_DAYS),
        resentCount: 0, createdBy: u.id, createdAt: at, acceptedAt: null, acceptedProfileId: null, revokedAt: null, revokedBy: null, inviteKind: kind };
      d.agentInvites.push(inv); log(dealId, u.id, kind === 'agent' ? 'agent.invited' : 'client.invited', 'agent_invite', inv.id, `${c.firstName.trim()} ${c.lastName.trim()} (${role}) invited to the portal after an email change`); save();
      return { ...row(inv, true), role, sent: false }; },
    async resendAgentInvite(id) { const u = needInviter(); const inv = db().agentInvites.find((i) => i.id === id && tcScope(u, i)) || fail('Invite not found.');
      if (inv.status === 'accepted') fail('This invite was already accepted.'); if (inv.status === 'revoked') fail('This invite was revoked. Make a new invite instead.');
      if (db().profiles.some((p) => p.email.toLowerCase() === inv.email.toLowerCase() && p.status === 'active')) fail('Someone with that email already has a portal login.');
      inv.token = rnd() + rnd(); inv.expiresAt = plusDays(now(), INVITE_DAYS); inv.resentCount = (inv.resentCount || 0) + 1; save(); return { ...row(inv, true), sent: false }; },
    async revokeAgentInvite(id) { const u = needInviter(); const inv = db().agentInvites.find((i) => i.id === id && tcScope(u, i)) || fail('Invite not found.');
      if (inv.status === 'accepted') fail('This invite was already accepted. Disable the user instead (Admin).'); if (inv.status === 'revoked') fail('Already revoked.');
      inv.status = 'revoked'; inv.revokedAt = now(); inv.revokedBy = u.id; inv.token = null; save(); return row(inv, false); },
    async getAgentProfile(userId) { const u = needUser(); if (!(u.id === userId || canInviteAgents(u))) fail('Only the agent and CLA staff can see an agent profile.'); return fullProfile(userId); },
    // ---------- the agent (no sign-in needed to open the link) ----------
    async getAgentInvite(token) { const inv = byToken(token); const st = inviteStatus(inv, now());
      if (!inv) return { status: 'invalid' };
      const named = { inviteKind: inv.inviteKind || 'agent', firstName: inv.firstName, lastName: inv.lastName, email: inv.email };
      if (st === 'accepted') return { status: 'accepted', ...named };
      if (st === 'pending' && db().profiles.some((p) => p.email && p.email.toLowerCase() === String(inv.email || '').toLowerCase() && p.status === 'active')) return { status: 'exists', ...named };
      if (st !== 'pending') return { status: st, email: inv.email || '' };
      const c = inv.contactId && db().contacts.find((z) => z.id === inv.contactId);
      return { status: 'pending', inviteKind: inv.inviteKind || 'agent', firstName: inv.firstName, lastName: inv.lastName, email: inv.email, cellPhone: (c && c.phone) || '', brokerage: (c && c.company) || '', expiresAt: inv.expiresAt }; },
    async acceptAgentInvite(token, form = {}) { const d = db(); const inv = byToken(token); const st = inviteStatus(inv, now());
      if (st !== 'pending') fail(st === 'expired' ? 'This invite link has expired. Ask CLA Title for a new one.' : st === 'accepted' ? 'This invite was already used. Sign in instead.' : 'This invite link is not valid.');
      const v = cleanAgentProfile(form);
      if (d.profiles.some((p) => p.email.toLowerCase() === v.email && p.status !== 'removed')) fail('Someone with that email already has a portal login.');
      let c = inv.contactId && d.contacts.find((z) => z.id === inv.contactId);
      if (!c) { c = d.contacts.find((z) => !z.profileId && z.email && z.email.toLowerCase() === v.email); }
      if (!c) { c = { id: nid('c'), profileId: null, contactType: inv.inviteKind === 'client' ? 'buyer_seller' : 'realtor', firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.cellPhone, company: v.brokerage || '', createdBy: inv.createdBy, createdAt: now() }; d.contacts.push(c); }
      const pid = nid('u'); d.profiles.push({ id: pid, email: v.email, firstName: v.firstName, lastName: v.lastName, phone: v.cellPhone, role: 'Outside user', isAdmin: false, status: 'active', createdAt: now(), createdBy: inv.createdBy });
      c.profileId = pid; c.email = v.email;
      if (inv.inviteKind === 'client') { c.firstName = v.firstName; c.lastName = v.lastName; c.phone = v.cellPhone; }   // buyer / seller: no agent profile
      else writeProfile(pid, v);
      inv.status = 'accepted'; inv.acceptedAt = now(); inv.acceptedProfileId = pid;
      if (inv.dealId) log(inv.dealId, pid, inv.inviteKind === 'client' ? 'client.joined' : 'agent.joined', 'agent_invite', inv.id, `${v.firstName} ${v.lastName} set up their portal account`);
      save(); sess.setItem(SESSION_KEY, pid); return fullProfile(pid); },
    async getMyAgentProfile() { const u = needUser(); return fullProfile(u.id); },
    // MF-130: the agent's saved commission wire instructions (mirrors public.get_my_wire_default / save_my_wire_default / clear_my_wire_default, migration 20261208050000).
    // Agents only, and only their own. Kept apart from d.agentProfiles so no profile read can carry bank details.
    async getMyWireDefault() { const u = needUser(); if (!wireAgent(u)) return null; const x = (db().agentWireDefaults || {})[u.id]; return x ? { ...x } : null; },
    // MF-146: the agent's own most recent completed Commission information payout (mirrors public.get_my_last_commission_payout, migration 20261212160000).
    async getMyLastCommissionPayout(excludeId) { const u = needUser(); if (!wireAgent(u)) return null;
      const c = contactOf(u.id); const d0 = db(); const ownedBy = (x) => !!c && (d0.participants || []).some((p) => p.id === x.participantId && p.contactId === c.id);
      const keys = ['payout_method', 'mail_street', 'mail_unit', 'mail_city', 'mail_state', 'mail_zip', 'bank_name', 'account_name', 'routing', 'account'];
      const t = (db().tasks || []).filter((x) => (x.ownerId === u.id || ownedBy(x)) && x.templateCode === 'commissions' && x.status === 'done' && (x.assignedRole === 'Buyer Agent' || x.assignedRole === 'Listing Agent') && x.id !== excludeId
        && ['At settlement', 'FedEx overnight', 'Wire'].includes((x.formData || {}).payout_method)).sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))[0];
      if (!t) return null; const out = {}; keys.forEach((k) => { const v = t.formData[k]; if (v != null && String(v) !== '') out[k] = String(v); }); return out; },
    // MF-130 masked read (profile page): last 4 digits only (mirrors public.get_my_wire_default_masked).
    async getMyWireDefaultMasked() { const d = await this.getMyWireDefault(); const m = (v) => (v ? '\u2022\u2022\u2022\u2022' + String(v).slice(-4) : v); return d ? { ...d, routing: m(d.routing), account: m(d.account), masked: true } : null; },
    async saveMyWireDefault(v) { const u = needUser(); if (!wireAgent(u)) fail('Not available'); const d = db(); const x = cleanWireDefault(v);
      d.agentWireDefaults = d.agentWireDefaults || {}; d.agentWireDefaults[u.id] = { ...x, updatedAt: new Date().toISOString() }; save(); return { ...d.agentWireDefaults[u.id] }; },
    async clearMyWireDefault() { const u = needUser(); const d = db(); if (d.agentWireDefaults) delete d.agentWireDefaults[u.id]; save(); },
    async updateMyAgentProfile(patch = {}) { const u = needUser(); if (!isOutside(u.role)) fail('Only agents have an agent profile.');
      const p = { ...patch }; delete p.email;   // the login email is changed by CLA Title (auth provider), not here
      const v = cleanAgentProfile(p, { partial: true }); writeProfile(u.id, v); save(); return fullProfile(u.id); },
    // JC-AGENT-EDIT-1 (John, Nov 25 2026): an Admin or Super admin edits an agent's name, brokerage, phones and picture.
    // Mirrors public.admin_get_agent_profile / public.admin_update_agent_profile (migration 20261131060000).
    async adminGetAgentProfile(userId) { const pid = agentEditTarget(userId); const d = db(); const p = prof(pid); const c = contactOf(pid) || {};
      const full = fullProfile(pid);
      if (full) return { profileId: pid, firstName: p.firstName, lastName: p.lastName, email: p.email, cellPhone: full.cellPhone || p.phone || '', officePhone: full.officePhone || '',
        brokerage: full.brokerage || c.company || '', photo: full.photo || null, photoShape: full.photoShape || 'circle', hasAgentProfile: true };
      return { profileId: pid, firstName: p.firstName, lastName: p.lastName, email: p.email, cellPhone: p.phone || '', officePhone: '', brokerage: c.company || '', photo: null, photoShape: 'circle', hasAgentProfile: !!d.agentProfiles[pid] }; },
    async adminUpdateAgentProfile(userId, patch = {}) { const pid = agentEditTarget(userId); const v = cleanAdminAgentPatch(patch);
      writeProfile(pid, v); save(); return this.adminGetAgentProfile(pid); },
    // ---------- the client: "Your agent" card ----------
    // A Client-Buyer gets the Buyer Agent(s) on their file, a Client-Seller the Listing Agent(s). Only the card fields (agent-profile.js CARD_FIELDS).
    async listMyAgents({ dealId = null } = {}) { const u = needUser(); if (!isOutside(u.role)) return []; const d = db(); const me = contactOf(u.id); if (!me) return [];
      const out = new Map();
      for (const deal of dealsFor(u)) { if (dealId && deal.id !== dealId) continue;
        const mine = d.participants.filter((p) => p.dealId === deal.id && p.contactId === me.id && isClient(p.role)).map((p) => p.role);
        for (const role of mine) { const want = role === 'Client-Buyer' ? 'Buyer Agent' : 'Listing Agent';
          for (const ap of d.participants.filter((p) => p.dealId === deal.id && p.role === want && p.contactId !== me.id)) {
            const c = d.contacts.find((z) => z.id === ap.contactId); if (!c) continue; const p = c.profileId && prof(c.profileId); if (p && p.status !== 'active') continue;
            const a = (p && d.agentProfiles[p.id]) || {}; const key = c.id; const prev = out.get(key);
            if (prev) { if (!prev.dealIds.includes(deal.id)) prev.dealIds.push(deal.id); continue; }
            out.set(key, cardOf({ agentId: c.id, firstName: p ? p.firstName : c.firstName, lastName: p ? p.lastName : c.lastName, brokerage: a.brokerage || c.company || '', cellPhone: a.cellPhone || c.phone || c.mobile || '',
              email: (p && p.email) || c.email || '', officePhone: a.officePhone || '', photo: a.photo || '', photoShape: a.photoShape || 'circle', side: sideOf(want), dealIds: [deal.id] })); } } }
      return [...out.values()]; },
  };
}
