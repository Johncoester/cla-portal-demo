/* NG-1 (Nathaly Guerrero, 12/16/2026): EMD split into Initial Deposit and Additional Deposit. */
import { readFileSync } from 'node:fs';
import { emdTotal, emdInitial, emdAdditional, emdTotalOf } from '../js/data/emd-split.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

ok(emdTotal({ emdAmount: 10000 }) === 10000, 'an existing file with only an EMD keeps that amount as the total');
ok(emdTotal({ emdAmount: 10000, emdAdditionalAmount: 2500 }) === 12500, 'total = Initial + Additional');
ok(emdTotal({ emd_amount: '10000.10', emd_additional_amount: '0.20' }) === 10000.3, 'snake_case rows add in cents');
ok(emdTotal({ emdAmount: null, emdAdditionalAmount: 500 }) === 500, 'a blank Initial Deposit counts as 0 when there is an Additional Deposit');
ok(emdTotal({ emdAmount: null }) === null, 'blank when neither is filled in');
ok(emdTotal({}) === null && emdTotal(null) === null, 'no deal: blank');
ok(emdInitial({ emdAmount: 0 }) === 0 && emdAdditional({ emdAdditionalAmount: '' }) === null, 'zero stays zero; blank stays blank');
ok(emdTotalOf(1000, 250) === 1250 && emdTotalOf(null, null) === null && emdTotalOf('', 5) === 5, 'form totals');

const order = src('js/pages/ordernew.js');
ok(order.includes('>Initial Deposit<input name="emdAmount"') && order.includes('>Additional Deposit<input name="emdAdditionalAmount"'), 'Place Order shows Initial Deposit and Additional Deposit');
ok(order.includes('emdAdditionalAmount: addAmt'), 'Place Order saves the Additional Deposit');
ok(order.includes("['Initial Deposit', val(") && order.includes("['Additional Deposit', val("), 'the Place Order review lists both deposits');
const deal = src('js/pages/deal.js');
ok(deal.includes('>Initial Deposit<input name="emdAmount"') && deal.includes('>Additional Deposit<input name="emdAdditionalAmount"'), 'Edit order details shows both deposits');
ok(deal.includes('data-emd-additional>Additional Deposit'), 'the file glance shows both deposits');
const acct = src('js/pages/dealaccounting-contract.js');
ok(acct.includes("'Initial Deposit'") && acct.includes("'Additional Deposit'") && acct.includes('emdAdditionalAmount: moneyAmount(f.emdAdditionalAmount)'), 'Accounting > Basic Info > Earnest money shows and saves both deposits');
const tc = src('js/pages/tc-overview.js');
ok(tc.includes('>Initial Deposit<input name="emdAmount"') && tc.includes('>Additional Deposit<input name="emdAdditionalAmount"'), 'TC Contract info shows both deposits');
ok(src('js/data/deal-columns.js').includes('emd_additional_amount'), 'file reads include the new column');
ok(src('js/data/dashboard-load.js').includes('emd_additional_amount'), 'the dashboard read includes the new column');
ok(src('js/pages/dashboard.js').includes('emdTotal(d)'), 'the TC dashboard EMD card shows the total');
ok(src('js/data/accounting.js').includes("key === 'deposit' ? emdTotal(deal)"), 'the settlement Deposit is the total');
for (const p of ['js/pages/ordernew.js', 'js/pages/deal.js', 'js/pages/dealaccounting-contract.js', 'js/pages/tc-overview.js']) {
  ok(!/>EMD amount<input/.test(src(p)), p + ' no longer labels the field EMD amount');
}
console.log(fail ? fail + ' failed' : 'NG-1 checks passed');
if (fail) process.exit(1);
