/* FF-128 (Francis Santos, Dec 15 2026 4:08 PM ET, Gmail 1a27b89c15948d86; confirmed Dec 16 2026 9:35 AM ET, Gmail 1a27f478a248fa38):
 * Payoffs > Calculate Additional Interest: days = TO - FROM (signed); TO before FROM reduces the payoff, TO after FROM increases it;
 * the adjusted total carries to the Settlement Statement through the payoff's fee line. Fake data only. */
import { cleanPayoff, payoffCalc, payoffFeeInput, usd } from '../js/data/payoffs.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const base = { position: 1, lender: { name: 'Fake Lender' }, principal: '100000.00', interest: '1000.00' };
const calc = (extra, opts) => { const p = cleanPayoff({ ...base, ...extra }); return { p, c: payoffCalc(p, opts) }; };

// Francis's example 1: interest calculated to 12/28/2026 (FROM blank, defaults to the interest date), TO 12/24/2026, per diem $9.79
let { c } = calc({ interestTo: '2026-12-28', goodThrough: '2026-12-29', calc: { to: '2026-12-24', perDiem: '9.79' } });
ok(c.from === '2026-12-28' && c.days === -4 && c.calcAdditional === -39.16, `example 1: 12/28 -> 12/24 at $9.79 = -$39.16 over 4 days (got ${c.days} days, ${c.calcAdditional})`);
ok(c.total === 100960.84 && /Additional interest -\$39\.16/.test(c.text), `example 1: total payoff drops by $39.16 to $100,960.84 (got ${c.total})`);

// Francis's example 2: FROM 12/29/2026, TO 12/15/2026, per diem $30.15
({ c } = calc({ interestTo: '2026-12-29', calc: { from: '2026-12-29', to: '2026-12-15', perDiem: '30.15' } }));
ok(c.days === -14 && c.calcAdditional === -422.1, `example 2: 12/29 -> 12/15 at $30.15 = -$422.10 over 14 days (got ${c.days} days, ${c.calcAdditional})`);
ok(c.total === 100577.9, `example 2: total payoff is $100,577.90 (got ${c.total})`);
ok(payoffFeeInput(cleanPayoff({ ...base, interestTo: '2026-12-29', calc: { from: '2026-12-29', to: '2026-12-15', perDiem: '30.15' } }), false, c.total).amount === '100577.90', 'example 2: the Settlement Statement payoff line gets the adjusted total 100577.90');

// same day = 0
({ c } = calc({ interestTo: '2026-12-28', calc: { from: '2026-12-28', to: '2026-12-28', perDiem: '9.79' } }));
ok(c.days === 0 && c.calcAdditional == null && c.total === 101000, 'same FROM and TO = 0 days, no additional interest');

// positive: TO later than FROM
({ c } = calc({ interestTo: '2026-12-24', calc: { from: '2026-12-24', to: '2026-12-28', perDiem: '9.79' } }));
ok(c.days === 4 && c.calcAdditional === 39.16 && c.total === 101039.16, `positive: 12/24 -> 12/28 at $9.79 = +$39.16 (got ${c.days} days, ${c.calcAdditional}, total ${c.total})`);

// FF-131 (Francis, Dec 16 2026, Gmail 1a2802fd2d92a272, confirmed 1a280548d4515d95): a blank TO no longer borrows the
// good-through date; it gives 0 days and $0.00 additional interest. This replaces the old "blank TO defaults to good-through" check.
({ c } = calc({ interestTo: '2026-12-28', goodThrough: '2026-12-29', calc: { perDiem: '9.79' } }));
ok(c.days === 0 && c.calcAdditional == null && c.total === 101000, 'blank TO gives 0 days and no additional interest (FF-131)');

// across a month end and a daylight-saving change: date-only math
({ c } = calc({ calc: { from: '2026-03-10', to: '2026-02-26', perDiem: '10' } }));
ok(c.days === -12 && c.calcAdditional === -120, `across month end and DST: 03/10 -> 02/26 = -12 days (got ${c.days})`);

// a typed Additional Interest still overrides the calculation (existing override behaviour)
({ c } = calc({ additionalInterest: '5.00', calc: { from: '2026-12-28', to: '2026-12-24', perDiem: '9.79' } }));
ok(c.additional === 5 && c.additionalOverridden && c.total === 101005, 'a typed Additional Interest still overrides the calculated amount');

// failure case: a bad date is still refused with a plain message
let msg = ''; try { cleanPayoff({ ...base, calc: { from: '2026-02-30', to: '2026-12-24' } }); } catch (e) { msg = e.message; }
ok(/FROM date must be a date/.test(msg), 'a bad FROM date is still refused: ' + msg);
ok(usd(-39.16) === '-$39.16', 'negative amounts show with a minus sign');

console.log(fail ? fail + ' failed' : 'FF-128 passed');
if (fail) process.exit(1);
