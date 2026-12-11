/* MF-136 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146): on Place Order, clicking a Source of business
 * radio did nothing. The radios stayed disabled until a person was PICKED from the list, so a buyer, seller or agent typed on the
 * row (saved as a new contact when the order is placed, FF-049 / MF-046) could never be marked. Now every visible radio clicks:
 * a typed person can be marked (the mark moves to the contact saved for them), and an empty row says what to do. Fake data only. No SQL. */
import { readFileSync } from 'node:fs';
import { referralFromForm, encodeReferral } from '../js/data/place-order.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const page = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
const slot = page.slice(page.indexOf('const referralSlot ='), page.indexOf('const partyFields ='));
ok(slot.includes('type="radio" name="referralSource"') && !/\bdisabled\b/.test(slot), 'a Source of business radio is not drawn disabled');
const sync = page.slice(page.indexOf('const syncReferral = () =>'), page.indexOf('const ROLE_BY ='));
ok(sync.includes('input.disabled = hiddenRole;') && !sync.includes('input.disabled = !value'), 'only a radio hidden by Refinance is disabled; an empty or typed row still clicks');
ok(sync.includes('typedReferralName(role, slot)') && sync.includes('`typed:${code}:${rowNo}`'), 'a person typed on the row (not picked) can be marked');
ok(sync.includes('`pending:${code}:${rowNo}`') && sync.includes("value.startsWith('pending:')"), 'an empty row is unmarked again when its person is cleared');
ok(page.includes("String(t.value).startsWith('pending:')") && page.includes('pick or type the ${meta ? meta.label.toLowerCase() : \'person\'} on that row first'), 'clicking an empty row says to pick or type that person first');
ok(page.includes('await materializeTyped();\n      syncReferral();'), 'after typed people are saved the mark moves to their new contact before the order saves it');
ok(page.includes("!el.disabled && !el.value.startsWith('pending:')"), 'a restored draft never re-marks an empty row');
// Only a real person ends up saved. A typed or empty mark that never became a person saves nothing.
const picks = [{ role: 'Client-Buyer', contactId: 'c-new-buyer' }];
ok(referralFromForm({ value: 'typed:buyer:1', picks, refinance: false }) === '', 'a typed mark that was never saved is not stored');
ok(referralFromForm({ value: 'pending:buyer:1', picks, refinance: false }) === '', 'an empty-row mark is not stored');
ok(referralFromForm({ value: encodeReferral('buyer', 'c-new-buyer'), picks, refinance: false }) === encodeReferral('buyer', 'c-new-buyer'), 'the mark on the newly saved buyer is stored');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('mf-136: all passed');
