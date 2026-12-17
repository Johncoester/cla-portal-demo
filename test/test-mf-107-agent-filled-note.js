/* MF-107 (Matt, Dec 2): "Your agent filled this in for you..." must not show on a seller task the seller filled in. Hosted tasks carry ownerProfileId (no ownerId). */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { agentFilledNote, render } from '../js/pages/dealtaskform.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const hash = { value: '#/deals/deal-1/tasks' };
Object.defineProperty(globalThis, 'location', { configurable: true, value: { get hash() { return hash.value; }, set hash(v) { hash.value = v; }, pathname: '/', search: '' } });
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// the rule itself
const hostedSeller = { mine: true, assignedRole: 'Client-Seller', ownerProfileId: 'u-s', savedBy: 'u-s' };
ok(agentFilledNote(hostedSeller, 'u-s') === false, 'hosted seller task the seller saved: no note');
ok(agentFilledNote({ ...hostedSeller, ownerProfileId: null }, 'u-s') === false, 'hosted seller copy with no owner yet, saved by the seller: no note');
ok(agentFilledNote({ ...hostedSeller, savedBy: 'u-agent' }, 'u-s') === true, 'seller task an agent saved: the note stays');
ok(agentFilledNote({ ...hostedSeller, ownerProfileId: null, savedBy: 'u-agent' }, 'u-s') === true, 'agent-saved seller copy with no owner yet: the note stays');
ok(agentFilledNote({ ...hostedSeller, mine: false, savedBy: 'u-agent' }, 'u-s') === false, 'not the viewer\'s own task: no note');
ok(agentFilledNote({ ...hostedSeller, savedBy: null }, 'u-s') === false, 'nothing saved yet: no note');
ok(agentFilledNote({ mine: true, assignedRole: 'Client-Buyer', ownerProfileId: 'u-b', savedBy: 'u-b' }, 'u-b') === false, 'buyer task the buyer saved: no note (MF-107b: Matt said yes, Dec 16)');
ok(agentFilledNote({ mine: true, assignedRole: 'Client-Buyer', ownerId: 'u-b', savedBy: 'u-b' }, 'u-b') === false, 'buyer task with ownerId (demo data): unchanged');

// the whole task page, with the task shaped the way hosted rows are
function mapStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const api = createMockAdapter({ storage: mapStore(), sessionStorage: mapStore() });
async function page(userId, role, pick, shape) {
  await api.signInDev(userId); const session = await api.getSession(); const deal = await api.getDeal('deal-1');
  const user = session.role === 'Outside user' && deal.myRole ? { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role } : session;
  const list = await api.listTasks('deal-1'); const t0 = list.find((t) => t.assignedRole === role && t.kind === 'form' && t.mine && pick(t));
  if (!t0) throw new Error('no task for ' + role);
  const real = api.getTask.bind(api);
  api.getTask = async (id) => { const t = await real(id); const out = shape(t, user); return out; };
  hash.value = `#/deals/deal-1/tasks/${t0.id}`;
  const view = await render({ api, user, deal, refresh() {}, go() {}, params: { sub: t0.id } });
  api.getTask = real; document.body.innerHTML = toText(view.body);
  return document.body.textContent.includes('Your agent filled this in for you');
}
const hosted = (by) => (t, user) => { const { ownerId, ...rest } = t; return { ...rest, ownerProfileId: ownerId, savedBy: by === 'self' ? user.id : by }; };
ok((await page('u-seller', 'Client-Seller', () => true, hosted('self'))) === false, 'seller opens a task they saved themselves (hosted shape): no note');
ok((await page('u-seller', 'Client-Seller', () => true, hosted('u-lagent'))) === true, 'seller opens a task an agent saved: the note shows');
ok((await page('u-buyer', 'Client-Buyer', () => true, hosted('self'))) === false, 'buyer opens a task they saved themselves (hosted shape): no note (MF-107b)');
ok((await page('u-buyer', 'Client-Buyer', () => true, hosted('u-bagent'))) === true, 'buyer opens a task an agent saved (hosted shape): the note shows (MF-107b)');
console.log(fail ? fail + ' failed' : 'mf-107 passed');
if (fail) process.exit(1);
