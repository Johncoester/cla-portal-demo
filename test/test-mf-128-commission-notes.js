/* MF-128 (Matt Landsberg, Dec 6 2026): Notes sits under the commission amounts, before how
 * the commission is paid. Existing Notes answers are kept (same field key). The form applies
 * this order when it is drawn, so no template version or SQL is needed. Fake data only. */
import { readFileSync } from 'node:fs';
import { withCommissionNotesUnderAmounts } from '../js/data/commission-notes-order.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const keys = (fields) => (fields || []).map((f) => f.k);

const moved = withCommissionNotesUnderAmounts([
  { k: 'commission_shown' }, { k: 'broker_fee' }, { k: 'total_commission' },
  { k: 'payout_method' }, { k: 'mail_street' }, { k: 'notes' },
]);
ok(keys(moved).join(',') === 'commission_shown,broker_fee,total_commission,notes,payout_method,mail_street',
  'Notes moves to sit directly under Total commission, before payout');
ok(keys(withCommissionNotesUnderAmounts(moved)).join(',') === keys(moved).join(','),
  'a list that is already in that order is left alone');
ok(keys(withCommissionNotesUnderAmounts([{ k: 'notes' }, { k: 'brokerage' }])).join(',') === 'notes,brokerage',
  'a form without Total commission is not rearranged');
ok(keys(withCommissionNotesUnderAmounts(null)).length === 0, 'a missing field list stays empty');

const form = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok(form.includes("from '../data/commission-notes-order.js?v=202612080430'")
  && form.includes('withCommissionNotesUnderAmounts(withWireSettlementLine'),
  'the task form applies the order when it draws the fields, including existing copies');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
