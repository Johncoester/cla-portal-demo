/* FF-122b (Francis Santos, retest email Dec 14 2026 4:17 PM ET, Gmail 1a2766b2fc4653ef):
   CLA tools > Prorations comes back, read-only, for the Sales Person role only. */
import { readFileSync } from 'node:fs';
import { staffDealNav } from '../js/file-sidebar.js';
import { acctCanEdit } from '../js/data/accounting.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const lbl = (id, label) => label;
const tip = () => '';
const betaTag = () => '';
const link = (tab, label) => `<li class="nav-item"><a class="nav-link" href="#/deals/deal-1/${tab}">${label}</a></li>`;
const nav = (extra) => String(staffDealNav({
  dealId: 'deal-1', tab: 'overview', view: '', section: '', focus: '',
  link, lbl, tip, betaTag,
  titleOn: true, policyOn: true, wiresOn: true, fundingOn: true,
  payoffsReach: false, payoffsOn: true, postClosingOn: true, recordingOn: true,
  acctBeta: false, titleBeta: false, payoffsBeta: false, fundingBeta: false, wiresBeta: false, policyBeta: false,
  ...extra,
}));
const toolsOf = (m) => m.slice(m.indexOf('data-nav-section="tools"'));

// The shell decides the flag exactly as app.js passes it; mirror that rule here and pin the source.
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
ok(app.includes("salesProrations: u.role === 'Sales Person' && !u.isAdmin"), 'the shell shows the link only for the Sales Person role without Admin access');
const flag = (u) => u.role === 'Sales Person' && !u.isAdmin;

const sales = nav({ salesProrations: flag({ role: 'Sales Person' }) });
ok(toolsOf(sales).includes('data-nav-prorations') && toolsOf(sales).includes('>Prorations<'), 'a Sales Person sees Prorations under CLA tools');
ok(!sales.includes('data-nav-taxes'), 'a Sales Person still does not see Taxes & Prorations (unchanged access)');

const processor = nav({ payoffsReach: true, salesProrations: flag({ role: 'Processor' }) });
ok(!processor.includes('data-nav-prorations') && processor.includes('data-nav-taxes'), 'a Processor does not see CLA tools > Prorations and keeps General > Taxes & Prorations');
for (const role of ['Preprocessor', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin']) {
  ok(!nav({ salesProrations: flag({ role }) }).includes('data-nav-prorations'), `a ${role} does not see CLA tools > Prorations`);
}
ok(!nav({ payoffsReach: true, salesProrations: flag({ role: 'Sales Person', isAdmin: true }) }).includes('data-nav-prorations'), 'a Sales Person with Admin access does not see it (admins use Taxes & Prorations)');
ok(!nav({}).includes('data-nav-prorations'), 'without the flag the link is not drawn');

// Read-only: the Prorations page draws Edit / Retire / Restore and the add form only when acc.canEdit.
ok(!acctCanEdit({ role: 'Sales Person', status: 'active' }), 'a Sales Person cannot edit Accounting, so the Prorations page is read-only for them');
const page = readFileSync(new URL('../js/pages/dealaccounting-prorations.js', import.meta.url), 'utf8');
ok(page.includes('acc.canEdit ? prorationForm(acc)') && page.includes('data-readonly-note'), 'the Prorations page shows the add form only to editors and a read-only note otherwise');
ok(page.includes('acc.canEdit ? (e.retired ?'), 'Edit / Restore buttons show only to editors');

console.log(fail ? fail + ' failed' : 'ff-122b passed');
