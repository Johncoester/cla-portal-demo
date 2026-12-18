/* FF-130 (Francis Santos, Processor, Dec 16 2026 1:48 PM ET, Gmail 1a2802fd2d92a272, file MD-26-97680; confirmed 2:29 PM ET,
 * Gmail 1a280548d4515d95: "Description should be required so the amount will be added on the total"):
 * Payoffs > Line Items: an additional charge with an amount but no description can't be saved (clear message); every saved charge
 * counts in the total payoff and the Settlement Statement payoff line; a charge saved earlier without a description still counts.
 * Fake data only. */
import { readFileSync } from 'node:fs';
import { cleanPayoff, payoffCalc, payoffFeeInput } from '../js/data/payoffs.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const base = { position: 1, lender: { name: 'Fake Lender' }, principal: '119541.23', interest: '264.40' };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };

// saving: amount without a description is refused, with a plain message
let m = throws(() => cleanPayoff({ ...base, items: [{ label: 'Late fees', amount: '25.00' }, { label: '', amount: '50.00' }] }));
ok(m && /Additional charge 2: enter a description/.test(m) && /required/.test(m), `save refuses an amount with no description, naming the row (got: ${m})`);
m = throws(() => cleanPayoff({ ...base, items: [{ label: '   ', amount: '50.00' }] }));
ok(m && /enter a description/.test(m), 'a description of only spaces counts as blank');
ok(throws(() => cleanPayoff({ ...base, items: [{ label: '', amount: '' }, { label: 'Recording fee', amount: '' }] })) === null, 'an empty row, or a description with no amount, still saves');

// saving: every described charge counts in the total and on the Settlement Statement payoff line
const p = cleanPayoff({ ...base, items: [{ label: 'Late fees', amount: '25.00' }, { label: 'County recording fee', amount: '50.00' }, { label: 'Other fees due', amount: '25.00' }] });
let c = payoffCalc(p);
ok(p.items.length === 3 && c.total === 119905.63, `three described charges all count: total $119,905.63 (got ${c.total})`);
ok(payoffFeeInput(p, false, c.total).amount === '119905.63', 'the Settlement Statement payoff line gets the same total');

// the live total on the page counts a charge with no description yet (nothing is silently left out)
const d = cleanPayoff({ ...base, items: [{ label: 'Late fees', amount: '25.00' }, { label: '', amount: '50.00' }] }, { forDisplay: true });
c = payoffCalc(d);
ok(c.total === 119880.63, `live total includes the undescribed $50.00 charge: $119,880.63 (got ${c.total})`);

// a charge saved earlier without a description still counts in the total and the Settlement Statement line
const old = { ...base, principal: 119541.23, interest: 264.40, items: [{ label: '', amount: 75 }] };
c = payoffCalc(old);
ok(c.total === 119880.63 && payoffFeeInput(old, false, c.total).amount === '119880.63', `an older saved charge with no description still counts (got ${c.total})`);

// the page: red asterisk, inline message, save blocked before calling the server
const page = readFileSync(new URL('../js/pages/dealpayoffs.js', import.meta.url), 'utf8');
ok(/Additional charge description\$\{can \? html` <span class="req"/.test(page), 'the page shows a red asterisk on "Additional charge description" for editors');
ok(/data-po-item-rowmsg>Enter a description for this additional charge\./.test(page), 'the page shows an inline message on the charge row');
ok(/if \(checkItemDescriptions\(\)\) \{[^\n]*throw new Error\('Enter a description for each additional charge/.test(page), 'Save is stopped with a clear message when a charge has no description');
ok(/cleanPayoff\(readPayoffForm\(f, pos\), \{ forDisplay: true \}\)/.test(page), 'the live Total Due uses the display mode that counts undescribed charges');

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
