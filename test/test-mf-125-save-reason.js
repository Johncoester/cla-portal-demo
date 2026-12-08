/* MF-125 (Matt Landsberg, Dec 6 2026): if an agent's change does not save, show a clear reason.
 * On My Agent Profile, auto-save used to swallow a validation error from values() and leave the
 * previous "Saved" label in place, so it looked like the change had been kept. Submit already
 * showed the reason. Fake data only. */
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const src = readFileSync(new URL('../js/pages/profile.js', import.meta.url), 'utf8');
ok(src.includes("try { vals = ctl.values(); } catch (er) { setStatus(''); ctl.showErr(er.message); return; }"),
  'when auto-save cannot read the form, it shows the reason and clears the Saved label');
ok(src.includes("} catch (er) { setStatus(''); ctl.showErr(er.message); }"),
  'when the auto-save request itself fails, the same error is shown');
ok(src.includes('ctl.showErr(er.message); throw er;'),
  'clicking Save still shows the reason and does not leave the page silently');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
