/* JN-CRM-SIG-TEMPLATE-SWAP (tracker row 735). Janine Santos confirmed Dec 29 2026, 5:53 PM ET (Gmail 1a2c402b353b1eb8):
 * inserting a template replaces the whole Send Email body, including text already typed, and removes the saved
 * signature even when the template has no signature. A template that uses ${User Signature} keeps its own signature.
 * Harness copied from test/test-crm-send-email-template.js. Fake client only. No network and no database.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-crm-template-replaces-body.js
 * (original header of the copied harness follows)
 * JN-CRM-CC-1 (tracker row 470). Janine Santos, Nov 24 2026, 6:06 PM ET.
 * On a Client she clicked Send Email, then Insert Template, and the toast said
 * there are no report templates. Same window for Leads, Companies, Opportunities, and Deals.
 * Cc typed in that window must be stored and shown on the record's email history.
 * Fake client only. No network and no database.
 * Run: unshare -rn node --import ./test/register-supabase-fake.mjs test/test-crm-send-email-template.js */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.getSelection = () => ({ rangeCount: 0, removeAllRanges() {}, addRange() {}, getRangeAt() { return null; } });
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.confirm = () => false;
document.execCommand = () => false;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const local = mem(); const session = mem();
window.localStorage = local; window.sessionStorage = session;
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = session;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.confirm = window.confirm;

const { crmSupabase } = await import('../js/data/supabase-crm.js');
const { sendEmailBtn, wireSendEmail, composeOverlay, closeCompose, emailsCard, wireEmails } = await import('../js/pages/crm-compose.js');
const { toText, closeModal } = await import('../js/ui.js');

const CONTACT = 'c1';
const LEAD = 'lead-1';
const ACCOUNT = 'co-1';
const OPP = 'opp-1';
const DEAL = 'deal-1';
const REPORT = 'rpt-1';
const ME = { id: 'u-sales', role: 'Sales Person', isAdmin: false, canEdit: true, email: 'janine@example.test', firstName: 'Janine', lastName: 'Santos' };

const contact = { id: CONTACT, name: 'Ada Buyer', firstName: 'Ada', lastName: 'Buyer', email: 'ada@example.test', phone: '3015550100', orders: [], salesReps: [], tags: [], accountId: ACCOUNT };
const lead = { id: LEAD, first_name: 'Rio', last_name: 'Seller', email: 'rio@example.test', phone: '', owner_id: ME.id, company: 'Harbor', source: 'Website', status: 'New' };
const account = { id: ACCOUNT, name: 'Harbor Realty', kind: 'brokerage', phone: '3015550199', website: 'https://harbor.example.test', city: 'Rockville', state: 'MD', owner_id: ME.id, ownerName: 'Janine Santos' };
const templates = [
  { id: 'tpl-lead', name: 'Lead hello', module: 'lead', folder_id: 'fold-1', personal_owner: null, subject: 'Hello lead', kind: 'html', status: 'active', retired_at: null, body: '<p>Lead note</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-plain2', name: 'Client follow up', module: 'contact', folder_id: 'fold-1', personal_owner: null, subject: 'Following up', kind: 'html', status: 'active', retired_at: null, body: '<p>Second template body</p><p>Talk soon</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-sig', name: 'Client thanks', module: 'contact', folder_id: 'fold-1', personal_owner: null, subject: 'Thank you', kind: 'html', status: 'active', retired_at: null, body: '<p>Thank you for choosing us.</p><p>Best,<br>${User Signature}</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-contact', name: 'Client hello', module: 'contact', folder_id: 'fold-1', personal_owner: null, subject: 'Hello client', kind: 'html', status: 'active', retired_at: null, body: '<p>Client note</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-account', name: 'Company hello', module: 'account', folder_id: 'fold-1', personal_owner: null, subject: 'Hello company', kind: 'html', status: 'active', retired_at: null, body: '<p>Company note</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-opp', name: 'Opportunity hello', module: 'opportunity', folder_id: 'fold-1', personal_owner: null, subject: 'Hello opportunity', kind: 'html', status: 'active', retired_at: null, body: '<p>Opportunity note</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
  { id: 'tpl-deal', name: 'Deal hello', module: 'deal', folder_id: 'fold-1', personal_owner: null, subject: 'Hello deal', kind: 'html', status: 'active', retired_at: null, body: '<p>Deal note</p>', blocks: [], page_bg: '', created_by: ME.id, created_at: '2026-11-01T00:00:00Z', modified_by: ME.id, modified_at: '2026-11-01T00:00:00Z' },
];

let fail = 0;
const check = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
const unwrap = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : r; };

function client() {
  const db = {
    crm_emails: [],
    crm_email_templates: templates.map((t) => ({ ...t })),
    crm_email_folders: [{ id: 'fold-1', name: 'Welcome' }],
    crm_email_favorites: [],
    crm_email_template_files: [],
    crm_user_signatures: [],
    crm_leads: [{ ...lead }],
    crm_opportunities: [{ id: OPP, name: 'Harbor referrals', stage: 'Qualification', contact_id: CONTACT, account_id: ACCOUNT, owner_id: ME.id, est_volume: 120000, expected_close: '2026-12-15' }],
    crm_activities: [],
    crm_attachments: [],
    contacts: [{ id: CONTACT, first_name: 'Ada', last_name: 'Buyer' }],
    crm_accounts: [{ id: ACCOUNT, name: 'Harbor Realty' }],
  };
  let n = 0;
  const from = (table) => {
    const q = { filters: [], order: null, inserted: null };
    const matched = () => {
      let rows = (db[table] || []).slice();
      for (const f of q.filters) {
        if (f.type === 'eq') rows = rows.filter((r) => r[f.col] === f.val);
        if (f.type === 'in') rows = rows.filter((r) => (f.val || []).includes(r[f.col]));
      }
      if (q.order) {
        const { col, asc } = q.order;
        rows.sort((a, b) => String(a[col] || '').localeCompare(String(b[col] || '')) * (asc ? 1 : -1));
      }
      return rows;
    };
    const api = {
      select() { return api; },
      eq(col, val) { q.filters.push({ type: 'eq', col, val }); return api; },
      in(col, val) { q.filters.push({ type: 'in', col, val }); return api; },
      is() { return api; },
      order(col, opts = {}) { q.order = { col, asc: opts.ascending !== false }; return api; },
      insert(row) {
        const saved = { id: 'em-' + (++n), created_at: '2026-11-24T23:06:00Z', ...row };
        (db[table] ||= []).push(saved);
        q.inserted = saved;
        return api;
      },
      maybeSingle() { const rows = q.inserted ? [q.inserted] : matched(); return Promise.resolve({ data: rows[0] || null, error: null }); },
      single() { const rows = q.inserted ? [q.inserted] : matched(); return Promise.resolve({ data: rows[0] || null, error: rows[0] ? null : { message: 'No row' } }); },
      then(res, rej) { return Promise.resolve({ data: q.inserted ? [q.inserted] : matched(), error: null }).then(res, rej); },
    };
    return api;
  };
  const sb = {
    from,
    rpc: async (name, args = {}) => {
      if (name === 'crm_contact_list') return { data: [{ ...contact }], error: null };
      if (name === 'crm_contact_detail') return { data: { ...contact, orders: [] }, error: null };
      if (name === 'crm_account_list') return { data: [{ ...account }], error: null };
      if (name === 'crm_account_detail') return { data: { contactList: [], orders: [] }, error: null };
      if (name === 'crm_owners' || name === 'crm_assignees') return { data: [{ id: ME.id, name: 'Janine Santos', role: ME.role }], error: null };
      if (name === 'crm_settings') return { data: null, error: null };
      if (name === 'crm_invited_meetings') return { data: [], error: null };
      if (name === 'deal_contacts') return { data: [{ role: 'Client', first_name: 'Ada', last_name: 'Buyer', email: 'ada@example.test', contact_id: CONTACT, contact_hidden: false }], error: null };
      if (name === 'crm_deal_one') return { data: { id: DEAL, name: '1 Main St', fileNumber: 'MD-1', propertyAddress: '1 Main St', stage: 'Open', status: 'Open', amount: 1000, state: 'MD' }, error: null };
      if (name === 'crm_deals') return { data: [{ id: DEAL, name: '1 Main St', fileNumber: 'MD-1', stage: 'Open', status: 'Open' }], error: null };
      return { data: [], error: null, args };
    },
  };
  return { sb, db };
}

function apiFrom() {
  const made = client();
  const me = async () => ({ ...ME });
  const api = crmSupabase({ sb: made.sb, ok: unwrap, camel, me, flags: { crm: true } });
  return { api, db: made.db };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 8; i++) await tick(); }
const toastText = () => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent || '').join(' | ');
function clearUi() {
  closeCompose(); closeModal();
  const box = document.getElementById('toasts'); if (box) box.remove();
  document.body.innerHTML = '';
}

const REPORT_TOAST = 'there are no report templates yet';

async function openSend(api, entity, id) {
  clearUi();
  const host = document.createElement('div');
  host.innerHTML = toText(sendEmailBtn(entity, id, ME));
  document.body.appendChild(host);
  wireSendEmail(host, api, ME, () => {});
  const btn = host.querySelector('[data-send-email]');
  check(btn && btn.getAttribute('data-send-email') === `${entity}:${id}`, `Send Email on a ${entity} record is labeled ${entity}:${id}`);
  btn.click();
  await settle();
  return document.getElementById('compose-overlay');
}

async function insertTemplate(overlay, { pick, label, absent }) {
  overlay.querySelector('[data-insert-template]').click();
  await settle();
  const said = toastText();
  const modal = document.getElementById('modal');
  const text = modal ? modal.textContent : '';
  check(!said.includes(REPORT_TOAST) && !!modal && text.includes(label) && text.includes(pick) && !text.includes(absent), `Insert Template on ${label} opens that module's templates (${said || 'no toast'})`);
  const link = modal && [...modal.querySelectorAll('[data-pick-tpl]')].find((a) => a.getAttribute('data-pick-tpl'));
  if (link) { link.click(); await settle(); }
  return overlay.querySelector('[data-compose-subject]');
}


const SIG = '<p><strong>Janine Santos SIGMARK</strong><br>CLA Title &amp; Escrow (fake)</p>';
const bodyOf = (o) => o.querySelector('[data-rte="compose"]').innerHTML;
const count = (s, sub) => s.split(sub).length - 1;

async function pickTemplate(overlay, name) {
  overlay.querySelector('[data-insert-template]').click();
  await settle();
  const modal = document.getElementById('modal');
  const link = modal && [...modal.querySelectorAll('[data-pick-tpl]')].find((a) => a.textContent.trim() === name);
  check(!!link, 'the Select Template list offers "' + name + '"');
  if (link) { link.click(); await settle(); }
}

const { api, db } = apiFrom();
db.crm_user_signatures.push({ user_id: ME.id, html: SIG, modified_at: '2026-12-01T00:00:00Z' });

// 1. template with no signature replaces typed text and removes the saved signature
const w = await openSend(api, 'contact', CONTACT);
const start = bodyOf(w);
check(start.includes('SIGMARK'), 'a new email starts with the saved signature');
const ed = w.querySelector('[data-rte="compose"]');
ed.innerHTML = '<p>TYPED TEXT already written</p>' + start;
await pickTemplate(w, 'Client hello');
let b = bodyOf(w);
check(b.includes('Client note'), 'the template text is in the body');
check(!b.includes('TYPED TEXT'), 'inserting a template replaces text the user already typed');
check(!b.includes('SIGMARK'), 'the saved signature is removed even though the template has no signature');
check(w.querySelector('[data-compose-subject]').value === 'Hello client', 'the template still fills the subject');

// 2. a second template replaces the first
await pickTemplate(w, 'Client follow up');
b = bodyOf(w);
check(b.includes('Second template body') && b.includes('Talk soon'), 'the second template content is kept intact');
check(!b.includes('Client note'), 'inserting a second template replaces the first');
check(!b.includes('SIGMARK'), 'the saved signature stays removed after a second template');
check(w.querySelector('[data-compose-subject]').value === 'Following up', 'the second template fills the subject');

// 3. a template that carries its own signature keeps it, exactly once
await pickTemplate(w, 'Client thanks');
b = bodyOf(w);
check(b.includes('Thank you for choosing us.'), 'a template with its own signature keeps its text');
check(count(b, 'SIGMARK') === 1, 'the template own signature appears exactly once (' + count(b, 'SIGMARK') + ')');
check(!b.includes('Second template body'), 'the earlier template is replaced');

// 4. back to a template without a signature: no signature at all
await pickTemplate(w, 'Client hello');
b = bodyOf(w);
check(b.includes('Client note') && !b.includes('SIGMARK'), 'switching to a template without a signature leaves no signature');

// 5. Send still only saves a draft (nothing is sent)
w.querySelector('[data-send-now]').click();
await settle();
const saved = db.crm_emails.find((r) => r.entity === 'contact' && r.entity_id === CONTACT);
check(saved && saved.status === 'drafted', 'Send still saves the email as Drafted (not sent)');
const savedHtml = saved ? String(saved.body_html || saved.html || '') : '';
check(savedHtml.includes('Client note') && !savedHtml.includes('SIGMARK'), 'the saved draft holds the template body without the removed signature');

// 6. with no saved signature, the template still replaces typed text
clearUi();
db.crm_user_signatures.length = 0;
const w2 = await openSend(api, 'contact', CONTACT);
w2.querySelector('[data-rte="compose"]').innerHTML = '<p>TYPED AGAIN</p>';
await pickTemplate(w2, 'Client hello');
b = bodyOf(w2);
check(b.includes('Client note') && !b.includes('TYPED AGAIN'), 'with no saved signature the template still replaces typed text');

clearUi();
console.log(fail ? fail + ' failed' : 'crm template replaces body passed');
if (fail) process.exit(1);
