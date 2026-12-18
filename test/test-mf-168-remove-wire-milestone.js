/* MF-168 (Matt Landsberg, Portal Feedback Dec 16 2026, Gmail 1a27febd80ca6c04; confirmed Dec 16 3:49 PM ET, Gmail 1a2809e2634dba7c):
 * the 'Wire/Cash to Close Awareness' milestone is gone from the Order Status bar for every user, and the count says "X of 10 complete".
 * Display only: the stored 11-step list is unchanged. Fake data only. */
import { readFileSync } from 'node:fs';
import { STAGES } from '../js/data/constants.js';
import { MILESTONE_COUNT, HIDDEN_MILESTONE_INDEX, VISIBLE_MILESTONE_COUNT, isVisibleMilestone, visibleMilestoneIndexes, visibleMilestonesDoneCount, visibleLinearProgress, visibleStepNumber } from '../js/data/milestones.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const D = '$';

ok(STAGES.length === 11 && MILESTONE_COUNT === 11 && STAGES[HIDDEN_MILESTONE_INDEX] === 'Wire/Cash to Close Awareness', 'the stored list keeps all 11 steps, and the hidden one is the wire step');
ok(VISIBLE_MILESTONE_COUNT === 10 && visibleMilestoneIndexes().join() === '0,1,2,3,4,6,7,8,9,10', '10 steps are shown');
ok(!isVisibleMilestone(5) && isVisibleMilestone(4) && isVisibleMilestone(6), 'only index 5 is hidden');

ok(visibleMilestonesDoneCount([true, true, true, false, false, false, false, false, false, false, false]) === 3, 'three shown steps checked, wire unchecked: 3');
ok(visibleMilestonesDoneCount([true, true, true, false, false, true, false, false, false, false, false]) === 3, 'three shown steps checked, wire checked: still 3');
ok(visibleMilestonesDoneCount(Array(11).fill(true)) === 10, 'everything checked: 10 of 10');
ok(visibleMilestonesDoneCount([]) === 0, 'no saved set: 0');

const p = (s, st = 'Open') => { const v = visibleLinearProgress(s, st); return v.done + '/' + v.total + ' step ' + v.stepNo + ' cur ' + v.currentIndex; };
ok(p(0) === '0/10 step 1 cur 0', 'stage 0: ' + p(0));
ok(p(4) === '4/10 step 5 cur 4', 'stage 4 (Schedule Closing): ' + p(4));
ok(p(5) === '5/10 step 6 cur 6', 'stored stage on the hidden wire step shows Processing as current: ' + p(5));
ok(p(6) === '5/10 step 6 cur 6', 'stage 6 (Processing): ' + p(6));
ok(p(10) === '9/10 step 10 cur 10', 'stage 10: ' + p(10));
ok(p(3, 'Closed') === '10/10 step 10 cur null', 'Closed: ' + p(3, 'Closed'));
ok([0, 1, 2, 3, 4, 6, 7, 8, 9, 10].map(visibleStepNumber).join() === '1,2,3,4,5,6,7,8,9,10', 'shown steps are numbered 1 to 10');

const deal = read('js/pages/deal.js');
ok(deal.includes("!isVisibleMilestone(i) ? '' : html" + String.fromCharCode(96) + "<li"), 'the Order Status bar skips the wire step (staff, sales, agents)');
ok(deal.includes(D + '{completeN} of ' + D + '{VISIBLE_MILESTONE_COUNT} complete') && !deal.includes('of ' + D + '{STAGES.length} complete'), 'the bar reads "X of 10 complete"');
ok(deal.includes('visibleMilestonesDoneCount(milestoneDone)'), 'the bar counts only shown steps');
ok(read('css/portal.css').includes('.mf168-steps { grid-template-columns: repeat(10, 1fr); }'), 'the bar lays out 10 columns on a computer');
const co = read('js/pages/client-overview.js');
ok(co.includes('visibleMilestoneIndexes().map(') && !co.includes('const pills = STAGES.map('), 'the buyer / seller progress pills skip the wire step');
const tc = read('js/pages/tc-overview.js');
ok(tc.includes('ms.filter((m) => isVisibleMilestone(m.index))'), 'the Transaction Coordinator progress pills skip the wire step');

console.log(fail ? fail + ' failed' : 'mf-168 passed');
if (fail) process.exit(1);
