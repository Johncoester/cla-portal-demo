/* fillAssignedTasks must skip the seed file's Commission information task, and leftover E2E brokerage tokens
 * are recognised so the e2e fixture can clear them on MD-26-99001. No network. Fake data only. */
import { isCommissionAssignedForm, isE2EBrokerageToken, E2E_BROKERAGE_RE, assignedTasksSaveOk } from '../tests/e2e-roles/helpers/e2e-commission-cleanup.js';
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

ok(isCommissionAssignedForm({ viewText: 'For E2E Buyeragent · started · template commissions v3' }),
  'a commissions template in the view text is the Commission information form');
ok(isCommissionAssignedForm({ viewText: 'Something else', hasBrokerageField: true }),
  'a Brokerage field is also treated as the Commission information form');
ok(!isCommissionAssignedForm({ viewText: 'template lender_info · started', hasBrokerageField: false }),
  'a lender form is not skipped as Commission information');
ok(!isCommissionAssignedForm({}), 'an empty form is not treated as Commission information');

ok(isE2EBrokerageToken('E2Eloz1xl'), 'E2Eloz1xl (the leftover on MD-26-99001) is a leftover token');
ok(isE2EBrokerageToken('E2Eswabcd'), 'an E2E + 6 character run token is a leftover');
ok(!isE2EBrokerageToken(''), 'a blank Brokerage is not a leftover');
ok(!isE2EBrokerageToken('Harbor Realty'), 'a real brokerage name is not a leftover');
ok(!isE2EBrokerageToken('E2E'), 'E2E alone is not a leftover token');
ok(!isE2EBrokerageToken('E2Eloz1xlx'), 'a longer string is not the six-character run token');
ok(E2E_BROKERAGE_RE.test('E2Eloz1xl') && !E2E_BROKERAGE_RE.test('Harbor Realty'), 'the regex matches only the run token');

ok(assignedTasksSaveOk({ saved: true, sawOtherForm: true }), 'a save on another assigned form is required and passes');
ok(assignedTasksSaveOk({ saved: false, sawOtherForm: false }), 'if the only Fill in left is Commission information, the walkthrough passes');
ok(!assignedTasksSaveOk({ saved: false, sawOtherForm: true }), 'if another form was there and nothing was saved, the walkthrough still fails');
ok(assignedTasksSaveOk({}), 'no other form and no save also passes (nothing to fill)');

const src = readFileSync(new URL('../tests/e2e-roles/helpers/seed-tasks.js', import.meta.url), 'utf8');
const fn = src.slice(src.indexOf('function serviceHeaders'), src.length);
ok(fn.includes('SUPABASE_SERVICE_ROLE_KEY') && fn.includes('SEED_MARKER') && fn.includes('FILE_STREET') && fn.includes('isE2EBrokerageToken'),
  'the seed-file cleanup uses the e2e service-role key and only the E2E-ROLE-FILE street');
ok(!/signInRest\([\s\S]*PEOPLE\.processor/.test(fn) && !fn.includes('token: processor.token'),
  'it does not read form_data as the Processor (that GET returns 403)');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
