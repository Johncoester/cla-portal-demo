/* FF-121 (Francis Santos, Dec 9 2026 6:28 PM ET, Gmail 1a25d2326bf0e5eb; confirmed Dec 10 2026 9:10 AM ET, Gmail 1a2604aa805ad7bb).
 * Brokerage and License ID are optional on the Commission information task, for the buyer agent and the listing agent.
 * Sample data only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { TEMPLATE_DEFS, validateForm, applyCommissionOptionalBrokerageLicense } from '../js/data/templates.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const bl = (fields) => (fields || []).filter((f) => f.k === 'brokerage' || f.k === 'license_id');

// 1. built-in template definitions: every commissions version
const defs = TEMPLATE_DEFS.filter((t) => t.code === 'commissions');
ok(defs.length >= 3 && defs.every((t) => bl(t.fields).length === 2 && bl(t.fields).every((f) => !f.req)),
  'every built-in Commission information version has Brokerage and License ID, both optional');
const v3 = defs.find((t) => t.version === 3);
ok(v3.fields.some((f) => f.k === 'payout_method' && f.req), 'payout method stays required (FF-101b unchanged)');
ok(TEMPLATE_DEFS.filter((t) => t.code !== 'commissions').some((t) => (t.fields || []).some((f) => f.req)), 'other templates keep their required questions');

// 2. validation: completing with both blank is allowed; the payout method is still required
const wire = { payout_method: 'Wire', bank_name: 'Sample Savings (fake)', account_name: 'Ada Agent', routing: '021000021', account: '123456789' };
const blankBoth = validateForm(v3.fields, { ...wire }, true);
ok(!blankBoth.errors.some((e) => /Brokerage|License ID/.test(e.msg)), 'completing with Brokerage and License ID blank gives no Brokerage / License ID error');
ok(blankBoth.errors.length === 0, 'completing with both blank and a full Wire payout passes');
const noPayout = validateForm(v3.fields, {}, true);
ok(noPayout.errors.some((e) => /How should we send your commission/i.test(e.msg)), 'completing without a payout method is still refused');
ok(!noPayout.errors.some((e) => /Brokerage|License ID/.test(e.msg)), 'that refusal does not mention Brokerage or License ID');
const filled = validateForm(v3.fields, { ...wire, brokerage: 'Harbor Realty (fake)', license_id: 'FAKE-1010' }, true);
ok(filled.errors.length === 0 && filled.data.brokerage === 'Harbor Realty (fake)' && filled.data.license_id === 'FAKE-1010', 'filled Brokerage and License ID are still saved');

// 3. stored sample data that still has the old required flags is relaxed on load, for every version; other templates untouched
const stored = {
  taskTemplates: [
    { id: 'c1', code: 'commissions', version: 1, fields: [{ k: 'brokerage', req: true }, { k: 'license_id', req: true }] },
    { id: 'c3', code: 'commissions', version: 3, fields: [{ k: 'brokerage', req: true }, { k: 'license_id', req: true }, { k: 'payout_method', req: true }] },
    { id: 'p1', code: 'personal_info', version: 1, fields: [{ k: 'brokerage', req: true }] },
  ],
};
const r1 = applyCommissionOptionalBrokerageLicense(stored); const r2 = applyCommissionOptionalBrokerageLicense(stored);
ok(r1.changed === 4 && r2.changed === 0, 'stored commissions templates are relaxed once (idempotent)');
ok(stored.taskTemplates.filter((t) => t.code === 'commissions').every((t) => bl(t.fields).every((f) => !f.req)), 'every stored commissions version is optional');
ok(stored.taskTemplates.find((t) => t.id === 'c3').fields.find((f) => f.k === 'payout_method').req === true, 'stored payout method stays required');
ok(stored.taskTemplates.find((t) => t.id === 'p1').fields[0].req === true, 'a Brokerage question on another template is untouched');

// 4. sample portal: the buyer agent's and the listing agent's open Commission information tasks
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
await api.signInDev('u-bagent');
const tasks = await api.listTasks('deal-1');
const buyer = tasks.find((t) => t.templateCode === 'commissions' && t.assignedRole === 'Buyer Agent');
if (buyer) {
  const bt = await api.getTask(buyer.id);
  ok(bl(bt.fields).length === 2 && bl(bt.fields).every((f) => !f.req), 'buyer agent: Brokerage and License ID show without the required star');
} else ok(false, 'buyer agent Commission information task found on sample file 1');
await api.signInDev('u-lagent');
const ltasks = await api.listTasks('deal-1');
const listing = ltasks.find((t) => t.templateCode === 'commissions' && t.assignedRole === 'Listing Agent');
if (listing) {
  const lt = await api.getTask(listing.id);
  ok(bl(lt.fields).length === 2 && bl(lt.fields).every((f) => !f.req), 'listing agent: Brokerage and License ID show without the required star');
} else ok(false, 'listing agent Commission information task found on sample file 1');

// 5. database file and rollback
const sql = readFileSync(new URL('../supabase/migrations/20261210180000_ff121_commission_brokerage_license_optional.sql', import.meta.url), 'utf8');
const rb = readFileSync(new URL('../supabase/rollbacks/20261210180000_ff121_commission_brokerage_license_optional.sql', import.meta.url), 'utf8');
ok(/where t\.code = 'commissions'/.test(sql) && sql.includes("'brokerage', 'license_id'") && sql.includes("jsonb_set(x, '{req}', 'false'::jsonb)"), 'database file relaxes Brokerage and License ID on commissions templates');
ok(!/create (or replace )?function|policy|grant |revoke /i.test(sql), 'database file adds no functions and changes no permissions');
ok(rb.includes("jsonb_set(x, '{req}', 'true'::jsonb)"), 'rollback makes them required again');

console.log(fail ? fail + ' failed' : 'FF-121 commission optional passed');
if (fail) process.exit(1);
