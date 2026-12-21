/* NG-5 (Nathaly Guerrero, Dec 17 2026, Gmail 1a2847c7dea8a6af; confirmed Gmail 1a2850aa6ce2d098).
   The buyer's and seller's "Your agent" card on Open Orders (client home) and on the file Overview is a compact side card on the right,
   not a wide bar across the top, and its "YOUR AGENT" label is bold. Local mock data only. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { renderClientOverview } from '../js/pages/client-overview.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const dom = (h) => parseHTML('<div id="r">' + h + '</div>').document.getElementById('r');

// ---- Open Orders / client home: app.js puts the page first and the agent card after it, in a side-by-side grid ----
const app = readFileSync('js/app.js', 'utf8');
const home = app.match(/html`<div class="with-agent agent-home"[^`]*`/);
ok(!!home, 'the client home (no file open) uses the side-by-side "agent-home" layout');
ok(home && home[0].indexOf('id="view"') < home[0].indexOf('${agentCard}'), 'on the client home the page (the client\'s orders) comes before the agent card, so the card is on the right');
ok(!/agent-inline" data-with-agent data-agent-inline>\$\{agentCard\}/.test(app), 'the agent card is no longer a wide bar above the client home');
ok(app.includes('data-agent-inline'), 'the client home agent wrapper keeps data-agent-inline for the existing walkthrough check');
ok(/deal \? html`<div class="with-agent" data-with-agent><div id="view">\$\{view\.body\}<\/div>\$\{agentCard\}<\/div>`/.test(app), 'inside a file the other tabs keep their right-side agent card unchanged');

// ---- File Overview: buyer and seller ----
for (const [uid, role, side] of [['u-buyer', 'Client-Buyer', 'buyer'], ['u-seller', 'Client-Seller', 'seller']]) {
  const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
  await api.signInDev(uid);
  const profile = await api.getMyProfile();
  const user = { ...profile, role, roles: [role] };
  let deal = null;
  for (const id of ['deal-1', 'deal-2', 'deal-3']) { try { const d = await api.getDeal(id); const ag = await api.listMyAgents({ dealId: id }); if (d && ag && ag.length) { deal = d; break; } } catch (e) { /* not this file */ } }
  ok(!!deal, `${role}: found a mock file with an agent`);
  if (!deal) continue;
  const view = await renderClientOverview({ api, user, go() {}, refresh() {}, wireModal() {}, shareModal() {} }, deal, []);
  const root = dom(toText(view.body));
  const page = root.querySelector('[data-client-overview]');
  ok(page && page.getAttribute('data-client-overview') === side, `${role}: the Overview is the ${side} overview`);
  const card = root.querySelector('[data-co-your-agent] [data-your-agent]');
  ok(!!card, `${role}: the Overview still shows the Your Agent card`);
  ok(!root.querySelector('.agent-inline'), `${role}: the Overview agent card is no longer the wide inline bar`);
  const grid = root.querySelector('[data-co-overview-agent]');
  ok(grid && grid.classList.contains('with-agent'), `${role}: the Overview puts the content and the agent card in the side-by-side layout`);
  const main = grid && grid.querySelector(':scope > .co-overview-main');
  const sideCol = grid && grid.querySelector(':scope > [data-co-your-agent]');
  ok(main && sideCol && [...grid.children].indexOf(main) < [...grid.children].indexOf(sideCol), `${role}: the client's own Overview content comes first, the agent card is the right column`);
  ok(main && main.querySelector('[data-co-progress]'), `${role}: the closing progress is in the client's main column`);
  const greet = root.querySelector('[data-co-greet]');
  ok(greet && card && (greet.compareDocumentPosition(card) & 4), `${role}: the client's greeting comes before the agent card`);
  ok(card && /your agents?/i.test(card.querySelector('.ya-head')?.textContent || ''), `${role}: the card is labeled "Your agent"`);
}

// ---- Styles ----
const css = readFileSync('css/portal.css', 'utf8');
ok(/\.your-agent \.ya-head \{ font-weight: 800; font-size: 14px;/.test(css), 'the "YOUR AGENT" label is bold and larger');
ok(/@media \(max-width: 900px\) \{\s*\/\* phone \/ tablet[^*]*\*\/\s*\.with-agent\.agent-home \.your-agent, \.co-overview-agent \.your-agent \{ order: 0;/.test(css), 'on a phone the agent card goes under the client\'s own content on the home and Overview');
ok(readFileSync('index.html', 'utf8').includes('css/portal.css?v=202612210610'), 'the page loads the new stylesheet');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('NG-5 checks passed');
