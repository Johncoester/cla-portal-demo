/* NG-4 (Nathaly Guerrero, Dec 16 2026, confirmed "Yes, confirmed" in Gmail 1a27feaf9bd7d706; buyer video Gmail 1a27fcde5cfd85ad).
 * "Set up your portal login" shows the red asterisk (<span class="req">*</span>, the same mark the intake forms use) on every required field.
 * Other buyer / seller forms that already require a field but showed no red asterisk now show one. No validation changed. Fake data only. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { TEMPLATE_DEFS, validateForm, fieldsForRole } from '../js/data/templates.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const dom = (h) => { const d = parseHTML('<!doctype html><html><body>' + toText(h) + '</body></html>').document; return d; };
const redStar = (label) => !!label && [...label.querySelectorAll('span.req')].some((s) => s.textContent.trim() === '*');
const labelOf = (root, sel) => { const el = root.querySelector(sel); return el ? el.closest('label') : null; };

// ---- "Set up your portal login" (buyer / seller invite link) ----
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const blank = await api.createContact({ firstName: 'Nora', lastName: 'Buyer', email: 'nora.buyer@example.test', contactType: 'buyer_seller' });
await api.addParticipant('deal-4', blank.id, 'Client-Buyer');
const made = await api.createPortalInvite({ dealId: 'deal-4', contactId: blank.id });
const token = String((made && (made.token || made.link)) || '').split('/').pop();
const signup = await import('../js/pages/agent-signup.js');
for (const mode of ['mock', 'supabase']) {
  const sp = await signup.render({ api: { ...api, mode, getAgentInvite: (t) => api.getAgentInvite(t) }, params: { token }, go: () => {} });
  const d = dom(sp.body);
  const form = d.querySelector('[data-client-signup]');
  ok(!!form, mode + ': the buyer invite link opens "Set up your portal login"');
  for (const [name, text] of [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['cellPhone', 'Cell phone']]) {
    ok(redStar(labelOf(d, '[data-client-signup] [name="' + name + '"]')), mode + ': ' + text + ' shows the red asterisk');
  }
  if (mode === 'supabase') {
    ok(redStar(labelOf(d, '[data-invite-password]')), 'supabase: Password shows the red asterisk');
    ok(redStar(labelOf(d, '[data-invite-password-2]')), 'supabase: Confirm password shows the red asterisk');
    ok(d.querySelectorAll('[data-client-signup] span.req').length === 6, 'supabase: exactly the six required fields are marked');
  }
}
// the agent invite form is not part of NG-4 and is unchanged
const agentSrc = readFileSync('js/pages/agent-signup.js', 'utf8');
const agentPart = agentSrc.slice(0, agentSrc.indexOf('function clientSignup'));
ok(!/span class="req"/.test(agentPart), 'the agent account setup form is left as it was');

// ---- intake task forms: every field the template marks required shows the red asterisk (buyer and seller) ----
const latest = {};
for (const t of TEMPLATE_DEFS) if (!latest[t.code] || latest[t.code].version < t.version) latest[t.code] = t;
for (const code of ['id_upload', 'personal_info', 'title_vesting', 'lender_info', 'hoa_info', 'mortgage_info', 'home_warranty', 'forwarding_address', 'seller_proceeds', 'commissions']) {
  const tp = latest[code];
  for (const role of tp.roles) {
    const fields = fieldsForRole(tp.fields, role);
    const t = { id: 't-' + code, templateCode: code, templateVersion: tp.version, assignedRole: role, fields, formData: {}, canFill: true, status: 'todo', documents: [] };
    const d = dom(intakeFormHtml(t, { page: true, state: 'MD' }));
    let missing = [];
    for (const f of fields) {
      if (!f.req || f.type === 'info') continue;
      const box = d.querySelector('.fld[data-k="' + f.k + '"]');
      if (!box || ![...box.querySelectorAll('span.req')].some((s) => s.textContent.trim() === '*')) missing.push(f.k);
    }
    ok(!missing.length, role + ' / ' + tp.title + ' (v' + tp.version + '): every required field shows the red asterisk' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
  }
}
// seller Outstanding Mortgage Information: completing needs at least one mortgage (unless "No mortgage" is ticked), so the list now carries the mark
{
  const tp = latest.mortgage_info; const fields = fieldsForRole(tp.fields, 'Client-Seller');
  const errs = validateForm(fields, { mortgages: '[]', other_mortgages: 'No' }, true).errors;
  ok(errs.some((e) => e.k === 'mortgages'), 'completing Outstanding Mortgage Information with no mortgage is refused (already required)');
  const d = dom(intakeFormHtml({ id: 't-m', templateCode: 'mortgage_info', assignedRole: 'Client-Seller', fields, formData: {}, canFill: true, status: 'todo' }, { page: true }));
  const box = d.querySelector('[data-mortgages]');
  ok(!!box && [...box.querySelectorAll('span.req')].some((s) => s.textContent.trim() === '*'), 'the seller mortgage list shows the red asterisk');
}
// NG-8 is separate: the Social Security number box is not changed here
const ssnSrc = readFileSync('js/pages/dealtaskform.js', 'utf8'); const ssnAt = ssnSrc.indexOf('data-buyer-ssn-box');
ok(ssnAt > 0 && !ssnSrc.slice(ssnAt, ssnAt + 200).includes('span class="req"'), 'the Social Security number box is unchanged (NG-8 is separate)');

// ---- other buyer / seller forms: each already-required field now has the red mark ----
const S = '<span class="req" aria-hidden="true">*</span>';
const has = (file, text, m) => ok(readFileSync(file, 'utf8').includes(text), m);
has('js/pages/deal.js', 'First Name ' + S + '<input name="firstName" required', 'Share Access: First Name has the red asterisk');
has('js/pages/deal.js', 'Last Name ' + S + '<input name="lastName" required', 'Share Access: Last Name has the red asterisk');
has('js/pages/deal.js', '>Email ' + S + '<input name="email" type="email" required maxlength="200"', 'Share Access: Email has the red asterisk');
has('js/pages/deal.js', 'Organization Permissions ' + S + '<select name="permission" required', 'Share Access: Organization Permissions has the red asterisk');
has('js/pages/client-overview.js', 'What would you like an update on? ' + S + '<select name="topic" required', 'Ask for an update: the topic has the red asterisk');
has('js/pages/profile.js', 'First name ' + S + '<input name="firstName" required', 'Profile Setting: First name has the red asterisk');
has('js/pages/compose.js', '>To ' + S + '<select name="to" required data-to', 'New Conversation: To has the red asterisk');
has('js/pages/dealmsgs.js', 'Subject ' + S + '<input name="subject" maxlength="150" required', 'Start a conversation: Subject has the red asterisk');
has('js/pages/dealmsgs.js', 'Message ' + S + '<textarea name="body" rows="4" maxlength="4000" required', 'Start a conversation: Message has the red asterisk');
has('js/pages/dealmsgs.js', 'Subject ' + S + '<input name="subject" maxlength="150" value="${reSubject', 'Reply: Subject has the red asterisk');
has('js/pages/dealmsgs.js', 'Message ' + S + '<textarea name="body" rows="5" maxlength="4000" required data-portal-reply-body', 'Reply: Message has the red asterisk');
has('js/pages/dealdocs.js', "typeFields('', !staffView)", 'Upload documents: Document type is marked for buyers, sellers and agents (who must pick one)');
has('js/pages/dealdocs.js', 'Document type${typeRequired ? raw(\' <span class="req"', 'Upload documents: the Document type mark is the red asterisk');
has('js/pages/dealdocs.js', '>Name ' + S + '<input name="docName"', 'Document details: Name has the red asterisk');
for (const f of ['js/pages/schedule.js', 'js/pages/schedule-party.js', 'js/pages/esign-sign.js']) {
  const src = readFileSync(f, 'utf8');
  ok(!/[\\w?.)] \\*<(input|select|textarea)/.test(src) && src.includes('<span class="req" aria-hidden="true">*</'), f + ': plain asterisks on required fields are now the red asterisk');
}
has('js/pages/entry.js', '>Email ' + S + '<input name="email" type="email" autocomplete="username" required', 'Sign in / reset: Email has the red asterisk');
has('js/pages/entry.js', '>Password ' + S + '<input name="password" type="password" autocomplete="current-password" required', 'Sign in: Password has the red asterisk');
has('js/pages/entry.js', 'New password ' + S + '<input name="password"', 'Choose a new password: New password has the red asterisk');

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
