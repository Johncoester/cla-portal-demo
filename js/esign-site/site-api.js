// CLA e-sign site (ESIGN-SITE-1): the data layer. Live site: the portal's TEST project (same logins, same e-sign engine) through the
// public.esign_site_* functions of supabase/migrations/20261215200000_esign_site.sql. Demo (tests, a local preview): the same names on
// made-up data in memory. Nothing here decides who may see what: the database does.
import { sitePath, cleanPdfName, sha256Hex, newId, looksLikePdf, INVITE_TOKEN_RE } from './site-data.js?v=202612152030';

const SB = 'https://esm.sh/@supabase/supabase-js@2.45.4';   // pinned, the same build the portal uses
const BUCKET = 'deal-documents';
export const SITE_URL = 'https://testportal.clatitle.com/esign.html';
const GENERIC_INVITE = 'This invite link is not valid or has expired.';

// a refusal from the database, in the words the database wrote; anything technical becomes a plain sentence (rule 12)
export function plainMessage(err, fallback = 'Something went wrong. Please try again in a minute.') {
  const m = String((err && err.message) || '').trim();
  if (!m || /^(JWT|PGRST|Failed to fetch|NetworkError|TypeError|fetch)/i.test(m) || /permission denied|violates|syntax|function .* does not exist|schema/i.test(m)) return fallback;
  return m;
}

export async function createSiteApi(cfg = {}) {
  if (cfg.mode !== 'supabase') return createMockSiteApi();
  if (!cfg.url || !cfg.anonKey) throw new Error('The signing site is not set up yet. Please try again later.');
  const { createClient } = await import(SB);
  const sb = createClient(cfg.url, cfg.anonKey);
  const rpc = async (fn, args = {}) => { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(plainMessage(error)); return data; };
  const user = async () => { const { data } = await sb.auth.getSession(); return (data && data.session && data.session.user) || null; };
  const api = {
    mode: 'supabase',
    onRecovery(fn) { sb.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') fn(); }); },
    async session() { return user(); },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email: String(email || '').trim(), password: String(password || '') });
      if (error) throw new Error(/invalid/i.test(error.message || '') ? 'That email and password do not match. Check them, or use Forgot password.' : plainMessage(error));
      return user();
    },
    async signOut() { await sb.auth.signOut(); },
    async requestReset(email) {
      const { error } = await sb.auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo: SITE_URL });
      if (error) throw new Error(plainMessage(error, 'The reset email could not be sent. Please try again in a minute.'));
    },
    async updatePassword(pw) {
      const { error } = await sb.auth.updateUser({ password: String(pw || '') });
      if (error) throw new Error(/insufficient_aal|AAL2/i.test(`${error.code || ''} ${error.message || ''}`) ? 'Enter your Google Authenticator code first, then choose a new password.' : plainMessage(error));
    },
    // two-step login (MFA-1): someone who turned it on enters their code here too, or the database treats them as signed out
    async codeNeeded() {
      const m = sb.auth.mfa; if (!m) return null;
      const { data } = await m.getAuthenticatorAssuranceLevel();
      if (!data || data.currentLevel === 'aal2' || data.nextLevel !== 'aal2') return null;
      const { data: f } = await m.listFactors(); const v = ((f && f.totp) || []).find((x) => x.status === 'verified');
      return v ? v.id : null;
    },
    async enterCode(factorId, code) {
      const c = String(code || '').replace(/\D/g, '');
      if (c.length !== 6) throw new Error('Enter the 6-digit code from Google Authenticator.');
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
      if (error) throw new Error('That code is not right. Codes change every 30 seconds: enter the one showing now.');
    },
    async acceptInvite(token, password) {
      if (!INVITE_TOKEN_RE.test(String(token || ''))) throw new Error(GENERIC_INVITE);
      const res = await fetch(cfg.url.replace(/\/$/, '') + '/functions/v1/accept-invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey },
        body: JSON.stringify({ kind: 'esign', token, password }) });
      let p = {}; try { p = await res.json(); } catch (e) { p = {}; }
      if (!res.ok || !p.ok) throw new Error((p && p.error) || GENERIC_INVITE);
      return p;
    },
    me: () => rpc('esign_site_me'),
    async uploadPdf(file) {
      const u = await user(); if (!u) throw new Error('Sign in again, then upload the PDF.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLikePdf(bytes)) throw new Error('That file is not a PDF. Save the document as a PDF first.');
      const id = newId(); const name = cleanPdfName(file.name); const path = sitePath(u.id, id, name); const sha = await sha256Hex(bytes);
      const up = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: false });
      if (up.error) throw new Error('The PDF could not be uploaded. Check your connection and try again.');
      try { await rpc('esign_site_add_document', { p_id: id, p_name: name, p_path: path, p_size: bytes.length, p_sha256: sha }); }
      catch (e) { await sb.storage.from(BUCKET).remove([path]).catch(() => {}); throw e; }
      return { id, name, path, bytes, sha };
    },
    async fileBytes(path) {
      const { data, error } = await sb.storage.from(BUCKET).download(path);
      if (error || !data) throw new Error('The document could not be opened. Reload the page and try again.');
      return new Uint8Array(await data.arrayBuffer());
    },
    send: (docId, o) => rpc('esign_site_send', { p_doc: docId, p_recipients: o.recipients, p_message: o.message || '', p_doc_sha256: o.sha,
      p_fields: o.fields || [], p_signing_order: !!o.signingOrder }),
    overview: (all = false) => rpc('esign_site_overview', { p_all: !!all }),
    cancel: (id) => rpc('esign_site_cancel', { p_request: id }),
    certificate: (id) => rpc('esign_site_certificate', { p_request: id }),
    users: () => rpc('esign_site_users'),
    invite: (email, first, last) => rpc('esign_site_invite', { p_email: email, p_first: first || '', p_last: last || '' }),
    removeUser: (id) => rpc('esign_site_remove_user', { p_profile: id }),
    revokeInvite: (id) => rpc('esign_site_revoke_invite', { p_invite: id }),
    setAdmin: (id, on) => rpc('esign_site_set_admin', { p_profile: id, p_on: !!on }),
  };
  return api;
}

// ---- demo: the same functions on made-up data, with the same refusals the database gives
export function createMockSiteApi({ now = () => new Date().toISOString() } = {}) {
  const ADMIN = { id: '00000000-0000-4000-8000-0000000000a1', firstName: 'John', lastName: 'Admin (FAKE)', email: 'john.fake@example.test', admin: true, password: 'password1' };
  const people = [ADMIN, { id: '00000000-0000-4000-8000-0000000000b1', firstName: 'Hana', lastName: 'HR (FAKE)', email: 'hana.fake@example.test', admin: false, password: 'password1' }];
  const members = new Set([ADMIN.id, people[1].id]); const admins = new Set([ADMIN.id]);   // e-sign admins: their own list (HR files, NDAs)
  const invites = []; const docs = []; const reqs = []; const files = new Map(); const sent = [];
  let me = null; let seq = 0;
  const name = (p) => `${p.firstName} ${p.lastName}`.trim();
  const member = (p) => !!p && members.has(p.id);
  const isAdmin = (p) => !!p && member(p) && admins.has(p.id);
  const need = () => { if (!me) throw new Error('Sign in again.'); if (!member(me)) throw new Error('You do not have access to CLA e-sign. Ask an administrator to invite you.'); return me; };
  const needAdmin = () => { need(); if (!isAdmin(me)) throw new Error('Only an administrator can manage CLA e-sign users.'); return me; };
  const reqJson = (r) => ({ ...r, docName: (docs.find((d) => d.id === r.docId) || {}).name, ownerName: name(people.find((p) => p.id === r.requestedBy)),
    docPath: (docs.find((d) => d.id === r.docId) || {}).path, signedDocumentPath: (docs.find((d) => d.id === r.signedDocumentId) || {}).path || null,
    recipients: r.signers.map((s) => ({ name: s.name, email: s.email })) });
  return {
    mode: 'mock', sent,
    onRecovery() {},
    async session() { return me ? { id: me.id, email: me.email } : null; },
    async signIn(email, password) {
      const p = people.find((x) => x.email === String(email || '').trim().toLowerCase());
      if (!p || p.password !== password) throw new Error('That email and password do not match. Check them, or use Forgot password.');
      me = p; return { id: p.id, email: p.email };
    },
    async signOut() { me = null; },
    async requestReset() {}, async updatePassword() {}, async codeNeeded() { return null; }, async enterCode() {},
    async acceptInvite(token, password) {
      const i = invites.find((x) => x.token === token && !x.acceptedAt && !x.revokedAt);
      if (!i) throw new Error(GENERIC_INVITE);
      if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
      const p = { id: newId(), firstName: i.firstName, lastName: i.lastName, email: i.email, admin: false, password };
      people.push(p); members.add(p.id); i.acceptedAt = now(); return { ok: true, email: i.email };
    },
    async me() { return me ? { member: member(me), admin: isAdmin(me), id: me.id, firstName: me.firstName, lastName: me.lastName, email: me.email } : null; },
    async uploadPdf(file) {
      need(); const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLikePdf(bytes)) throw new Error('That file is not a PDF. Save the document as a PDF first.');
      const id = newId(); const nm = cleanPdfName(file.name); const path = sitePath(me.id, id, nm);
      files.set(path, bytes); docs.unshift({ id, name: nm, path, size: bytes.length, uploadedAt: now(), ownerId: me.id, ownerName: name(me), completed: false });
      return { id, name: nm, path, bytes, sha: await sha256Hex(bytes) };
    },
    async fileBytes(path) {
      need(); const d = docs.find((x) => x.path === path);
      if (!d || (d.ownerId !== me.id && !isAdmin(me)) || !files.has(path)) throw new Error('The document could not be opened. Reload the page and try again.');
      return files.get(path);
    },
    async send(docId, o) {
      need(); const d = docs.find((x) => x.id === docId);
      if (!d || d.ownerId !== me.id) throw new Error('Document not found.');
      const recips = o.recipients || []; if (!recips.length) throw new Error('Add at least one recipient: place a Sign here box and pick who signs it.');
      const missing = recips.filter((r) => (o.fields || []).length && !(o.fields || []).some((f) => f.signer === r.ref && f.kind === 'signature'));
      if (missing.length) throw new Error(`Place a Sign here box for ${missing.map((r) => r.name).join(', ')}.`);
      const r = { id: newId(), docId, status: 'requested', requestedBy: me.id, requestedByName: name(me), requestedAt: now(), message: o.message || '', signingOrder: !!o.signingOrder,
        envelopeId: `cla-${(++seq).toString(16).padStart(12, '0')}`, signedDocumentId: null,
        signers: recips.map((x) => ({ profileId: newId(), name: x.name, email: String(x.email).toLowerCase(), roleLabel: 'Recipient', status: 'requested', signOrder: x.order || null, guest: true })) };
      reqs.unshift(r);
      for (const s of r.signers) if (!r.signingOrder || s.signOrder === 1) sent.push({ to: s.email, subject: `Please sign: ${d.name}` });
      return r.id;
    },
    async overview(all = false) {
      need(); if (all && !isAdmin(me)) throw new Error('Only an administrator can see everyone\'s documents.');
      return { documents: docs.filter((d) => all || d.ownerId === me.id).map((d) => ({ ...d, requests: reqs.filter((r) => r.docId === d.id).length })),
        requests: reqs.filter((r) => all || r.requestedBy === me.id).map(reqJson) };
    },
    async cancel(id) {
      need(); const r = reqs.find((x) => x.id === id);
      if (!r || (r.requestedBy !== me.id && !isAdmin(me))) throw new Error('Signature request not found.');
      if (r.status !== 'requested' && r.status !== 'declined') throw new Error('Only an open or declined request can be cancelled.');
      r.status = 'cancelled'; r.cancelledAt = now();
    },
    async certificate(id) {
      need(); const r = reqs.find((x) => x.id === id);
      if (!r || (r.requestedBy !== me.id && !isAdmin(me))) throw new Error('Signature request not found.');
      return { ...reqJson(r), evidence: r.signers.map((s) => ({ name: s.name, email: s.email, roleLabel: s.roleLabel, status: s.status, signedAt: s.signedAt || null })),
        events: [{ at: r.requestedAt, event: 'requested', detail: 'Sent for signature from CLA e-sign', who: '' }] };
    },
    // demo only: a signer signs (the live site signs through the emailed link)
    async demoSign(requestId, email) {
      const r = reqs.find((x) => x.id === requestId); const s = r && r.signers.find((x) => x.email === email);
      if (!s || r.status !== 'requested') return false;
      s.status = 'signed'; s.signedAt = now();
      if (r.signers.every((x) => x.status === 'signed')) {
        r.status = 'signed'; r.completedAt = now(); const d = docs.find((x) => x.id === r.docId); const cid = newId();
        const nm = d.name.replace(/\.pdf$/i, '') + ' - Completed.pdf'; const path = `esign/${r.requestedBy}/${cid}/completed.pdf`;
        files.set(path, files.get(d.path)); docs.unshift({ id: cid, name: nm, path, size: d.size, uploadedAt: now(), ownerId: r.requestedBy, ownerName: d.ownerName, completed: true });
        r.signedDocumentId = cid;
      }
      return true;
    },
    async users() {
      needAdmin();
      return { users: people.filter(member).map((p) => ({ id: p.id, name: name(p), email: p.email, admin: isAdmin(p), documents: docs.filter((d) => d.ownerId === p.id).length })),
        invites: invites.filter((i) => !i.acceptedAt && !i.revokedAt).map((i) => ({ id: i.id, email: i.email, name: `${i.firstName} ${i.lastName}`.trim(), invitedAt: i.invitedAt })) };
    },
    async invite(email, first, last) {
      needAdmin(); const em = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new Error('Enter a valid email address.');
      const p = people.find((x) => x.email === em);
      if (p) { if (member(p)) throw new Error(`${name(p)} can already use CLA e-sign.`); members.add(p.id); sent.push({ to: em, subject: 'You can now use CLA e-sign' }); return { added: true, invited: false, name: name(p) }; }
      if (!String(first || '').trim()) throw new Error('Enter the person\'s first name.');
      invites.filter((i) => i.email === em && !i.acceptedAt).forEach((i) => { i.revokedAt = now(); });
      const token = [...globalThis.crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const i = { id: newId(), email: em, firstName: String(first).trim(), lastName: String(last || '').trim(), token, invitedAt: now() };
      invites.push(i); sent.push({ to: em, subject: 'You are invited to CLA e-sign', token });
      return { added: false, invited: true, inviteId: i.id, name: `${i.firstName} ${i.lastName}`.trim() };
    },
    async removeUser(id) {
      needAdmin(); if (id === me.id) throw new Error('You cannot remove yourself.');
      if (!members.delete(id)) throw new Error('That person does not use CLA e-sign.'); admins.delete(id);
    },
    async setAdmin(id, on) {
      needAdmin(); if (id === me.id && !on) throw new Error('You cannot take away your own administrator access.');
      if (!members.has(id)) throw new Error('That person does not use CLA e-sign.');
      if (on) admins.add(id); else admins.delete(id);
    },
    async revokeInvite(id) {
      needAdmin(); const i = invites.find((x) => x.id === id && !x.acceptedAt && !x.revokedAt);
      if (!i) throw new Error('That invite was already used or cancelled.'); i.revokedAt = now();
    },
  };
}
