/* MF-129 (Matt, Dec 6 2026): when FedEx overnight is selected for a commission,
 * offer Use the Broker address from the agent profile office street / city /
 * state / ZIP. If that address is missing, point the agent to Profile. */
import { readFileSync } from 'node:fs';
import { brokerMailAddress, brokerMailPrompt, fillMailFromBroker, isFedExOvernightPayout } from '../js/data/broker-mail-address.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const full = { street: '100 Broker Way', city: 'Rockville', state: 'MD', zip: '20850', brokerage: 'Harbor Realty (fake)' };
ok(JSON.stringify(brokerMailAddress(full)) === JSON.stringify({ street: '100 Broker Way', city: 'Rockville', state: 'MD', zip: '20850' }), 'the office street, city, state and ZIP are used');
ok(brokerMailAddress({ street: '', city: 'Rockville', state: 'MD', zip: '20850' }) === null, 'a missing street is not used');
ok(brokerMailAddress(null) === null && brokerMailAddress({}) === null, 'a missing profile is not used');
ok(brokerMailPrompt(full).type === 'fill' && brokerMailPrompt({ street: '' }).type === 'hint' && brokerMailPrompt(null).type === 'hide', 'a complete address can be filled; an empty profile points at Profile; no profile hides the offer');

const fields = {};
const form = {
  querySelector(sel) {
    const m = String(sel).match(/\[name="([^"]+)"\]/);
    if (!m) return null;
    const name = m[1];
    if (!fields[name]) fields[name] = { value: '', name, dispatchEvent() {} };
    return fields[name];
  },
};
fields.payout_method = { value: 'At settlement', name: 'payout_method', dispatchEvent() {} };
ok(isFedExOvernightPayout(form) === false, 'the offer is not for At settlement');
fields.payout_method.value = 'FedEx overnight';
ok(isFedExOvernightPayout(form) === true, 'the offer is for FedEx overnight');
ok(fillMailFromBroker(form, full) === true && fields.mail_street.value === '100 Broker Way' && fields.mail_city.value === 'Rockville' && fields.mail_state.value === 'MD' && fields.mail_zip.value === '20850', 'Use the Broker address fills the mail boxes');

const src = read('js/pages/dealtaskform.js');
ok(src.includes('bindBrokerMailAddress') && src.includes('broker-mail-address.js') && src.includes('data-use-broker-address') && src.includes('href = \'#/profile\''), 'the commission form offers the Broker address when FedEx overnight is selected');
ok(!src.includes('templates.js?v=202612101830'), 'templates.js is not restamped for this change');

console.log(fail ? fail + ' failed' : 'mf-129 fedex broker address passed');
if (fail) process.exit(1);
