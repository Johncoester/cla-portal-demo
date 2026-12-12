// MF-139 (Matt Landsberg, Portal Feedback Dec 11 2026 item 1; John Dec 12 2026: keep the Sales Person).
// The file ribbon shows Source only on CLA staff logins; agents, buyers and sellers still see Processor and Sales Person.
import { readFileSync } from 'node:fs';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const fn = app.slice(app.indexOf('function fileCardPeople('), app.indexOf('function orderHeader('));
ok(/function fileCardPeople\(deal, user\)/.test(fn), 'the ribbon knows who is signed in');
ok(fn.includes("const showSource = !!user && !user.accountRole && user.role !== 'Outside user';"), 'Source is for CLA staff logins only (same test as the file page staff view)');
ok(fn.includes('${showSource ? html`<span data-oh-source>'), 'the Source item is drawn only when showSource');
ok(fn.includes('<span data-oh-sales>Sales Person <strong>${sales}</strong></span>') && !/showSource[^\n]*data-oh-sales/.test(fn), 'Sales Person stays for everyone (John, Dec 12)');
ok(fn.includes('<span data-oh-processor>Processor'), 'Processor stays for everyone');
ok(app.includes('${fileCardPeople(deal, user)}'), 'the order header passes the user');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
