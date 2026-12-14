/* FF-123 (Francis Santos, emails "Send for signature functionality" Mon Dec 14 2026 3:08 PM ET and her answers 3:42 PM ET): who each
 * Send for signature field is for. When staff place a Sign here, Initials, Date or Text field, a popup picks the recipient from the Order
 * Contacts (buyers / borrowers, sellers, spouses, buyer and listing agents, lenders, Other, with or without a portal login) or a name and
 * email typed in (+ Add Recipient, optionally saved to the Order Contacts). Everyone signs at once, or one after another with
 * "Set signing order". Rules shared by the prepare screen, the demo data and the tests; the database checks them again
 * (supabase/migrations/20261214180000_ff123_esign_recipients.sql: public.esign_recipients and public.esign_send).
 *
 * A recipient on the prepare screen: { profileId: ref, key, name, email, roleLabel, login, manual }. ref is the key ('p:<profile>',
 * 'c:<contact>', 's:<participant>') or 'm<n>' for a typed-in person; the placed boxes point at it (signerId).
 */
export const MAX_RECIPIENTS = 20;
export const PICK_TABS = [['signature', 'Signature'], ['initial', 'Initials'], ['date', 'Date'], ['text', 'Text']];
export const pickTitle = (kind) => `Add ${kind === 'initial' ? 'Initials' : kind === 'date' ? 'Date' : kind === 'text' ? 'Text' : 'Signature Line'} for`;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const cleanName = (n) => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 80);

// search the list by name or role tag ("lender", "spouse", "smith")
export function filterRecipients(list, q) {
  const t = String(q || '').trim().toLowerCase(); const all = Array.isArray(list) ? list : [];
  return t ? all.filter((r) => `${r.name || ''} ${r.roleLabel || ''}`.toLowerCase().includes(t)) : all.slice();
}
// why an Order Contact cannot be picked ('' when they can)
export const cannotPick = (c) => (!c || !c.hasEmail ? 'no email address' : c.canSee === false ? 'cannot see this document' : '');
// an Order Contact as a recipient on the prepare screen
export const fromContact = (c) => ({ profileId: c.key, key: c.key, name: c.name, email: normEmail(c.email), roleLabel: c.roleLabel || '', login: !!c.login, manual: false });
// + Add Recipient: '' when the name and email can be used
export function checkManual({ name, email } = {}, current = []) {
  if (cleanName(name).length < 2) return 'Type the recipient\'s name.';
  const e = normEmail(email); if (!EMAIL_RE.test(e) || e.length > 254) return 'Type a valid email address.';
  if ((current || []).some((r) => normEmail(r.email) === e)) return 'This person is already a recipient on this document.';
  if ((current || []).length >= MAX_RECIPIENTS) return `Use at most ${MAX_RECIPIENTS} recipients on one document.`;
  return '';
}
export const manualRecipient = ({ name, email }, seq) => ({ profileId: `m${seq}`, key: '', name: cleanName(name), email: normEmail(email), roleLabel: 'Recipient', login: false, manual: true });
// "Save to Order Contacts": first and last name for the existing Add contact path
export function splitName(name) { const parts = cleanName(name).split(' '); return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') }; }
// signing order: move one recipient up (-1) or down (+1)
export function moveRecipient(list, ref, dir) {
  const out = (list || []).slice(); const i = out.findIndex((r) => r.profileId === ref); const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]]; return out;
}
// the recipients actually signing: the ones with boxes (all of them when no boxes are placed: each gets the default boxes)
export const usedRecipients = (list, fields) => (list || []).filter((r) => !(fields || []).length || fields.some((f) => f && f.signerId === r.profileId));
// before Send: '' when fine
export function checkRecipients(list, fields) {
  const used = usedRecipients(list, fields);
  if (!used.length) return 'Place a Sign here field and pick who signs it.';
  if (used.length > MAX_RECIPIENTS) return `Use at most ${MAX_RECIPIENTS} recipients on one document.`;
  const seen = new Set(); for (const r of used) { const e = normEmail(r.email); if (e && seen.has(e)) return `${r.name} is on this document twice. Use one recipient per person.`; if (e) seen.add(e); }
  return '';
}
// what esign_send gets: [{ ref, key } | { ref, key: '', name, email }] with order 1..n when "Set signing order" is on
export function sendRecipients(list, fields, signingOrder = false) {
  return usedRecipients(list, fields).map((r, i) => ({ ref: r.profileId, key: r.key || '', ...(r.key ? {} : { name: r.name, email: normEmail(r.email) }), ...(signingOrder ? { order: i + 1 } : {}) }));
}
