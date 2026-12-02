/* MF-102 (Matt, Dec 2): the seller sees the agreements to acknowledge under ONE link, first. The buyer is unchanged (one row per agreement). */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { render as renderTasks } from '../js/pages/dealtasks.js';
import { renderClientOverview, sellerAgreementLink, agreementTasks } from '../js/pages/client-overview.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const hash = { value: '#/deals/deal-1/tasks' };
Object.defineProperty(globalThis, 'location', { configurable: true, value: { get hash() { return hash.value; }, set hash(v) { hash.value = v; }, pathname: '/', search: '' } });
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
function mapStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const api = createMockAdapter({ storage: mapStore(), sessionStorage: mapStore() });

const d = { id: 'deal-1' };
const ag = (n) => ({ agreements: ['a', 'b', 'c'].map((c, i) => ({ code: c, title: `Agreement ${c}`, myAck: i < 3 - n ? { at: 'x' } : null })) });
ok(sellerAgreementLink(d, ag(3)).length === 1 && sellerAgreementLink(d, ag(3))[0].href === '#/deals/deal-1/agreements', 'three agreements left: one link to the Agreements page');
ok(sellerAgreementLink(d, ag(2)).length === 1 && /2 agreements/.test(sellerAgreementLink(d, ag(2))[0].title), 'two left: one link that says 2');
ok(sellerAgreementLink(d, ag(1)).length === 1 && /Agreement c/.test(sellerAgreementLink(d, ag(1))[0].title), 'one left: the link names that agreement');
ok(sellerAgreementLink(d, ag(0)).length === 0, 'none left: no link');
ok(agreementTasks(d, ag(3)).length === 3, 'the buyer helper still returns one row per agreement');

async function open(id, fn) {
  await api.signInDev(id);
  const session = await api.getSession();
  const deal = await api.getDeal('deal-1');
  const user = session.role === 'Outside user' && deal.myRole ? { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role } : session;
  const view = await fn({ api, user, deal, refresh() {}, go() {} }, deal);
  document.body.innerHTML = toText(view.body);
  return document.body;
}
const tasks = (c) => renderTasks(c);
const overview = (c, deal) => renderClientOverview(c, deal, []);

for (const [who, id] of [['seller', 'u-seller'], ['buyer', 'u-buyer']]) {
  hash.value = '#/deals/deal-1/tasks';
  const t = await open(id, tasks);
  const rows = t.querySelectorAll('[data-agreement-todos] tr');
  const links = [...t.querySelectorAll('[data-agreement-todos] td strong a')];
  if (who === 'seller') {
    ok(rows.length === 1 && /\/agreements$/.test(links[0].getAttribute('href')), 'seller To-do list: one Agreements link');
    ok(!/\?a=/.test(links[0].getAttribute('href')), 'seller link opens the whole Agreements page');
  } else ok(rows.length >= 2 && links.every((a) => /agreements\?a=/.test(a.getAttribute('href'))), 'buyer To-do list unchanged: one row per agreement');
  const o = await open(id, overview);
  const todo = [...o.querySelectorAll('[data-co-todo]')];
  const ags = todo.filter((x) => x.getAttribute('data-co-agreement'));
  if (who === 'seller') {
    ok(ags.length === 1 && todo[0] === ags[0], 'seller Overview: one Agreements row, listed first');
    ok(todo.length > 1, 'seller Overview: other tasks stay listed after it');
  } else ok(ags.length >= 2 && todo[0] !== ags[0], 'buyer Overview unchanged: one row per agreement after the other tasks');
}
console.log(fail ? fail + ' failed' : 'mf-102 passed');
if (fail) process.exit(1);
