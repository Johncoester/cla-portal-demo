/* FF-131 (Francis Santos, Processor, Dec 16 2026 1:48 PM ET, Gmail 1a2802fd2d92a272; confirmed 2:29 PM ET, Gmail 1a280548d4515d95):
 * Payoffs > Calculate Additional Interest: when the TO date is blank, days = 0 and additional interest = $0.00, so the total payoff
 * stays at the amount without interest and the Settlement Statement payoff line does not include interest.
 * Before: a blank TO borrowed the good-through date, else the file's closing date (From 12/28/2026, TO blank, per diem $9.70 showed
 * "x 2 days = $19.40", total $119,925.03 instead of $119,905.63). FF-128's both-dates behaviour stays the same. Fake data only. */
import { cleanPayoff, payoffCalc, payoffFeeInput } from '../js/data/payoffs.js';
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
// Francis's screenshot (file MD-26-97680): principal 119,541.23 + interest 264.40 + late fees 25 + county recording fee 50 + other fees 25 = 119,905.63
const base = { position: 1, lender: { name: 'Fake Payoff Lender' }, principal: '119541.23', interest: '264.40', interestTo: '2026-12-28',
  items: [{ label: 'Late fees', amount: '25.00' }, { label: 'County recording fee', amount: '50.00' }, { label: 'Other fees due', amount: '25.00' }] };
const calc = (extra, opts = { closingDate: '2026-12-30' }) => { const p = cleanPayoff({ ...base, ...extra }); return { p, c: payoffCalc(p, opts) }; };
const fee = (p, c) => payoffFeeInput(p, false, c.total).amount;

// 1. Francis's case: FROM 12/28/2026, TO blank, per diem 9.70, closing date 12/30/2026
let { p, c } = calc({ calc: { from: '2026-12-28', perDiem: '9.70' } });
ok(c.days === 0 && c.calcAdditional == null && c.additional == null, `blank TO: 0 days, additional interest $0.00 (got ${c.days} days, ${c.calcAdditional})`);
ok(c.total === 119905.63 && !/Additional interest/.test(c.text), `blank TO: total stays $119,905.63 (got ${c.total}: ${c.text})`);
ok(fee(p, c) === '119905.63', `blank TO: the Settlement Statement payoff line is 119905.63 (got ${fee(p, c)})`);
ok(c.to == null, 'blank TO: no borrowed TO date is reported');

// 1b. blank TO with a good-through date set: still 0
({ c } = calc({ goodThrough: '2026-12-31', calc: { from: '2026-12-28', perDiem: '9.70' } }));
ok(c.days === 0 && c.calcAdditional == null && c.total === 119905.63, `blank TO with a good-through date: 0 days, $119,905.63 (got ${c.days}, ${c.total})`);

// 1c. blank TO with no closing date either
({ c } = calc({ calc: { from: '2026-12-28', perDiem: '9.70' } }, {}));
ok(c.days === 0 && c.total === 119905.63, 'blank TO and no closing date: 0 days');

// 2. blank FROM, TO filled: FROM still defaults to the interest date (FF-128 example 1 behaviour)
({ c } = calc({ calc: { to: '2026-12-24', perDiem: '9.79' } }));
ok(c.from === '2026-12-28' && c.days === -4 && c.calcAdditional === -39.16, `blank FROM with TO filled: FROM defaults to the interest date, -4 days, -$39.16 (got ${c.from}, ${c.days}, ${c.calcAdditional})`);

// 2b. blank FROM and no interest date, TO filled: no FROM to count from, 0 days
({ c } = calc({ interestTo: '', calc: { to: '2026-12-30', perDiem: '9.70' } }));
ok(c.days === 0 && c.calcAdditional == null && c.total === 119905.63, `blank FROM, no interest date, TO filled: 0 days (got ${c.days})`);

// 3. both blank (with good-through and closing date present): 0 days
({ p, c } = calc({ goodThrough: '2026-12-31', calc: { perDiem: '9.70' } }));
ok(c.days === 0 && c.calcAdditional == null && c.total === 119905.63 && fee(p, c) === '119905.63', `both blank: 0 days, $119,905.63, fee line 119905.63 (got ${c.days}, ${c.total})`);

// 4. both filled: FF-128 behaviour unchanged
({ p, c } = calc({ calc: { from: '2026-12-28', to: '2026-12-30', perDiem: '9.70' } }));
ok(c.days === 2 && c.calcAdditional === 19.4 && c.total === 119925.03, `both filled: 12/28 -> 12/30 = +2 days, +$19.40, $119,925.03 (got ${c.days}, ${c.calcAdditional}, ${c.total})`);
ok(fee(p, c) === '119925.03', 'both filled: the Settlement Statement payoff line gets 119925.03');
({ c } = calc({ calc: { from: '2026-12-29', to: '2026-12-15', perDiem: '30.15' } }));
ok(c.days === -14 && c.calcAdditional === -422.1, `both filled, TO before FROM: -14 days, -$422.10 (got ${c.days}, ${c.calcAdditional})`);

// 5. a typed Additional Interest is still an override (existing behaviour, unchanged)
({ c } = calc({ additionalInterest: '5.00', calc: { from: '2026-12-28', perDiem: '9.70' } }));
ok(c.additional === 5 && c.total === 119910.63, `a typed Additional Interest still overrides, even with TO blank (got ${c.additional}, ${c.total})`);

// 6. the Payoffs page panel shows the day count only from payoffCalc, so it follows the same rule
const page = readFileSync(new URL('../js/pages/dealpayoffs.js', import.meta.url), 'utf8');
ok((page.match(/PO\.payoffCalc\(/g) || []).length >= 2 && /c\.days \?/.test(page), 'the Payoffs panel and live recalculation use payoffCalc and show days only when days is not 0');

console.log(fail ? fail + ' failed' : 'FF-131 passed');
if (fail) process.exit(1);
