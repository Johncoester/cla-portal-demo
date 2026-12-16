/* MF-159 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be).
 * File Overview: Call, Email and Message line up in the same columns on every row (empty slot when one does not apply), and
 * Change processor / Choose pre-processor become a small Edit button that opens the same picker. Fake people only. */
import { readFileSync } from 'node:fs';
import { buildOrderOverview } from '../js/data/order-overview.js';
import { partiesList } from '../js/pages/deal.js';
import { toText } from '../js/ui.js';

let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; };
const both = { id: 'deal-1', fileNumber: 'MD-26-90001', transactionType: 'Purchase', status: 'Open', stage: 1, processorId: 'u-proc', processorName: 'Paula Processor', processorEmail: 'paula@example.test', preprocessorUserId: 'u-pre', preprocessorName: 'Pat Preprocessor', preprocessorEmail: 'pat@example.test', participants: [] };
const me = { id: 'u-proc', role: 'Processor', roles: ['Processor'] };
const ov = buildOrderOverview({ deal: both, me, tasks: [], documents: [], threads: [], activity: [] });
const out = toText(partiesList(both, ov, true, { edit: true }));
const rows = out.split('<div class="op-prow').slice(1);
const acts = (r) => { const i = r.indexOf('<span class="op-acts'); return i < 0 ? '' : r.slice(i); };
const kids = (a) => [...a.matchAll(/<(a|span|button) class="(op-act[^"]*|op-slot)"/g)].map((m) => (m[2].startsWith('op-slot') ? 'slot' : 'act'));
for (const r of rows) {
  const a = acts(r); if (!a.includes('data-act-cols')) { ok(r.includes('data-source-party'), 'only the Source of business row has no fixed columns'); continue; }
  const k = kids(a);
  ok(k.length >= 3, 'every party row has three slots before any edit button: ' + r.slice(0, 80));
  ok(/data-call|Call<\/span>|op-slot/.test(a.split('</a>')[0] + a.split('</span>')[0]), 'first slot is Call (or empty)');
}
const procRow = rows.find((r) => r.includes('data-party="Processor"'));
ok(procRow && procRow.includes('data-pick-processor') && />Edit<\/button>/.test(procRow) && procRow.includes('aria-label="Change processor"'), 'Processor: small Edit button, its name says Change processor');
const preRow = rows.find((r) => r.includes('data-party="Preprocessor"'));
ok(preRow && preRow.includes('data-pick-preprocessor') && />Edit<\/button>/.test(preRow) && preRow.includes('aria-label="Change pre-processor"'), 'Pre-processor: small Edit button');
ok(!/data-pick-processor[^>]*>Change processor</.test(out), 'the long Change processor label is gone from the button face');
const empty = buildOrderOverview({ deal: { ...both, preprocessorUserId: null, preprocessorName: '' }, me, tasks: [], documents: [], threads: [], activity: [] });
const emptyHtml = toText(partiesList({ ...both, preprocessorUserId: null, preprocessorName: '' }, empty, true, { edit: true }));
ok(emptyHtml.includes('aria-label="Choose pre-processor"'), 'nobody assigned: Edit says Choose pre-processor to screen readers');
const view = toText(partiesList(both, ov, true, { edit: false }));
ok(!view.includes('data-edit-person'), 'no Edit button without edit rights');
const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
ok(/\.op-acts\[data-act-cols\] \{ display: grid; grid-template-columns: 58px 62px 74px 46px;/.test(css), 'fixed action columns on desktop');
ok(/@media \(max-width: 700px\) \{ \.op-slot \{ display: none; \} \}/.test(css), 'phones drop the empty slots');
console.log('mf-159 overview columns: ' + n + ' checks passed');
