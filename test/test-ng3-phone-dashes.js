/* NG-3 (Nathaly Guerrero, 12/16/2026 video; confirmed "Yes, this is correct", Gmail 1a27f96413c61b79):
   phone numbers typed or pasted with dashes, dots, parentheses or +1 are accepted and shown as xxx-xxx-xxxx.
   Typing already formatted while typing (Matt, Oct 31). NG-3 adds the same formatting for a pasted number and for a number
   the browser fills in (autofill), and formats the box when the user leaves it. */
import { readFileSync } from 'node:fs';
import { phoneTyping, phoneOk, fmtPhone, PHONE_MSG } from '../js/data/constants.js';
import { partyFieldError, buyerSellerEntry } from '../js/data/file-party.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const forms = ['3055551234', '305-555-1234', '(305) 555-1234', '305.555.1234', '+1 305 555 1234', '1-305-555-1234', '305 555 1234', '(305)555-1234'];
for (const f of forms) {
  ok(phoneTyping(f) === '305-555-1234', `"${f}" is shown as 305-555-1234`);
  ok(phoneOk(f) && fmtPhone(f) === '305-555-1234', `"${f}" is accepted and saved as 305-555-1234`);
  ok(partyFieldError('Buyer 1', { phone: f }) === '', `new order: "${f}" passes the buyer/seller/agent phone check`);
}
const entry = buyerSellerEntry({ label: 'Buyer 1', firstName: 'Ben', lastName: 'Buyer', phone: '(305) 555-1234' });
ok(entry.ok !== false, 'new order: a buyer typed with parentheses and dashes is not refused');

// clearly invalid: wrong digit count
for (const bad of ['305-555-123', '305-555-12345 x', '555-1234']) {
  const msg = partyFieldError('Seller 1', { phone: bad });
  if (bad === '305-555-12345 x') { ok(phoneTyping(bad) === '305-555-1234', 'extra digits past 10 are dropped while typing, as before'); continue; }
  ok(msg.includes(PHONE_MSG), `"${bad}" is refused with the plain message "${PHONE_MSG}" (${msg})`);
}
ok(partyFieldError('Buyer 1', { phone: '' }) === '', 'a blank phone is still allowed');

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
ok(/addEventListener\('paste'[\s\S]{0,600}phoneTyping/.test(app), 'app.js formats a pasted phone (paste is handled before maxlength can cut it)');
ok(/addEventListener\('paste'[\s\S]{0,300}e\.preventDefault\(\)/.test(app), 'the paste handler inserts the formatted number itself');
ok(/addEventListener\('focusout'[\s\S]{0,200}formatPhoneBox/.test(app), 'leaving a phone box formats it');
ok(/addEventListener\('change'[\s\S]{0,200}formatPhoneBox/.test(app), 'a phone the browser fills in (change) is formatted');
const idx = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
ok(idx.includes('js/app.js?v=202612221560'), 'index.html loads the new app.js stamp');
console.log(fail ? `FAIL ${fail}` : 'all NG-3 phone checks passed');
if (fail) process.exit(1);
