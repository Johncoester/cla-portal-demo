/* NG-2 (Nathaly Guerrero, Dec 16 2026 video, confirmed): money boxes on the new order screen show $X,XXX.XX when left.
 * Display only: the stored number is still read by moneyAmount. Fake data only. No hosted project. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { moneyDollars, showOrderMoney, showOrderMoneyAll, isOrderMoneyInput } from '../js/data/money-dollars.js';
import { moneyAmount, moneyTyping, formatMoneyInput } from '../js/data/constants.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Event = window.Event;
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

ok(moneyDollars('550000') === '$550,000.00', 'typing 550000 ends as $550,000.00');
ok(moneyDollars('550,000') === '$550,000.00', 'commas already typed');
ok(moneyDollars('$550,000') === '$550,000.00', 'pasting $550,000');
ok(moneyDollars('550000.5') === '$550,000.50', 'pasting 550000.5');
ok(moneyDollars('$1,234.5') === '$1,234.50', 'pasting $1,234.5');
ok(moneyDollars('0') === '$0.00', 'a typed zero shows $0.00');
ok(moneyDollars('') === '' && moneyDollars('   ') === '', 'blank stays blank, never $0.00');
ok(moneyDollars('abc') === 'abc', 'text that is not an amount is left as typed for the save check');
ok(moneyDollars('1000000000000000000000') === '1000000000000000000000', 'an oversized amount is left as typed');
console.log('  minus:', JSON.stringify(moneyDollars('-500')), 'typing:', JSON.stringify(moneyTyping('-500')));
for (const v of ['550000', '$550,000', '550000.5', '1,234.56', '0.29', '12.3.4']) {
  ok(moneyAmount(moneyDollars(v)) === moneyAmount(v), 'stored number unchanged for ' + v + ': ' + moneyAmount(moneyDollars(v)));
}
ok(moneyAmount(moneyDollars('')) === null, 'blank still stores nothing');

document.body.innerHTML = '<form id="nof"><input name="purchasePrice" data-money><input name="loanAmount" data-money><input name="af.listing.percent"></form>'
  + '<form id="edf"><input name="purchasePrice" data-money value="450000"></form>';
const pp = document.querySelector('#nof [name=purchasePrice]');
ok(isOrderMoneyInput(pp) && !isOrderMoneyInput(document.querySelector('#edf input')) && !isOrderMoneyInput(document.querySelector('[name="af.listing.percent"]')), 'only money boxes inside the new order form are in scope');

for (const ch of '550000') { pp.value = pp.value + ch; formatMoneyInput(pp); }
ok(pp.value === '550,000', 'while typing 550000 the box shows 550,000 (commas, cursor kept by the existing helper)');
showOrderMoney(pp);
ok(pp.value === '$550,000.00', 'leaving the box shows $550,000.00');

const la = document.querySelector('#nof [name=loanAmount]');
la.value = '$388,000.5'; formatMoneyInput(la); showOrderMoney(la);
ok(la.value === '$388,000.50', 'pasting $388,000.5 then leaving shows $388,000.50');
la.value = ''; showOrderMoney(la);
ok(la.value === '', 'clearing the box leaves it empty');

const edit = document.querySelector('#edf input');
showOrderMoney(edit);
ok(edit.value === '450000', 'a money box outside the new order screen is not changed');

pp.value = '550,000'; la.value = '12000.00';
showOrderMoneyAll(document.getElementById('nof'));
ok(pp.value === '$550,000.00' && la.value === '$12,000.00', 'a restored draft or a filled-in commission shows $X,XXX.XX');
la.value = '12,5';
showOrderMoneyAll(document.getElementById('nof'), la);
ok(la.value === '12,5', 'the box being typed in is not reformatted mid-typing');

console.log(fail ? fail + ' failed' : 'NG-2 money dollars passed');
process.exit(fail ? 1 : 0);
