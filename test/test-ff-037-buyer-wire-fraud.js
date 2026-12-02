/* FF-037 / FF-057: the buyer Wire Fraud Prevention Buyer Acknowledgment (Francis Santos, Gmail 1a237ded3261c780, Dec 2 2026).
 * Buyer only: sellers, agents and staff keep the existing Wire Fraud Warning card. The saved acknowledgement (code wire_fraud, version 1) is unchanged. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { AGREEMENTS } from '../js/data/agreements.js';
import { BUYER_WIRE_FRAUD as W, BUYER_WIRE_FRAUD_TITLE, agreementsForViewer, sawBuyerWireFraud } from '../js/data/wire-fraud-buyer.js';
import { isPureBuyer, agreementTasks } from '../js/pages/client-overview.js';
import { render } from '../js/pages/dealagreements.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const buyer = { id: 'u1', role: 'Client-Buyer', roles: ['Client-Buyer'], accountRole: 'Client-Buyer' };
const coBuyer = { id: 'u2', role: 'Client-Buyer', roles: ['Client-Buyer'], accountRole: 'Client-Buyer' };
const seller = { id: 'u3', role: 'Client-Seller', roles: ['Client-Seller'] };
const buyerAgent = { id: 'u4', role: 'Buyer Agent', roles: ['Buyer Agent'] };
const buyerWhoIsAlsoAgent = { id: 'u5', role: 'Client-Buyer', roles: ['Client-Buyer', 'Buyer Agent'] };
const staff = { id: 'u6', role: 'Processor', roles: ['Processor'] };
const listingAgent = { id: 'u7', role: 'Listing Agent', roles: ['Listing Agent'] };

ok(W.rows.length === 4 && W.stopSteps.length === 4 && W.ackBullets.length === 5, 'the table has 4 rows, there are 4 steps and 5 acknowledgement bullets');
ok(BUYER_WIRE_FRAUD_TITLE === 'Wire Fraud Prevention Buyer Acknowledgment', 'the title is the wording Francis asked for');
for (const u of [buyer, coBuyer, seller, buyerAgent, buyerWhoIsAlsoAgent, staff, listingAgent]) ok(sawBuyerWireFraud(u) === isPureBuyer(u), `${u.id} (${u.roles.join(', ')}) gets the same answer as isPureBuyer`);

const base = AGREEMENTS.map((a) => ({ ...a, myAck: null }));
const pageFor = async (user, { needed = true, people } = {}) => {
  const api = { listAgreements: async () => ({ agreements: base, needed, people }) };
  return String((await render({ api, deal: { id: 'D1' }, user, refresh() {} })).body);
};
const textOf = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, ' ');

for (const [name, u] of [['buyer', buyer], ['co-buyer', coBuyer]]) {
  const h = await pageFor(u); const t = textOf(h);
  ok(h.includes('data-wire-fraud-buyer'), `${name} sees the buyer wire-fraud layout`);
  ok(t.includes('Wire Fraud Prevention Buyer Acknowledgment') && !t.includes('Wire Fraud Warning'), `${name} sees the new title and not the old one`);
  ok(h.includes('data-wf-warning') && t.includes(W.warning.text) && t.includes(W.warning.closing), `${name} sees the warning callout`);
  ok(t.includes('Our Security Policy') && t.includes(W.policy), `${name} sees Our Security Policy`);
  ok(t.includes('DO') && t.includes('NEVER DO THIS') && W.rows.every(([d, n]) => t.includes(d) && t.includes(n)), `${name} sees every DO and NEVER DO THIS row`);
  ok((h.match(/<tr>\s*<td data-label/g) || []).length === 4 && h.includes('data-label="DO"') && h.includes('data-label="NEVER DO THIS"'), `${name}: 4 two-column rows labelled for a phone`);
  ok(t.includes('If You Receive Different Wire Instructions') && (h.match(/<ol class="wf-steps"[^>]*>(.*?)<\/ol>/s)?.[1].match(/<li>/g) || []).length === 4 && W.stopSteps.every((s) => t.includes(s)), `${name} sees the 4 numbered steps`);
  ok(t.includes('Buyer(s)/Borrower(s) Acknowledgment') && W.ackBullets.every((s) => t.includes(s)), `${name} sees the 5 acknowledgement bullets`);
  ok(h.includes('form class="ackf" data-code="wire_fraud"') && h.includes('name="read" required') && h.includes('>Acknowledge</button>') && t.includes('I have read and understand the Wire Fraud Prevention Buyer Acknowledgment.'), `${name} keeps the checkbox and the Acknowledge button`);
  ok(!/borrower_signature_lines|«|&laquo;/.test(h), `${name}: the signature merge field is not printed`);
  ok(h.includes('data-agreement="privacy"') && textOf(h).includes('SAMPLE TEXT (CLA to supply final wording). CLA Title collects') && t.includes('Consent to Electronic Records and Signatures'), `${name}: the Privacy Notice and Consent cards are unchanged`);
}

const oldBody = AGREEMENTS.find((a) => a.code === 'wire_fraud').body;
for (const [name, u] of [['seller', seller], ['buyer agent', buyerAgent], ['listing agent', listingAgent], ['buyer who is also an agent', buyerWhoIsAlsoAgent], ['staff', staff]]) {
  const h = await pageFor(u, { needed: u !== staff, people: u === staff ? [{ name: 'Jordan Buyer', roleLabel: 'Buyer', acks: {} }] : undefined });
  ok(!h.includes('data-wire-fraud-buyer') && !textOf(h).includes('Wire Fraud Prevention Buyer Acknowledgment'), `${name} does not get the buyer wire-fraud popup`);
  ok(textOf(h).includes('Wire Fraud Warning') && textOf(h).includes(textOf(oldBody).slice(0, 60)), `${name} still sees the existing Wire Fraud Warning card`);
}

// The To-do rows use the new title for a buyer only, and the saved acknowledgement still goes by the same code and version.
const fresh = { agreements: base, needed: true, pending: 3 };
const buyerTodo = agreementTasks({ id: 'D1' }, agreementsForViewer(buyer, fresh));
ok(buyerTodo.some((t) => t.agreement === 'wire_fraud' && t.title === 'Read and acknowledge: Wire Fraud Prevention Buyer Acknowledgment'), 'the buyer to-do row uses the new title');
ok(agreementTasks({ id: 'D1' }, agreementsForViewer(seller, fresh)).some((t) => t.title === 'Read and acknowledge: Wire Fraud Warning'), 'the seller to-do row keeps the old title');
const mapped = agreementsForViewer(buyer, fresh).agreements.find((a) => a.code === 'wire_fraud');
ok(mapped.code === 'wire_fraud' && mapped.version === 1, 'a buyer acknowledgement is still saved as wire_fraud version 1');
ok(agreementsForViewer(buyer, { agreements: [{ code: 'wire_fraud', title: 'Wire Fraud Warning', myAck: { at: 'x' } }] }).agreements[0].myAck.at === 'x', 'an acknowledgement already saved still shows');
ok(agreementsForViewer(buyer, null) === null && agreementsForViewer(buyer, { pending: 0 }).pending === 0, 'a failed or empty agreement load passes through');
ok(AGREEMENTS.find((a) => a.code === 'wire_fraud').title === 'Wire Fraud Warning' && AGREEMENTS.find((a) => a.code === 'wire_fraud').version === 1, 'the shared agreement record (title, version) is unchanged for sellers, agents and the database');

const css = readFileSync('css/portal.css', 'utf8');
ok(css.includes('.wf-buyer .wf-table thead { display: none; }') && css.includes('.wf-buyer .wf-table td { display: block;') && css.includes('attr(data-label)'), 'the DO / NEVER DO THIS table stacks on a phone');
console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
