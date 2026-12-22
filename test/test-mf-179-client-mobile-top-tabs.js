/* MF-179 (Matt Landsberg, "Portal Test Feedback Dec 22", Dec 22 2026, Gmail 1a29eaf7466c95e0; answer 1:56 PM ET,
 * Gmail 1a29f1ce7245feea: "they were correct based on the latest design. I'm not sure what was clicked on to
 * revert back to the original design."; tracker row 709).
 * On a phone, buyers and sellers get the latest top row (This File, To-do list, Messages, Documents) on every page
 * in a file, like the other roles. On a computer their pill tabs stay. Source checks only. No browser, no database.
 * Run: node test/test-mf-179-client-mobile-top-tabs.js */
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = read('js/app.js');
const css = read('css/portal.css');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const line = (app.split('\n').find((l) => l.includes('const clientFileTop =')) || '');
ok(line.includes('view.clientPage && pureBuyer && dealNav'), 'only a buyer or seller client page gets the phone top row (TC and an agent who is also a buyer or seller keep their layout)');
ok(line.includes('\${thisFileNav}'), 'the row reuses the This File button, the MF-170 quick buttons and the This File drawer');
ok(line.includes('data-this-file-backdrop'), 'the row has the drawer backdrop');
ok(app.includes('\${core}</ul></div>\${clientFileTop}'), 'the row sits under the portal menu, at the top of the page');

const quick = (app.split('\n').find((l) => l.includes('const quickBtn = ')) || '');
ok(quick.includes('data-mf171-inbox-badge'), 'the Messages button keeps the unread count (MF-171)');
ok(app.includes("pureBuyer ? 'To-do list' : 'Tasks'"), 'the tasks button says To-do list for buyers and sellers');

const desktopCss = css.split(/@media\s*\(\s*max-width:\s*860px\s*\)/)[0];
ok(desktopCss.includes('.client-file-top { display: none; }'), 'on a computer the new row is hidden');
ok(!desktopCss.includes('.co-seg { display: none'), 'on a computer the buyer and seller pill tabs are not hidden');
const at = css.indexOf('/* MF-179 (Matt');
ok(at > 0, 'portal.css has the MF-179 block');
const block = css.slice(at);
ok(block.includes('@media (max-width: 860px)'), 'the MF-179 rules are for phones (860px and narrower)');
ok(/\.client-file-top \{ display: block;/.test(block), 'on a phone the new row shows');
ok(block.includes('.co-shell:has([data-mf179-client-top]) .co-seg { display: none; }'), 'on a phone the old pill tabs are hidden only where the new row is');

console.log(fail ? fail + ' failed' : 'mf-179 passed');
if (fail) process.exit(1);
