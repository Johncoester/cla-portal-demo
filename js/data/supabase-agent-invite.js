/* [SUPABASE] Agent invites, agent profiles and the "Your agent" card (migration 41). Same names / shapes as mock-part-agent-invite.js.
 * NOT run against a hosted project (best effort; the mock adapter is the tested one). NOTHING IS SENT: the invite RPC returns the token and the page
 * shows the link. Photos go to the private 'agent-photos' bucket at <uid>/avatar.jpg and are shown through short-lived signed URLs. */
import { cleanAgentProfile, canInviteAgents, cardOf, PHOTO_STORED_MAX } from './agent-profile.js?v=202612080470';
import { cleanWireDefault } from './wire-default.js?v=202612080540';
import { assertUploadSize, mapUploadError } from './upload-limit.js?v=202611312900';
import { acceptInviteRemote } from './accept-invite-client.js?v=202611070139';
import { canEditAgentProfiles, cleanAdminAgentPatch, AGENT_EDIT_DENIED, AGENT_EDIT_NOT_FOUND } from './agent-profile-admin.js?v=202612080470';
const inv = (r) => ({ id: r.id, contactId: r.contact_id, dealId: r.deal_id, firstName: r.first_name, lastName: r.last_name, email: r.email, status: r.status === 'pending' && r.expires_at < new Date().toISOString() ? 'expired' : r.status,
  createdAt: r.created_at, expiresAt: r.expires_at, acceptedAt: r.accepted_at, revokedAt: r.revoked_at, resentCount: r.resent_count || 0, inviteKind: r.invite_kind || 'agent', sentAt: r.sent_at || null, sentTo: r.sent_to || '', sendCount: r.send_count || 0, sendError: r.send_error || '', createdByName: '' });
export function agentInviteSupabase({ sb, ok, me }) {
  const signed = async (path) => { if (!path) return ''; const r = await sb.storage.from('agent-photos').createSignedUrl(path, 3600); return (r.data && r.data.signedUrl) || ''; };
  const upload = async (uid, dataUrl) => { if (!dataUrl || !/^data:image\/jpeg/.test(dataUrl)) return undefined; const blob = await (await fetch(dataUrl)).blob(); const path = `${uid}/avatar.jpg`;
    assertUploadSize(blob.size, PHOTO_STORED_MAX);
    const up = await sb.storage.from('agent-photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (up && up.error) throw new Error(mapUploadError(up.error, PHOTO_STORED_MAX));
    ok(up); return path; };
  const toJson = (v, photoPath) => { const o = { ...v }; delete o.photo; if (photoPath !== undefined) o.photoPath = photoPath; return o; };
  return {
    async listAgentInvites({ status = '' } = {}) { const u = await me(); if (!canInviteAgents(u)) throw new Error('Only CLA staff can invite people to the portal.');
      return (ok(await sb.from('agent_invites').select('*').order('created_at', { ascending: false })) || []).map(inv).filter((r) => !status || r.status === status); },
    async listAgentInviteCandidates() { const rows = ok(await sb.from('contacts').select('id,first_name,last_name,email,company,profile_id,contact_type').eq('contact_type', 'realtor')) || [];
      return rows.map((c) => ({ contactId: c.id, firstName: c.first_name, lastName: c.last_name, email: c.email, company: c.company, hasLogin: !!c.profile_id, pendingInviteId: null, files: [] })); },
    async createAgentInvite(i = {}) { const r = (ok(await sb.rpc('create_agent_invite', { p_contact: i.contactId || null, p_first: i.firstName || null, p_last: i.lastName || null, p_email: i.email || null, p_deal: i.dealId || null })) || [])[0];
      return { id: r.invite_id, status: 'pending', firstName: i.firstName || '', lastName: i.lastName || '', email: i.email || '', expiresAt: r.expires_at, link: '#/agent-invite/' + r.token, sent: false }; },
    // File Contacts tab (Nov 9): buyers, sellers and agents on a file (migration 20261109233000_portal_invite_clients). Nothing is sent.
    async createPortalInvite({ dealId = null, contactId = null, email = '' } = {}) {
      const r = (ok(await sb.rpc('create_portal_invite', { p_deal: dealId, p_contact: contactId, p_email: String(email || '').trim() || null })) || [])[0];
      if (!r) throw new Error('The invite was not created. Try again.');
      return { id: r.invite_id, status: 'pending', inviteKind: r.invite_kind, firstName: r.first_name, lastName: r.last_name, email: r.email, expiresAt: r.expires_at, link: '#/agent-invite/' + r.token, sent: false }; },
    // MF-113: "Resend portal invite" for someone on the file who already has a login: one "Your CLA Title portal link" email in the outbox
    // (from testportal@clatitle.com). The database checks who may send it and to whom (public.resend_portal_access).
    async resendPortalAccess({ dealId = null, contactId = null, role = null } = {}) {
      const r = ok(await sb.rpc('resend_portal_access', { p_deal: dealId, p_contact: contactId, p_role: role || null })) || {};
      return { queued: r.queued === true, to: r.to || '', from: r.from || '', blocked: r.blocked || '', role: r.role || role || '', outboxId: r.outboxId || null }; },
    async inviteAfterEmailChange({ dealId = null, contactId = null } = {}) {
      const r = (ok(await sb.rpc('invite_after_email_change', { p_deal: dealId, p_contact: contactId })) || [])[0];
      if (!r) throw new Error('The invite was not created. Try again.');
      return { id: r.invite_id, status: 'pending', inviteKind: r.invite_kind, firstName: r.first_name, lastName: r.last_name, email: r.email, expiresAt: r.expires_at, link: '#/agent-invite/' + r.token, sent: false }; },
    async resendAgentInvite(id) { const r = (ok(await sb.rpc('resend_agent_invite', { p_invite: id })) || [])[0]; return { id, status: 'pending', expiresAt: r.expires_at, link: '#/agent-invite/' + r.token, resentCount: 1, sent: false }; },
    async revokeAgentInvite(id) { ok(await sb.rpc('revoke_agent_invite', { p_invite: id })); return { id, status: 'revoked' }; },
    async getAgentInvite(token) { let res = await sb.rpc('portal_invite_lookup', { p_token: token });
      if (res.error && /portal_invite_lookup|PGRST202|42883/i.test(String(res.error.code || '') + ' ' + String(res.error.message || ''))) res = await sb.rpc('agent_invite_lookup', { p_token: token });   // before the Nov 9 migration
      const r = (ok(res) || [])[0] || { status: 'invalid' };
      return { status: r.status, inviteKind: r.invite_kind || 'agent', firstName: r.first_name || '', lastName: r.last_name || '', email: r.email || '', expiresAt: r.expires_at, cellPhone: '', brokerage: '' }; },
    // Public sign-up stays off. The edge function creates the login from the invite email, then this signs in and stores the picture.
    async acceptAgentInvite(token, form) { const v = cleanAgentProfile(form); const password = String((form && form.password) || ''); if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      const profile = { ...v }; delete profile.photo; await acceptInviteRemote(sb, { kind: 'agent', token, password, profile });
      const signed = await sb.auth.signInWithPassword({ email: v.email, password }); if (signed.error) throw new Error('Your login was created. Sign in with the invited email and the password you just chose.');
      const uid = signed.data && signed.data.user && signed.data.user.id; const path = uid ? await upload(uid, v.photo) : undefined; if (path) ok(await sb.rpc('update_my_agent_profile', { p: { photoPath: path } })); return this.getMyAgentProfile(); },
    async getMyAgentProfile() { const u = await me(); const a = ok(await sb.from('agent_profiles').select('*').eq('profile_id', u.id).maybeSingle()); if (!a) return null;
      const b = ok(await sb.from('agent_private').select('birth_month,birth_day,birthdate').eq('profile_id', u.id).maybeSingle()) || {};
      return { profileId: u.id, firstName: u.firstName, lastName: u.lastName, email: u.email, cellPhone: a.cell_phone, officePhone: a.office_phone, brokerage: a.brokerage, licenseNumber: a.license_number, street: a.street, city: a.city, state: a.state, zip: a.zip,
        otherContact: a.other_contact, photo: await signed(a.photo_path), photoShape: a.photo_shape, birthMonth: b.birth_month || (b.birthdate ? Number(b.birthdate.slice(5, 7)) : null), birthDay: b.birth_day || (b.birthdate ? Number(b.birthdate.slice(8, 10)) : null) }; },
    // MF-130: saved commission wire instructions. The table has no direct access; these four functions return or change the caller's own row only.
    async getMyWireDefault() { const r = ok(await sb.rpc('get_my_wire_default')); return r ? { bankName: r.bankName, accountName: r.accountName, routing: r.routing, account: r.account, ...(r.masked ? { masked: true } : {}), updatedAt: r.updatedAt } : null; },
    // MF-130 masked read (profile page): last 4 digits only, so the profile never fetches the full numbers (public.get_my_wire_default_masked).
    // MF-146: own last completed Commission payout (public.get_my_last_commission_payout). Masked during View as; the page then offers nothing.
    async getMyLastCommissionPayout(excludeId) { return ok(await sb.rpc('get_my_last_commission_payout', { p_exclude: excludeId || null })) || null; },
    async getMyWireDefaultMasked() { const r = ok(await sb.rpc('get_my_wire_default_masked')); return r ? { bankName: r.bankName, accountName: r.accountName, routing: r.routing, account: r.account, masked: true, updatedAt: r.updatedAt } : null; },
    async saveMyWireDefault(v) { const x = cleanWireDefault(v); ok(await sb.rpc('save_my_wire_default', { p: x })); return this.getMyWireDefault(); },
    async clearMyWireDefault() { ok(await sb.rpc('clear_my_wire_default')); },
    async updateMyAgentProfile(patch = {}) { const u = await me(); const p = { ...patch }; delete p.email; const v = cleanAgentProfile(p, { partial: true });
      const keep = typeof v.photo === 'string' && !/^data:image\/jpeg/.test(v.photo); const path = v.photo === null ? '' : keep ? undefined : await upload(u.id, v.photo);
      ok(await sb.rpc('update_my_agent_profile', { p: toJson(v, path) })); return this.getMyAgentProfile(); },
    // JC-AGENT-EDIT-1 (John, Nov 25 2026): an Admin or Super admin edits an agent's name, brokerage, phones and picture
    // (migration 20261131060000: public.admin_get_agent_profile / admin_update_agent_profile; the database makes the same checks).
    // The picture goes where the agent's own upload goes (<agent id>/avatar.jpg in 'agent-photos'), cropped to a JPEG by the same form.
    async adminGetAgentProfile(userId) { const u = await me(); if (!canEditAgentProfiles(u)) throw new Error(AGENT_EDIT_DENIED);
      const a = ok(await sb.rpc('admin_get_agent_profile', { p_profile: userId })); const r = Array.isArray(a) ? a[0] : a; if (!r) throw new Error(AGENT_EDIT_NOT_FOUND);
      return { profileId: r.profile_id || userId, firstName: r.first_name || '', lastName: r.last_name || '', email: r.email || '', cellPhone: r.cell_phone || '', officePhone: r.office_phone || '',
        brokerage: r.brokerage || '', photo: (await signed(r.photo_path)) || null, photoShape: r.photo_shape || 'circle', hasAgentProfile: !!r.has_agent_profile }; },
    async adminUpdateAgentProfile(userId, patch = {}) { const u = await me(); if (!canEditAgentProfiles(u)) throw new Error(AGENT_EDIT_DENIED); const v = cleanAdminAgentPatch(patch);
      const keep = typeof v.photo === 'string' && !/^data:image\/jpeg/.test(v.photo); const path = v.photo === null ? '' : keep ? undefined : await upload(userId, v.photo);
      ok(await sb.rpc('admin_update_agent_profile', { p_profile: userId, p: toJson(v, path) })); return this.adminGetAgentProfile(userId); },
    async listMyAgents({ dealId = null } = {}) { const rows = ok(await sb.rpc('my_agents', { p_deal: dealId })) || [];
      return Promise.all(rows.map(async (r) => cardOf({ agentId: r.agent_contact, firstName: r.first_name, lastName: r.last_name, brokerage: r.brokerage, cellPhone: r.cell_phone, email: r.email, officePhone: r.office_phone, photo: await signed(r.photo_path), photoShape: r.photo_shape, side: r.side, dealIds: r.deal_ids || [] }))); },
  };
}
