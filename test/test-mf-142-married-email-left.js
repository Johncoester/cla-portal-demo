// MF-142 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 4): on Added client contact (Confirm client contact information),
// with Married picked the spouse row is Email on the left and Phone on the right, like the client row above it.
import { readFileSync } from 'node:fs';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const src = readFileSync(new URL('../js/pages/dealagenttask.js', import.meta.url), 'utf8');
const line = src.split('\n').find((l) => l.includes('data-spouse=')) || '';
const e = line.indexOf('spouse.email'); const p = line.indexOf('spouse.phone');
ok(e > 0 && p > 0 && e < p, 'Spouse Email comes before Spouse Phone (left, then right in the two-column form)');
const head = src.split('\n').find((l) => l.startsWith('const personFields')) || '';
ok(head.indexOf('.email') < head.indexOf('.phone'), 'the client row is still Email then Phone');
ok(line.includes("'Spouse Email', (p.spouse || {}).email, 'email'") && line.includes("'Spouse Phone', (p.spouse || {}).phone, 'tel', PH"), 'both spouse fields keep their names, types and phone format');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
