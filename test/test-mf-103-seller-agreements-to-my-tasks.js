/* MF-103 (Matt, Dec 2): after the SELLER acknowledges the last agreement they go to My Tasks automatically (no button). Buyer unchanged. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { render } from '../js/pages/dealagreements.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
Object.defineProperty(globalThis, 'location', { configurable: true, value: { hash: '#/deals/deal-1/agreements', pathname: '/', search: '' } });
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
function mapStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const api = createMockAdapter({ storage: mapStore(), sessionStorage: mapStore() });
const tick = () => new Promise((r) => setTimeout(r, 30));

async function walk(id) {
  await api.signInDev(id);
  const session = await api.getSession(); const deal = await api.getDeal('deal-1');
  const user = session.role === 'Outside user' && deal.myRole ? { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role } : session;
  const gone = []; let refreshes = 0; const log = [];
  for (let guard = 0; guard < 6; guard++) {
    const view = await render({ api, user, deal, refresh() { refreshes++; }, go(p) { gone.push(p); } });
    document.body.innerHTML = toText(view.body); view.mount(document.body);
    const forms = [...document.body.querySelectorAll('form.ackf')];
    log.push(forms.length);
    if (!forms.length) break;
    const f = forms[0]; f.querySelector('input[name=read]').checked = true;
    const before = { gone: gone.length, refreshes };
    f.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick();
    log.push(`after:${gone.length - before.gone}/${refreshes - before.refreshes}`);
    if (gone.length) break;
  }
  return { gone, log, refreshes };
}
const seller = await walk('u-seller');
ok(seller.gone.length === 1 && seller.gone[0] === '/deals/deal-1/tasks?mine=1', `seller goes to My Tasks after the last agreement (${seller.log.join(' ')})`);
ok(seller.refreshes >= 1, 'seller stays on Agreements (refresh) until the last one is acknowledged');
const buyer = await walk('u-buyer');
ok(buyer.gone.length === 0, `buyer is never redirected (${buyer.log.join(' ')})`);
ok(buyer.log[buyer.log.length - 1] === 0 || buyer.log.some((x) => x === 0), 'buyer walk reached no forms left, still on the page');
console.log(fail ? fail + ' failed' : 'mf-103 passed');
if (fail) process.exit(1);
