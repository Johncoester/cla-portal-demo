/* MF-172 (Matt Landsberg, Portal Feedback Dec 16 2026, Gmail 1a27febd80ca6c04; confirmed "yes" Dec 16 3:49 PM ET, Gmail 1a2809e2634dba7c):
 * attachments on an email are shown as clear chips, one per file, instead of a small "Attachments: ..." line. Fake data only. */
import { readFileSync } from 'node:fs';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
for (const f of ['js/pages/dealmsgs.js', 'js/pages/dealemail.js']) {
  const s = read(f);
  ok(s.includes('class="mail-att-chip"') && s.includes('data-mail-attachments'), f + ': attachments are drawn as chips');
  ok(!s.includes('Attachments: '), f + ': the old small "Attachments:" line is gone');
  ok(s.includes('Attachments ('), f + ': the label shows how many attachments there are');
  ok(s.includes('(CLA staff only)'), f + ': the Documents (CLA staff only) note stays');
}
const css = read('css/portal.css');
ok(css.includes('.mail-att-chip {') && css.includes('.mail-atts {'), 'chip styles exist');
console.log(fail ? fail + ' failed' : 'mf-172 passed');
if (fail) process.exit(1);
