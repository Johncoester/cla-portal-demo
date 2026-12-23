/* MF-171 follow-up (Dec 22 2026): on hosted TEST the phone's top Inbox button showed no unread count, while the This File
 * menu's Inbox entry showed one (Super admin, MD-26-97680: "Inbox 11"). Cause: the top button read only deal.unread, which
 * hosted file reads do not carry. The menu's Inbox entry falls back to an empty count slot that rememberCounts() fills from
 * counts.inbox after the page paints.
 *
 * Behaviour test: boots the real app shell on the mock data in a local DOM (linkedom), with deal.unread removed from the file
 * read the way hosted data has none, and with the counts read held back so the count arrives after the first paint.
 * Checks the top button and the menu's Inbox entry show the same number: nothing before the count arrives, the count when it
 * arrives, the new number after a conversation is read (cla:thread-read), and nothing (hidden, no empty bubble) at zero.
 * Also checks the mock case where deal.unread is set, and that the light layout (TC, buyer, seller, agent-client) has no top button.
 * Mock data only. No browser, no hosted project, no secrets.
 * Run: node test/test-mf-171-late-inbox-count.js */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/js\/app\.js\?v=(\d+)/)[1];
const adapterStamp = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').match(/data\/adapter\.js\?v=(\d+)/)[1];

async function boot({ who, dealId, stripUnread, holdCounts }) {
  const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
  const local = mem(); const session = mem();
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.localStorage = local; window.sessionStorage = session;
  globalThis.window = window; globalThis.document = document;
  globalThis.localStorage = local; globalThis.sessionStorage = session;
  globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event; globalThis.CustomEvent = window.CustomEvent;
  window.CLA_PORTAL_CONFIG = { mode: 'mock' };
  window.CLA_WS_DEFAULT = 'everything';
  const location = { hash: '#/deals/' + dealId + '/documents', search: '', pathname: '/', href: 'http://localhost/' };
  window.location = location; globalThis.location = location;
  window.history = { replaceState() {} }; globalThis.history = window.history;
  // the same adapter module instance the shell loads (js/app.js imports it with the cache stamp)
  const { getAdapter } = await import('../js/data/adapter.js?v=' + adapterStamp);
  const api = await getAdapter();
  const orig = { getDeal: api.getDeal, getOrderOverview: api.getOrderOverview };
  if (stripUnread) {
    const f = api.getDeal.bind(api);
    api.getDeal = async (...a) => { const d = await f(...a); if (!d) return d; const c = { ...d }; delete c.unread; return c; };
  }
  let release = null; let held = holdCounts ? new Promise((r) => { release = r; }) : null;
  let fakeInbox = null; let countReads = 0;
  {
    const f = api.getOrderOverview.bind(api);
    api.getOrderOverview = async (...a) => { let o = await f(...a); countReads++; if (held) await held; if (fakeInbox !== null && o && o.counts) o = { ...o, counts: { ...o.counts, inbox: fakeInbox } }; return o; };
  }
  await api.signInDev(who);
  const app = await import('../js/app.js?v=' + stamp + '&' + who + dealId + (stripUnread ? 's' : '') + (holdCounts ? 'h' : ''));
  await app.render();
  await wait(250);
  const root = document.querySelector('#app');
  const visible = (e) => !!e && !e.hasAttribute('hidden');
  const snap = () => {
    const q = root.querySelector('[data-mf170-quick="inbox"]');
    const menu = [...root.querySelectorAll('a.nav-link')].find((e) => e.getAttribute('href') === '#/deals/' + dealId + '/inbox');
    const topBadges = q ? [...q.querySelectorAll('.nav-badge, .tab-count')] : [];
    const menuBadges = menu ? [...menu.querySelectorAll('.nav-badge, .tab-count')] : [];
    const topShown = topBadges.filter(visible); const menuShown = menuBadges.filter(visible);
    return {
      quickNav: !!root.querySelector('[data-mf170-quick-nav]'),
      clientShell: !!root.querySelector('[data-client-shell]'),
      top: topShown.length ? topShown.map((e) => e.textContent.trim()).join('+') : '',
      topShownCount: topShown.length,
      menu: menuShown.length ? menuShown.map((e) => e.textContent.trim()).join('+') : '',
      menuShownCount: menuShown.length,
      bell: !!root.querySelector('[data-bell]'),
    };
  };
  const restore = () => { api.getDeal = orig.getDeal; api.getOrderOverview = orig.getOrderOverview; };
  return {
    restore,
    snap,
    reads: () => countReads,
    release: async () => { if (release) { release(); held = null; } await wait(250); },
    read: async (n) => { fakeInbox = n; window.dispatchEvent(new CustomEvent('cla:thread-read', { detail: { dealId } })); await wait(250); },
  };
}

const same = (s) => s.top === s.menu && s.topShownCount === s.menuShownCount && s.topShownCount <= 1;
const show = (s) => `top "${s.top}" (${s.topShownCount} shown), menu "${s.menu}" (${s.menuShownCount} shown)`;

// Hosted-like data: no deal.unread. Roles that use the This File layout.
const roles = ([['u-admin', 'Super admin'], ['u-adam', 'Admin'], ['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent']]);
for (const [who, label] of roles) {
  const b = await boot({ who, dealId: 'deal-1', stripUnread: true, holdCounts: true });
  let s = b.snap();
  ok(s.quickNav, `${label}: the phone's top buttons next to This File are on the page`);
  ok(s.top === '' && s.menu === '', `${label}: before the count arrives neither the top Inbox button nor the menu shows a number (${show(s)})`);
  await b.release();
  s = b.snap();
  ok(s.menu !== '' && Number(s.menu) > 0, `${label}: the menu's Inbox entry shows the unread count once it arrives (${show(s)})`);
  ok(s.top !== '' && same(s), `${label}: the top Inbox button shows the same number as the menu's Inbox entry once it arrives (${show(s)})`);
  const readsBefore = b.reads();
  await b.read(2);
  s = b.snap();
  ok(s.top === '2' && same(s), `${label}: after a conversation is read (count 2) the top button follows the menu (${show(s)})`);
  ok(b.reads() - readsBefore <= 1, `${label}: the recount after reading uses the one counts read, no extra read (${b.reads() - readsBefore})`);
  await b.read(0);
  s = b.snap();
  ok(s.top === '' && s.topShownCount === 0 && same(s), `${label}: at zero the top button badge is hidden, with no empty bubble (${show(s)})`);
  ok(s.bell, `${label}: the top bell is still there`);
  b.restore();
}

// Mock data where the file carries deal.unread: the top button keeps showing it, one badge only.
{
  const b = await boot({ who: 'u-admin', dealId: 'deal-1', stripUnread: false, holdCounts: false });
  const s = b.snap();
  ok(s.top !== '' && same(s), `Super admin, file with deal.unread: the top button shows the same number as the menu, one badge (${show(s)})`);
  b.restore();
}

// Light layout: TC, buyer, seller and an agent who is also a client have no This File top buttons, so nothing changes for them.
// MF-179 (Matt Landsberg, Dec 22 2026, tracker row 709): buyers and sellers on a phone now get the same top row as the other
// roles, including the Messages button with the unread count. The old loop also required Client-Buyer and Client-Seller to have
// no top buttons; that was the MF-170 choice to leave the client layout alone, which MF-179 changes. TC and an agent who is also
// a client are unchanged and still checked here; buyers and sellers are checked below for the same count as the menu.
for (const [who, dealId, label] of [['u-tc', 'deal-1', 'Transaction Coordinator'], ['u-selfrep', 'deal-4', 'agent who is also a client']]) {
  const b = await boot({ who, dealId, stripUnread: true, holdCounts: false });
  const s = b.snap();
  ok(s.clientShell && !s.quickNav, `${label}: light file layout, no top Inbox button added (client shell ${s.clientShell}, top buttons ${s.quickNav})`);
  b.restore();
}
for (const [who, dealId, label] of [['u-buyer', 'deal-1', 'Client-Buyer'], ['u-seller', 'deal-1', 'Client-Seller']]) {
  // The client pages read their counts while the page draws (not after it paints), so the counts read is not held back here.
  const b = await boot({ who, dealId, stripUnread: true, holdCounts: false });
  let s = b.snap();
  ok(s.clientShell && s.quickNav, `${label}: MF-179 phone top row next to This File is on the page (client shell ${s.clientShell}, top buttons ${s.quickNav})`);
  ok(s.menu !== '' && Number(s.menu) > 0 && s.top !== '' && same(s), `${label}: the top Messages button shows the same number as the This File menu's Messages entry (${show(s)})`);
  await b.read(2);
  s = b.snap();
  ok(s.top === '2' && same(s), `${label}: after a conversation is read (count 2) the top Messages button follows the menu (${show(s)})`);
  await b.read(0);
  s = b.snap();
  ok(s.top === '' && s.topShownCount === 0 && same(s), `${label}: at zero the top Messages badge is hidden (${show(s)})`);
  b.restore();
}

console.log(fail ? fail + ' failed' : 'MF-171 late inbox count passed');
process.exit(fail ? 1 : 0);
