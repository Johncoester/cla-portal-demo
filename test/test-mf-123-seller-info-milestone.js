/* MF-123 (Matt, Dec 6 2026): Seller Info Received sits after Buyer Info on the
 * Order Status bar, and the connector lines between the milestone markers are gone.
 * SQL remaps stored length-10 sets and rewrites rpc_tc_file_summaries; the front
 * end also expands a leftover length-10 set so a file still reads correctly
 * before the migration is applied. */
import { readFileSync } from 'node:fs';
import { STAGES } from '../js/data/constants.js';
import { MILESTONE_COUNT, SELLER_INFO_INDEX, parseMilestones, expandLegacyMilestones, milestonesFromStage, derivedStage } from '../js/data/milestones.js';
import { PHASE_OF_STAGE, phaseOf } from '../js/data/agent-portal.js';
import { clientStageName, STAGE_GROUPS } from '../js/pages/client-overview.js';
import { staffTrackerLabel } from '../js/pages/deal.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

ok(STAGES.length === 11 && MILESTONE_COUNT === 11 && STAGES[2] === 'Buyer Info Received' && STAGES[3] === 'Seller Info Received' && STAGES[4] === 'Schedule Closing', 'Seller Info Received sits after Buyer Info, and there are 11 steps');
ok(STAGES[5] === 'Wire/Cash to Close Awareness' && STAGES[9] === 'Funding auth' && STAGES[10] === 'Disbursed Funds', 'the later stored names shift by one');
ok(staffTrackerLabel(5) === 'Wire/Cash to Close Acknowledge' && staffTrackerLabel(9) === 'Funding Auth', 'staff picture words follow the shifted indexes');
ok(clientStageName(5, 'buyer') === 'Wire Fraud Awareness' && clientStageName(5, 'seller') === 'Wire/Cash to Close Awareness', 'the buyer-only Wire Fraud label follows the shifted index');
ok(STAGE_GROUPS[0][2] === 3 && STAGE_GROUPS[1][1] === 4 && STAGE_GROUPS[1][2] === 7 && STAGE_GROUPS[2][1] === 8 && STAGE_GROUPS[2][2] === 10, 'client groups keep Seller Info in Getting started and shift the later groups');
ok(PHASE_OF_STAGE.length === 11 && PHASE_OF_STAGE[3] === 0 && PHASE_OF_STAGE[4] === 1 && PHASE_OF_STAGE[8] === 2 && PHASE_OF_STAGE[10] === 3, 'Seller Info stays in Title Processing; later phases shift by one');
ok(phaseOf({ stage: 3, status: 'Open' }).phaseName === 'Title Processing' && phaseOf({ stage: 4, status: 'Open' }).phaseName === 'Closing Prep', 'phaseOf uses the shifted map');

const leftover = [true, true, true, true, true, true, false, false, false, false];
const expanded = expandLegacyMilestones(leftover, 'Open');
ok(expanded && expanded.length === 11 && expanded[2] === true && expanded[3] === false && expanded[4] === true && expanded[6] === true && expanded[7] === false, 'a leftover length-10 Processing set inserts false at Seller Info and keeps later checks');
ok(derivedStage(expanded) === 6 && parseMilestones(leftover, 5, 'Open')[3] === false, 'the remapped derived stage is Processing at the new index, with Seller Info still off');
ok(parseMilestones(leftover, 9, 'Closed')[3] === true, 'the same leftover set on a Closed file inserts true at Seller Info');
ok(milestonesFromStage(2).filter(Boolean).length === 3 && !milestonesFromStage(2)[3], 'a file still on Buyer Info does not auto-check Seller Info');

const css = read('css/portal.css');
ok(css.includes('grid-template-columns: repeat(11, 1fr)'), 'the tracker grid has 11 columns');
ok(/\.tracker li::before[\s\S]*?display:\s*none/.test(css) && !css.includes("left: -50%; right: 50%; height: 3px;"), 'the connector lines between milestone markers are removed');

const mig = read('supabase/migrations/20261208033000_mf123_seller_info_milestone.sql');
const rb = read('supabase/rollbacks/20261208033000_mf123_seller_info_milestone.sql');
ok(mig.includes("generate_series(0, 10)") && mig.includes("Seller Info Received") && mig.includes('when i = 4 then d.closing_date') && mig.includes('when i = 10 and d.status = \'Closed\''), 'the migration rewrites the TC summary for 11 steps and moves the closing dates');
ok(mig.includes("jsonb_array_length(milestones_done) = 11") && mig.includes('md5(p.prosrc)') && mig.includes('234a299df0e5fc85724eb86b455d2b27'), 'the migration has the length-11 check and the live MF-068 md5 drift guard');
ok(mig.includes('623d6b54c355d2d6952746c3a50535bd') && !mig.includes('e296752dffa1eb1104ec6f6228f6b243') && !mig.includes('f504252895b7499c6d139e5fc8e784bc'), 'the after-body md5 is the live prosrc hash, not the file-extracted one');
ok(mig.includes('Not applied by this pull request') && mig.includes('Never production'), 'the migration is not applied by the pull request');
ok(rb.includes("generate_series(0, 9)") && rb.includes("jsonb_array_length(milestones_done) = 10") && !/drop table/i.test(rb), 'the rollback restores the length-10 function and check, and does not drop tables');
ok(rb.includes('ordinality <> 4'), 'the rollback removes the inserted Seller Info index');

const staff = read('js/data/supabase-staff.js');
ok(staff.includes('s >= MILESTONE_COUNT') && staff.includes('MILESTONE_COUNT - 1'), 'hosted setStage closes on the last of 11 steps, not a hardcoded 9');

const ov = read('js/pages/client-overview.js');
const tc = read('js/pages/tc-overview.js');
// MF-168 (rule 5): the overview copy now counts the shown steps (visibleLinearProgress), so the old STAGES.length text is gone on purpose.
ok(ov.includes('of ${total}:') && tc.includes('of ${total}:') && ov.includes('const total = vp.total') && tc.includes('const total = vp.total') && !ov.includes('of 10:') && !tc.includes('of 10:'), 'overview copy uses the shown step count from visibleLinearProgress, not a hardcoded 10');

const theme = read('js/pages/theme-cards.js');
ok(theme.includes("'Seller Info Received'") && (theme.match(/STAGE_LABEL = \[([^\]]+)\]/)[1].split(',').length === 11), 'the staff theme-card labels include Seller Info and stay in step order');

// Rule 5: these four checks were added after the CRM Bot's rule 27 review so a
// later edit cannot drop the stage-check widen, the 0-based no-set insert,
// the order_phase shift, or the theme-card threshold shift.
ok(mig.includes('drop constraint deals_stage_check') && mig.includes('check (stage >= 0 and stage <= 10)'), 'apply widens deals_stage_check to 0..10 so a Closed bump or a Disbursed tick can reach index 10');
ok(rb.includes('drop constraint deals_stage_check') && rb.includes('check (stage >= 0 and stage <= 9)'), 'rollback drops deals_stage_check before its updates and puts the 0..9 check back after the length-10 check');
ok((mig.split('do $readback$')[1] || '').includes('deals_stage_check') && (rb.split('do $readback$')[1] || '').includes('deals_stage_check'), 'both readbacks confirm deals_stage_check');
ok(mig.includes('to_jsonb(coalesce(d.stage, 0) >= 9), 2.5') && !mig.includes('to_jsonb(false), 3.5'), 'the no-set remap inserts at 0-based 2.5 and marks Seller Info done only when the file had already reached Disbursed');
ok(mig.includes('private.order_phase') && mig.includes('p_stage >= 10') && mig.includes('p_stage >= 8') && mig.includes('p_stage >= 4'), 'order_phase shifts to >= 10 / >= 8 / >= 4 so rpc_order_progress is not one step early');
ok(rb.includes('private.order_phase') && rb.includes('p_stage >= 9') && rb.includes('p_stage >= 7') && rb.includes('when p_stage >= 3 then 1'), 'rollback restores the pre-insert order_phase thresholds');
ok(theme.includes('stage >= 10') && theme.includes('stage >= 4 || closed') && theme.includes('stage >= 6 || closed'), 'theme-card title facts use the shifted commitment and final indexes, and closed includes stage 10');
ok(/closed \|\| stage >= 9 \? 'Wire received' : stage >= 5/.test(theme) && theme.includes('stage >= 4 ?') && theme.includes('d.stage === 9'), 'theme-card wire, payoff, and lender-wait facts follow the shifted Closing Date, Schedule Closing, and Final Doc Review indexes');
ok(!/stage >= 8/.test(theme) && !/d\.stage === 8/.test(theme) && !/stage >= 3 \|\| closed/.test(theme), 'theme-cards no longer use the pre-insert stage thresholds');

console.log(fail ? fail + ' failed' : 'mf-123 seller info milestone passed');
if (fail) process.exit(1);
