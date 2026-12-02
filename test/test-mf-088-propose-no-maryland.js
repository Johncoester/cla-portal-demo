/* MF-088 (Matt, Nov 27): Propose a closing time no longer asks whether the person will be in the property state. */
import { readFileSync } from 'node:fs';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const src = readFileSync(new URL('../js/pages/dealclosing.js', import.meta.url), 'utf8');
// MF-112 (Matt, Dec 2): the question is now gone from Schedule, Change and the Closing tab too, so these three lines changed from "still asks" to "never asks".
ok(src.includes("whenModal('Propose a closing time'") && !src.includes('askWhere'), 'Propose a closing time never asks the in-state question (no askWhere switch is left)');
ok(src.includes('Schedule the closing') && src.includes('Change the scheduled closing') && /whenModal\(sc \? 'Change the scheduled closing' : 'Schedule the closing'/.test(src), 'Schedule and Change still open the same time and place window');
ok(!src.includes('locFields') && !src.includes('answerClosingLocation') && !src.includes('time of closing') && !src.includes('data-loc-form'), 'no form on the Closing tab asks or saves the question');
console.log(fail ? `mf-088: ${fail} failed` : 'mf-088: passed');
if (fail) process.exit(1);
