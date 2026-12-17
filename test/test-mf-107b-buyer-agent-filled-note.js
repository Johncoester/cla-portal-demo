/* MF-107b (Matt, Dec 16, Gmail 1a27fd4d1748cf07): buyer and agent tasks get the MF-107 seller rule. "Your agent filled this in for you..."
   shows on an own task only when someone other than the owner saved it. Hosted task rows carry ownerProfileId (no ownerId). */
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
for (const [role, me, other] of [['Client-Buyer', 'u-b', 'u-bagent'], ['Buyer Agent', 'u-bagent', 'u-proc'], ['Listing Agent', 'u-lagent', 'u-proc'], ['Client-Seller', 'u-s', 'u-lagent']]) {
  const own = { mine: true, assignedRole: role, ownerProfileId: me, savedBy: me };
  ok(agentFilledNote(own, me) === false, `${role}: hosted task the owner saved: no note`);
  ok(agentFilledNote({ ...own, ownerProfileId: null }, me) === false, `${role}: hosted copy with no owner yet, saved by the viewer: no note`);
  ok(agentFilledNote({ ...own, savedBy: other }, me) === true, `${role}: hosted task someone else saved: the note shows`);
  ok(agentFilledNote({ ...own, ownerId: me, savedBy: me }, me) === false, `${role}: demo data (ownerId) saved by the owner: no note`);
  ok(agentFilledNote({ ...own, savedBy: other, mine: false }, me) === false, `${role}: not the viewer's own task: no note`);
  ok(agentFilledNote({ ...own, savedBy: null }, me) === false, `${role}: nothing saved yet: no note`);
}

// the whole task page, with the task shaped the way hosted rows are
function mapStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const api = createMockAdapter({ storage: mapStore(), sessionStorage: mapStore() });
async function page(userId, role, shape) {
  await api.signInDev(userId); const session = await api.getSession(); const deal = await api.getDeal('deal-1');
  const user = session.role === 'Outside user' && deal.myRole ? { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role } : session;
  const list = await api.listTasks('deal-1'); const t0 = list.find((t) => t.assignedRole === role && t.kind === 'form' && t.mine);
  if (!t0) throw new Error('no form task for ' + role);
  const real = api.getTask.bind(api);
  api.getTask = async (id) => shape(await real(id), user);
  hash.value = `#/deals/deal-1/tasks/${t0.id}`;
  const view = await render({ api, user, deal, refresh() {}, go() {}, params: { sub: t0.id } });
  api.getTask = real; document.body.innerHTML = toText(view.body);
  return document.body.textContent.includes('Your agent filled this in for you');
}
const hosted = (by) => (t, user) => { const { ownerId, ...rest } = t; return { ...rest, ownerProfileId: ownerId, savedBy: by === 'self' ? user.id : by }; };
for (const [userId, role, agent] of [['u-buyer', 'Client-Buyer', 'u-bagent'], ['u-bagent', 'Buyer Agent', 'u-proc'], ['u-lagent', 'Listing Agent', 'u-proc'], ['u-seller', 'Client-Seller', 'u-lagent']]) {
  ok((await page(userId, role, hosted('self'))) === false, `${role} opens a form task they saved themselves (hosted shape): no note`);
  ok((await page(userId, role, hosted(agent))) === true, `${role} opens a form task someone else saved (hosted shape): the note shows`);
}
console.log(fail ? fail + ' failed' : 'mf-107b passed');
if (fail) process.exit(1);
