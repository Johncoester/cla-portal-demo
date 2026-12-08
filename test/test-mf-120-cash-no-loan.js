/* MF-120 (Matt Landsberg, Dec 6 2026): Place Order step 4 (Lender & Loan) has a Cash/No Loan
 * checkbox. When it is checked, loan fields are hidden and are not saved. Purchase price, EMD,
 * dates, and agent fees stay. Refinance hides the checkbox (a refinance always has a loan).
 * Fake data only. No SQL. */
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const page = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');

const loanAt = page.indexOf("panel('loan'");
const agentsAt = page.indexOf("panel('agents'");
const cashAt = page.indexOf('data-cash-no-loan');
const loanAmtAt = page.indexOf('name="loanAmount"');
ok(loanAt > 0 && cashAt > loanAt && cashAt < agentsAt, 'Cash/No Loan is on the Lender & Loan step');
ok(page.includes('data-refi-hide="cashNoLoan"') && page.includes('> Cash/No Loan</label>'), 'the checkbox is labeled Cash/No Loan and is hidden on a refinance');
ok(page.includes('<label data-loan-only>Loan amount') && page.includes('<div data-loan-only>'), 'loan amount and the Lender section are marked as loan-only fields');
ok(loanAmtAt > page.indexOf('<label data-loan-only>Loan amount') && page.indexOf('<h4 class="wiz-sub">Lender') > page.indexOf('<div data-loan-only>'), 'Loan amount and Lender sit inside the loan-only marks');
ok(page.includes("const cashNoLoan = () => !!(cashBox && cashBox.checked && !refi())"), 'Cash/No Loan only applies on a purchase');
ok(page.includes('el.hidden = cashNoLoan()') && page.includes("cashBox.addEventListener('change'"), 'checking the box hides the loan-only fields');
ok(page.includes('if (key === \'loanAmount\' && cash) continue') && page.includes('if (!cash && counts(\'Lender\'))') && page.includes('if (!cash) { const brokerErr'), 'loan amount, lender, and mortgage broker are not required when Cash/No Loan is checked');
ok(page.includes('loanAmount: cashNoLoan() ? 0 : moneyAmount(f.loanAmount)'), 'a cash order is saved with loan amount 0');
ok(page.includes("!(cashNoLoan() && role === 'Lender')") && page.includes("!(cashNoLoan() && row.role === 'Lender')"), 'a leftover lender is not added to a cash order');
ok(page.includes("if (cashNoLoan()) {\n        for (const k of ['lenderName'"), 'leftover lender and mortgage broker fields are not saved on a cash order');
ok(page.includes('data-review-cash>Cash/No Loan') && page.includes("['Lender', cashNoLoan() ? dash") && page.includes("['Lender contacts', cashNoLoan() ? dash"), 'Review shows Cash/No Loan and no lender when the box is checked');
ok(page.includes('if (on && cashBox) cashBox.checked = false') && page.includes('applyCashNoLoan()'), 'switching to Refinance clears Cash/No Loan and shows the loan fields again');
ok(page.includes("add.hidden = !PEOPLE_STEPS.includes(cur) || (cur === 'loan' && cashNoLoan())"), 'Add new user (for a lender) is hidden on the loan step when Cash/No Loan is checked');
// purchase price, EMD, dates stay outside data-loan-only
const amtGrid = page.slice(page.indexOf('<h4 class="wiz-sub">Amounts and dates</h4>'), page.indexOf('<h4 class="wiz-sub">Earnest money'));
ok(amtGrid.includes('name="purchasePrice"') && amtGrid.includes('name="emdAmount"') && amtGrid.includes('name="closingDate"') && amtGrid.includes('name="disbursementDate"') && !amtGrid.includes('data-loan-only">Purchase') && !amtGrid.includes('data-loan-only">EMD') && !amtGrid.includes('data-loan-only">Closing'), 'purchase price, EMD, and dates stay visible when Cash/No Loan is checked');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
