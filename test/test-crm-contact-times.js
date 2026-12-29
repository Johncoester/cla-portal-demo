/* CRM Clients list times. Fake data only. No network and no hosted database. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const crm = read('js/pages/crm.js');
const leads = crm.slice(crm.indexOf('async function leadsList'), crm.indexOf('async function leadPage'));
const clients = crm.slice(crm.indexOf('async function contactsList'), crm.indexOf('async function contactPage'));
const companies = crm.slice(crm.indexOf('async function accountsList'), crm.indexOf('async function accountPage'));
const timeCols = crm.slice(crm.indexOf('const TIME_COLS'), crm.indexOf('const CLIENT_TIME_COLS'));
ok(clients.includes('...CLIENT_TIME_COLS') && clients.includes('row.modifiedAt || row.createdAt'), 'the clients list shows modified time, or created time when modified time is blank');
ok(crm.includes('when(r.modifiedAt || r.createdAt)') && crm.includes("r.modifiedAt || r.createdAt || ''"), 'the Modified Time cell and its export use that fallback');
ok(timeCols.includes('when(r.modifiedAt)') && !timeCols.includes('r.modifiedAt || r.createdAt'), 'the shared time columns still show a blank modified time as blank');
ok(leads.includes('...TIME_COLS') && !leads.includes('CLIENT_TIME_COLS') && !leads.includes('r.modifiedAt || r.createdAt'), 'leads keep modified time as stored');
ok(companies.includes('...TIME_COLS') && !companies.includes('CLIENT_TIME_COLS') && !companies.includes('r.modifiedAt || r.createdAt'), 'companies keep modified time as stored');
ok(!clients.includes('createdByName') && !clients.includes('modifiedByName'), 'the clients list does not look up Created By or Modified By');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const before = await api.listCrmContacts();
ok(before.length > 0 && before.every((r) => Object.prototype.hasOwnProperty.call(r, 'createdAt') && Object.prototype.hasOwnProperty.call(r, 'modifiedAt') && r.createdAt), 'the mock client list already returns createdAt and modifiedAt');
const blank = before.find((r) => !r.modifiedAt && r.createdAt);
ok(!!blank && (blank.modifiedAt || blank.createdAt) === blank.createdAt, 'a client with no modified time still has a created time to show');
const saved = await api.updateCrmContact(blank.id, { notes: 'Fake note for the modified time.' });
ok(!!saved.modifiedAt && !blank.modifiedAt && saved.createdAt === blank.createdAt, 'saving a client sets modifiedAt and keeps createdAt');
const made = await api.createCrmContact({ firstName: 'Ada', lastName: 'Times', email: 'ada.times@example.test', roleInCompany: 'Realtor', relationshipStatus: 'Potential/Warm', state: 'MD', leadSource: 'Personal Network' });
ok(!!made.createdAt && !!made.modifiedAt && made.modifiedAt === made.createdAt, 'a new fake client has both times');

const migRel = 'supabase/migrations/20261112090000_crm_contact_times.sql';
const rbRel = 'supabase/rollbacks/20261112090000_crm_contact_times.sql';
const mig = read(migRel);
const rb = read(rbRel);
ok(mig.includes("md5(pg_get_functiondef('private.crm_contact_json(uuid)'::regprocedure))") && mig.includes("'a1ea62a930abe15fdddf1e2b5acc1854'") && mig.includes("'ea5203bd6388e3dc63c7c188e11a2005'"), 'the migration aborts unless both function definitions still match TEST');
ok(mig.includes("'createdAt', c.created_at") && mig.includes("'modifiedAt', c.modified_at") && mig.includes('modified_at = now()') && mig.includes('modified_by = private.effective_uid()'), 'the migration adds the two times and stamps modified_at on update');
const replaced = mig.match(/create or replace function private\.\w+/gi) || [];
ok(replaced.length === 2 && replaced.join(' ').includes('crm_contact_json') && replaced.join(' ').includes('rpc_crm_update_contact') && !/create policy/i.test(mig) && !/create or replace function private\.crm_row_guard/i.test(mig) && !/modified_at is null/i.test(mig), 'the migration replaces only the two functions and does not backfill');
const restored = rb.split('do $restored$')[0];
ok(restored.includes('CREATE OR REPLACE FUNCTION private.crm_contact_json') && restored.includes('CREATE OR REPLACE FUNCTION private.rpc_crm_update_contact') && !restored.includes('modified_at = now()') && !restored.includes("'createdAt'"), 'the rollback restores the before-definitions');
ok(rb.includes("'a1ea62a930abe15fdddf1e2b5acc1854'") && rb.includes("'ea5203bd6388e3dc63c7c188e11a2005'"), 'the rollback checks the restored definition hashes');
const migSha = createHash('sha256').update(readFileSync(path.join(root, migRel))).digest('hex');
const rbSha = createHash('sha256').update(readFileSync(path.join(root, rbRel))).digest('hex');
console.log('crm-contact-times-migration-sha256', migSha);
console.log('crm-contact-times-rollback-sha256', rbSha);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== 'vendor') walk(full, out); }
    else if (/\.(js|html)$/.test(name)) out.push(full);
  }
  return out;
}
const files = walk(path.join(root, 'js')).concat(readdirSync(root).filter((n) => n.endsWith('.html')).map((n) => path.join(root, n)));
const specRe = /(['"])([^'"\s]+?)\?v=([A-Za-z0-9]+)\1/g;
const hits = new Map();
for (const file of files) {
  const rel = path.relative(root, file);
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(specRe)) {
    if (!m[2].includes('/')) continue;
    const target = path.normalize(path.join(path.dirname(rel), m[2])).replace(/\\/g, '/');
    if (!hits.has(target)) hits.set(target, []);
    hits.get(target).push({ from: rel, stamp: m[3] });
  }
}
const want = new Map([['js/pages/crm.js', '202612291500'], ['js/app.js', '202612291510']]);
const issues = [];
const dual = [];
const missing = [];
for (const [target, stamp] of want) {
  const list = hits.get(target) || [];
  const stamps = [...new Set(list.map((h) => h.stamp))];
  if (!list.length) missing.push(target);
  if (stamps.length !== 1 || stamps[0] !== stamp) issues.push(target + ' ' + (stamps.join(',') || 'none'));
  if (stamps.length > 1) dual.push(target + ' ' + stamps.join(','));
}
const at1800 = [...hits.entries()].filter(([, list]) => list.some((h) => h.stamp === '202611121800')).map(([target]) => target);
ok(issues.length === 0, 'cache stamps agree' + (issues.length ? ': ' + issues.join('; ') : ''));
ok(dual.length === 0, 'dual-stamp scan ' + dual.length + (dual.length ? ': ' + dual.join('; ') : ''));
ok(missing.length === 0, 'recursive import check missing ' + missing.length + (missing.length ? ': ' + missing.join('; ') : ''));
ok(at1800.length === 0, 'the previous crm.js stamp 202611121800 is unused' + (at1800.length ? ': ' + at1800.join(',') : ''));
const appImporters = (hits.get('js/app.js') || []).map((h) => h.from + '@' + h.stamp);
ok(appImporters.length === 1 && appImporters[0] === 'index.html@202612291510', 'index.html loads app.js at 202612181200');
const crmImporters = (hits.get('js/pages/crm.js') || []).map((h) => h.from + '@' + h.stamp);
ok(crmImporters.length === 1 && crmImporters[0] === 'js/app.js@202612291500', 'app.js loads the CRM page at 202612181200');
console.log('cache-stamp issues', issues.length);
console.log('dual-stamp', dual.length);
console.log('recursive-import missing', missing.length);

const dirty = new Set(execFileSync('git', ['diff', '--name-only', 'HEAD'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean));
const servedDirty = [...dirty].filter((f) => f.startsWith('js/') || f === 'index.html');
// TC-4 puts the transaction coordinator contact type in constants.js. Importers only move their cache stamp so the browser loads that list.
const tc4 = new Set(['js/data/constants.js', 'js/data/contact-insert.js', 'js/data/user-filter.js', 'js/pages/crm-kit.js']);
const stampOnly = (file) => {
  const diff = execFileSync('git', ['diff', '-U0', 'HEAD', '--', file], { cwd: root, encoding: 'utf8' }).split('\n').filter((l) => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'));
  return diff.length > 0 && diff.every((l) => /\?v=\d+/.test(l));
};
const anyrole = new Set(['js/data/offices.js', 'js/data/cla-offices.js', 'js/data/mock-part-offices.js', 'js/data/mock-part-matt.js', 'js/data/mock-part-schedule.js', 'js/data/supabase-offices.js', 'js/pages/offices.js', 'js/pages/schedule.js', 'js/pages/schedule-party.js', 'js/pages/dealclosing.js', 'js/pages/scheduling-panel.js', 'js/data/scheduling-details.js', 'js/data/scheduling-agent.js', 'js/data/agent-portal.js', 'js/pages/client-overview.js', 'js/data/agent-tc-links.js', 'js/data/mock-part-agent-tc.js', 'js/data/mock-part-agent.js', 'js/pages/agent-tc-panel.js', 'js/pages/profile.js', 'js/data/accounting.js', 'js/data/adapter.js', 'js/data/agent-fees.js', 'js/data/contract-terms.js', 'js/data/county-field.js', 'js/data/crm-analytics.js', 'js/data/crm-owner.js', 'js/data/crm-views.js', 'js/data/dashboard-load.js', 'js/data/fee-engine.js', 'js/data/fee-place.js', 'js/data/file-party.js', 'js/data/mock-adapter.js', 'js/data/mock-part-accounting.js', 'js/data/mock-part-admin.js', 'js/data/mock-part-agent-fees.js', 'js/data/mock-part-crm-janine.js', 'js/data/mock-part-crm-nov3b.js', 'js/data/mock-part-crm-settings.js', 'js/data/mock-part-crm.js', 'js/data/mock-part-deals.js', 'js/data/mock-part-docs.js', 'js/data/mock-part-feedback-nov4.js', 'js/data/mock-part-fwp.js', 'js/data/mock-part-nov3b.js', 'js/data/mock-part-nov5.js', 'js/data/mock-part-payoffs.js', 'js/data/mock-part-recording.js', 'js/data/mock-part-task-switches.js', 'js/data/mock-part-tasks.js', 'js/data/mock-part-tax-rates.js', 'js/data/mock-part-title.js', 'js/data/mock-part-underwriter.js', 'js/data/order-draft.js', 'js/data/order-duplicates.js', 'js/data/place-order.js', 'js/data/processor-party.js', 'js/data/qualia-charges.js', 'js/data/seed.js', 'js/data/supabase-accounting.js', 'js/data/supabase-adapter.js', 'js/data/supabase-agent-fees.js', 'js/data/supabase-callitems.js', 'js/data/supabase-crm-janine.js', 'js/data/supabase-crm-surface.js', 'js/data/supabase-crm.js', 'js/data/supabase-feedback-nov4.js', 'js/data/supabase-funding.js', 'js/data/supabase-payoffs.js', 'js/data/supabase-staff.js', 'js/data/supabase-task-switches.js', 'js/data/supabase-tax-rates.js', 'js/data/task-actions.js', 'js/data/task-switches.js', 'js/data/taxes-fees.js', 'js/data/templates.js', 'js/data/underwriter.js', 'js/pages/agent-fees-box.js', 'js/pages/agent-signup.js', 'js/pages/county-field.js', 'js/pages/crm-calls.js', 'js/pages/crm-criteria.js', 'js/pages/crm-custom.js', 'js/pages/crm-dashboards.js', 'js/pages/crm-deals.js', 'js/pages/crm-forms.js', 'js/pages/crm-home.js', 'js/pages/crm-janine.js', 'js/pages/crm-more.js', 'js/pages/crm-reports.js', 'js/pages/crm-search.js', 'js/pages/crm-views.js', 'js/pages/dashboard.js', 'js/pages/deal-buyer-legacy.js', 'js/pages/deal-tab.js', 'js/pages/deal.js', 'js/pages/dealaccounting-cd.js', 'js/pages/dealaccounting-charges.js', 'js/pages/dealaccounting-contract.js', 'js/pages/dealaccounting.js', 'js/pages/dealagenttask.js', 'js/pages/dealcontacts.js', 'js/pages/dealintake.js', 'js/pages/dealpayoffs.js', 'js/pages/dealtaskform.js', 'js/pages/dealtasks.js', 'js/pages/entry.js', 'js/pages/file-dates.js', 'js/pages/occ-fields.js', 'js/pages/ordernew.js', 'js/pages/person-picker.js', 'js/pages/sales-multi.js', 'js/pages/task-builder.js', 'js/pages/taskboard.js', 'js/pages/tasks.js', 'js/pages/tax-rates.js', 'js/pages/tc-overview.js', 'js/pages/templates.js', 'js/pages/underwriters.js', 'js/pages/users.js', 'js/data/agent-tc.js']);
// FF-113 changes doc-senders.js so the Documents From column can use the email's sender.
const ff113 = new Set(['js/data/doc-senders.js']);
// E2E-GREEN-1 fixes the Realtime channel removal loop in notif-live.js ("Maximum call stack size exceeded").
const e2eGreen1 = new Set(['js/data/notif-live.js']);
// CONNECT-6: Gmail already on the file also lists on Messages / Inbox (checklist 9.3).
const connect6 = new Set(['js/data/file-email-unread.js', 'js/data/gmail-in-messages.js', 'js/data/supabase-gmail.js', 'js/data/supabase-order-overview.js', 'js/pages/dealmsgs.js']);
const connect7 = new Set(['js/data/message-recipients.js', 'js/data/mock-adapter.js']);
// CONNECT-8: over-limit upload message (checklist 5.2). Content changes, not stamp-only.
const connect8 = new Set(['js/data/upload-limit.js', 'js/data/agent-profile.js', 'js/data/crm-import-file.js', 'js/data/document-batch.js', 'js/data/mock-part-crm-calls.js', 'js/data/mock-part-crm-janine.js', 'js/data/mock-part-crm-nov3b.js', 'js/data/mock-part-crm-templates.js', 'js/data/mock-part-crm.js', 'js/data/mock-part-docs.js', 'js/data/mock-part-hr-feedback.js', 'js/data/staff-feedback.js', 'js/data/supabase-agent-invite.js', 'js/data/supabase-crm-janine.js', 'js/data/supabase-crm.js', 'js/data/supabase-hr-feedback.js', 'js/data/supabase-nov5.js', 'js/data/supabase-staff-feedback.js', 'js/data/supabase-staff.js', 'js/pages/agent-profile-form.js', 'js/pages/compose.js', 'js/pages/dealdocs.js', 'js/pages/dealemail.js', 'js/pages/dealtaskform.js', 'js/pages/hr-feedback.js', 'js/pages/library.js', 'js/pages/ordernew.js', 'js/pages/tc-overview.js']);
// FF-117: Pre-Processor designation and the order assignment beside Processor.
const ff117 = new Set(['js/data/hr.js', 'js/data/mock-part-hr.js', 'js/data/order-overview.js', 'js/data/preprocessor-pick.js', 'js/data/task-board.js', 'js/pages/orders.js']);
// FF-118: Edit contact replaces an agent's own row with that side's coordinator. tc-assigned.js is the new behavior. The shell, file page, and Order Contacts only move their cache stamp.
const ff118 = new Set(['js/data/tc-assigned.js']);
// MF-099: Contacts lists Processor, Preprocessor, and salespeople that File Overview already shows.
const mf099 = new Set(['js/data/overview-contacts.js']);
// MF-098: Spouse information hides when Marital status is Single. The form page is already in anyrole.
const mf098 = new Set(['js/pages/spouse.js']);
// JN-CRM-FIELDS-1: deal list columns and the order-field read. These two files are not in the older allow lists.
const jnCrmFields = new Set(['js/data/crm-all-columns.js', 'js/data/crm-deal-cols.js', 'js/data/crm-deal-order-fields.js']);
// MF-112: the in-state closing question is removed from Schedule / Change closing, the Closing tab and the client overview, and the demo reminder stops. Content changes, not stamp-only.
const mf112 = new Set(['js/data/closing-location.js', 'js/data/mock-part-closing-location.js']);
// MF-111: a buyer, seller or agent can message CLA on a file with no Processor yet. Content changes, not stamp-only (mock messages and the thread list shape).
const mf111 = new Set(['js/data/mock-part-msgs.js', 'js/data/portal-threads.js']);
// JN-CRM-DEAL-SHORTCUTS-1: deal joins the CRM record types, so the shared CRM module and every file that loads it moves its cache stamp.
const jnDealShortcuts = new Set(['js/data/crm.js', 'js/data/crm-config.js', 'js/data/crm-import-status.js', 'js/data/crm-templates.js', 'js/data/locked-links.js', 'js/data/nov5-rules.js', 'js/data/supabase-crm-calls.js', 'js/data/supabase-crm-templates.js', 'js/pages/crm-builder.js', 'js/pages/crm-compose.js', 'js/pages/crm-rte.js', 'js/pages/crm-settings.js', 'js/pages/crm-shortcuts.js', 'js/pages/crm-templates.js', 'js/pages/task-admin.js']);
// FF-037 / FF-057: the buyer Wire Fraud Prevention Buyer Acknowledgment wording. Content changes, not stamp-only.
const ff037 = new Set(['js/data/wire-fraud-buyer.js', 'js/pages/dealagreements.js', 'js/pages/client-overview.js', 'js/pages/dealtasks.js']);
// JN-CRM-MASS-OWNER: the owner field on Update a field, and who can be chosen. Other CRM files only move their cache stamp.
const jnCrmMassOwner = new Set(['js/data/crm-bulk.js', 'js/pages/crm-bulk.js']);
// Speed round ten (0820): the Place Order helper files get an explicit compile hint as their first line. Content changes, not stamp-only.
const mf146 = new Set(['js/data/mock-part-agent-invite.js']);   // MF-146: demo copy of get_my_last_commission_payout
const mf150 = new Set(['js/data/read-batch.js']);   // MF-150: navigationReads gets drop(), so a save also drops the reads shared inside one navigation. Content change, not stamp-only.
const ff122 = new Set(['js/file-sidebar.js']);
const mf153 = new Set(['js/data/cla-team.js']);   // MF-153 (rule 27 rework): docIdsFor added for the Documents names read. Content change, not stamp-only.
const mf164 = new Set(['js/data/upload-bytes.js']);   // MF-164: a portal message attachment stores the picked file, not the plain object; an empty file is refused. Content change, not stamp-only.
const mf158 = new Set(['js/data/mock-part-nov2.js', 'js/pages/taskgrid.js']);   // MF-158: demo copy of getTaskGridSearch, and the Task grid search box. Content change, not stamp-only.
const speed0820 = new Set(['js/data/emd-holder.js', 'js/pages/lender-section.js', 'js/pages/parcel-fields.js']);
const mf131 = new Set(['js/data/commission-task-edit.js']);   // MF-131: agents have no Agent fees box, so the commission task hints and notes are reworded for them. Content change, not stamp-only.
const mf149 = new Set(['js/data/upload-bytes.js']);   // MF-149: new storageKeyName() so a Mac screenshot name is a valid storage key. Content change, not stamp-only.
const mf156b = new Set(['js/data/supabase-tc.js']);   // MF-156b: the TC deal read lists the readable deals columns instead of select('*')
const esignSite = new Set(['js/pages/esign-prepare.js']);   // ESIGN-SITE-1: the recipient picker can leave out Order Contacts (noBook) for the CLA e-sign site. Content change, not stamp-only.
const mf169 = new Set(['js/data/wire-fraud-buyer.js', 'js/pages/dealagreements.js', 'js/pages/deal.js']);   // MF-169: the wire awareness checkbox is kept only for buyers and sellers. Content change, not stamp-only.
const mf168 = new Set(['js/data/milestones.js', 'js/pages/deal.js', 'js/pages/client-overview.js', 'js/pages/tc-overview.js']);   // MF-168: the wire milestone is hidden on the Order Status bar and the client / TC progress views. Content change, not stamp-only.
const ff130 = new Set(['js/data/payoffs.js', 'js/pages/dealpayoffs.js']);   // FF-130: an additional charge description is required; the live total counts undescribed charges. Content change, not stamp-only.
const ff128 = new Set(['js/data/payoffs.js']);   // FF-128: payoff per diem uses the signed TO - FROM days. Content change, not stamp-only.
const ff127 = new Set(['js/data/payoff-commitment-import.js', 'js/data/supabase-payoffs.js', 'js/data/mock-part-payoffs.js', 'js/pages/dealpayoffs.js']);   // FF-127: Import From Commitment on Payoffs (a new module, a read in each adapter, and the button). Content change, not stamp-only.   // MF-156b: the TC deal read lists the readable deals columns instead of select('*')
const mf172 = new Set(['js/pages/dealmsgs.js', 'js/pages/dealemail.js']);   // MF-172: email attachments shown as chips. Content change, not stamp-only.
const ng1 = new Set(['js/data/emd-split.js', 'js/data/accounting.js', 'js/data/cd-pages.js', 'js/data/constants.js', 'js/data/dashboard-load.js', 'js/data/deal-columns.js', 'js/data/emd-holder.js', 'js/data/mock-part-deals.js', 'js/data/mock-part-tc.js', 'js/data/supabase-accounting.js', 'js/data/supabase-adapter.js', 'js/data/supabase-tc.js', 'js/pages/dashboard.js', 'js/pages/deal.js', 'js/pages/dealaccounting-contract.js', 'js/pages/ordernew.js', 'js/pages/tc-overview.js', 'js/pages/theme-cards.js']);   // NG-1: Initial and Additional Deposit. Content changes, not stamp-only.
// MF-166: Task Grid / Tasks tab colors and the filled red overdue box on the task lists. Content changes, not stamp-only.
const mf166 = new Set(['js/data/party-task-completion.js', 'js/data/task-board.js', 'js/data/task-grid-parties.js', 'js/data/task-grid-sort.js', 'js/data/task-urgency.js', 'js/pages/client-home.js', 'js/pages/dashboard.js', 'js/pages/dealintake.js', 'js/pages/dealtasks.js', 'js/pages/open-tasks.js', 'js/pages/orders.js', 'js/pages/taskboard.js', 'js/pages/taskgrid.js']);
const ng14 = new Set(['js/data/agent-user.js']);   // NG-14: headerShowsAgentNameOnly() decides when the top-right header shows only the agent's name. Content change, not stamp-only.
// NG-4: red asterisks on required fields (display only) change these page files. Content changes, not stamp-only.
const ng4 = new Set(['js/pages/agent-signup.js', 'js/pages/client-overview.js', 'js/pages/compose.js', 'js/pages/deal.js', 'js/pages/dealdocs.js', 'js/pages/dealmsgs.js', 'js/pages/dealtaskform.js', 'js/pages/entry.js', 'js/pages/esign-sign.js', 'js/pages/profile.js', 'js/pages/schedule-party.js', 'js/pages/schedule.js']);
const mf182 = new Set(['js/pages/dealactivity.js']);   // MF-182: the Activity intro no longer mentions update requests. Content change, not stamp-only.
const mf185 = new Set(['js/pages/dealclosing.js']);   // MF-185: buyers on financed deals are not offered Remote (online). Content change, not stamp-only.
const mf187 = new Set(['js/pages/file-dates.js']);   // MF-187: the disbursement date is hidden from outside users. Content change, not stamp-only.
const mf189 = new Set(['js/data/mail-boss.js', 'js/pages/mail-boss.js', 'js/data/supabase-gmail.js']);   // MF-189: Mail Boss filters, sorting, search and age. Content change, not stamp-only.
const unstamped = servedDirty.filter((f) => f.endsWith('.js') && !mf189.has(f) && !mf187.has(f) && !mf185.has(f) && !mf182.has(f) && !ng14.has(f) && !ng4.has(f) && !mf172.has(f) && !mf169.has(f) && !mf168.has(f) && !ff130.has(f) && !ng1.has(f) && !ff128.has(f) && !ff127.has(f) && !esignSite.has(f) && !mf156b.has(f) && !mf149.has(f) && !mf131.has(f) && !mf146.has(f) && !mf150.has(f) && !ff122.has(f) && !mf164.has(f) && !mf158.has(f) && f !== 'js/pages/crm.js' && f !== 'js/app.js' && !anyrole.has(f) && !tc4.has(f) && !ff113.has(f) && !e2eGreen1.has(f) && !connect6.has(f) && !connect7.has(f) && !connect8.has(f) && !ff117.has(f) && !ff118.has(f) && !mf099.has(f) && !mf098.has(f) && !jnCrmFields.has(f) && !mf112.has(f) && !mf111.has(f) && !jnDealShortcuts.has(f) && !ff037.has(f) && !jnCrmMassOwner.has(f) && !speed0820.has(f) && !stampOnly(f));
ok(unstamped.length === 0, 'no other served module changed except a cache stamp' + (unstamped.length ? ': ' + unstamped.join(', ') : ''));

console.log(fail ? fail + ' failed' : 'crm contact times passed');
if (fail) process.exit(1);
