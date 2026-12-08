/* Deal open and the Deals list should not wait out each read.
 * The list now asks for one page (crm_deal_page). Order fields for those rows start after that page, so they are not in the first wave. The check follows that. It was not weakened.
 * A fixed delay per request. No hosted project and no secrets.
 * Run: unshare -rn node --import ./test/register-supabase-fake.mjs test/test-crm-deal-list-speed.js
 */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const local = mem();
window.localStorage = local; window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
let hash = '#/crm/deals';
const location = {
  get hash() { return hash; },
  set hash(v) { hash = String(v); },
  search: '', pathname: '/', href: 'http://localhost/',
};
window.location = location; globalThis.location = location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) { super(); if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); }); }
};
const nameForms = (root) => { root.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); }); };
const paint = (view) => { const host = document.getElementById('app'); host.innerHTML = toText(view.body); nameForms(host); if (view.mount) view.mount(host); return host; };

const { toText } = await import('../js/ui.js');
const { dealsPage } = await import('../js/pages/crm-deals.js');
const { crmSupabase } = await import('../js/data/supabase-crm.js');
const { feedbackNov4Supabase } = await import('../js/data/supabase-feedback-nov4.js');

const HOP = 60;
const DEAL = '977cffca-055e-4934-9e38-ff8ce103dd60';
const OTHER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
let fail = 0;
const check = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dealRow = {
  id: DEAL, name: '97386 Main St', fileNumber: 'MD-26-97386', propertyAddress: '97386 Main St',
  amount: 250000, loanAmount: null, stage: 'Active', status: 'Open', closingDate: '2026-12-20', openDate: '2026-11-01',
  ownerName: 'Ada Admin', salesReps: 'Ada Admin', transactionType: 'Purchase', clientName: 'Casey Sample', contactName: '',
  state: 'MD', lenderName: '', loanOfficerName: '', buyerAgentTcName: '', listingAgentTcName: '', processorName: '',
};
const filters = (scope) => ({
  scope, role: scope === 'all' ? 'Admin' : 'Sales Person',
  me: { id: 'u1', name: 'Ada Admin' },
  owners: [], clients: [], sources: [],
  statuses: ['Open', 'Closed', 'On Hold', 'Cancelled', 'All'],
});
const meUser = { id: 'u1', name: 'Ada Admin', role: 'Admin', isAdmin: true, email: 'ada@example.test', firstName: 'Ada', lastName: 'Admin' };

function client(opts = {}) {
  const spans = [];
  let inflight = 0;
  let peak = 0;
  const hop = async (name, args) => {
    const slot = { name, args: args || null, start: Date.now(), end: 0 };
    spans.push(slot);
    inflight += 1;
    peak = Math.max(peak, inflight);
    await sleep(HOP);
    inflight -= 1;
    slot.end = Date.now();
  };
  const sb = {
    from(table) {
      const api = {
        select() { return api; }, eq() { return api; }, in() { return api; }, is() { return api; }, order() { return api; }, limit() { return api; },
        maybeSingle() { return run(true); },
        then(res, rej) { return run(false).then(res, rej); },
      };
      const run = async (one) => {
        await hop('from:' + table);
        if (opts.disbError && table === 'deal_disbursements') return { data: null, error: { message: 'relation deal_disbursements does not exist' } };
        if (table === 'deal_disbursements') return { data: one ? { deal_id: DEAL, actual_revenue: 10 } : [{ deal_id: DEAL, actual_revenue: 10 }], error: null };
        if (table === 'deal_disbursement_log') return { data: [{ field_key: 'actual_revenue', old_amount: null, new_amount: 10, changed_at: '2026-12-01T00:00:00Z', changed_by: 'u1' }], error: null };
        return { data: one ? null : [], error: null };
      };
      return api;
    },
    async rpc(name, args) {
      await hop('rpc:' + name, args);
      if (name === 'crm_deal_one') return args && args.p_id === DEAL ? { data: dealRow, error: null } : { data: null, error: null };
      if (name === 'crm_deal_filters') return { data: filters(opts.scope || 'all'), error: null };
      if (name === 'crm_deals') return { data: [dealRow], error: null };
      if (name === 'crm_deal_page') return { data: { rows: [dealRow], total: 1, limit: 100, offset: 0 }, error: null };
      if (name === 'crm_deal_order_fields' || name === 'crm_deal_order_field') return { data: name === 'crm_deal_order_field' ? { id: DEAL, state: 'MD', lenderName: '', loanOfficerName: '', buyerAgentTcName: '', listingAgentTcName: '', processorName: '' } : [], error: null };
      if (name === 'crm_assignees') return { data: [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }], error: null };
      if (name === 'deal_contacts') return { data: [], error: null };
      return { data: [], error: null };
    },
  };
  const ok = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : null; };
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  const crm = crmSupabase({ sb, ok, camel, me: async () => meUser, flags: { crm: true } });
  const extra = feedbackNov4Supabase({ sb, ok, me: async () => meUser });
  const api = Object.assign(crm, extra);
  return { api, spans, peak: () => peak };
}

function wavesOf(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const waves = [];
  for (const e of sorted) {
    const w = waves[waves.length - 1];
    if (w && e.start < w.end - 15) { w.end = Math.max(w.end, e.end); w.names.push(e.name); }
    else waves.push({ end: e.end, names: [e.name] });
  }
  return waves;
}
const overlap = (a, b) => !!(a && b && a.start < b.end - 15 && b.start < a.end - 15);
const find = (list, name) => list.find((s) => s.name === name);
const count = (list, name) => list.filter((s) => s.name === name).length;

const staff = { id: 'u1', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin' };

hash = '#/crm/deals/' + DEAL;
const openClient = client();
const tOpen = Date.now();
const opened = await dealsPage({ api: openClient.api, me: staff, params: { id: DEAL }, refresh() {}, cfg: null, assignees: [] });
const openMs = Date.now() - tOpen;
const openSpans = openClient.spans.map((s) => ({ ...s }));
const openWaves = wavesOf(openSpans);
const openHtml = toText(opened.body);
console.log('DEAL-OPEN', JSON.stringify({ ms: openMs, hop: HOP, requests: openSpans.length, peak: openClient.peak(), waves: openWaves.map((w) => w.names) }));
const one = find(openSpans, 'rpc:crm_deal_one');
const disb = find(openSpans, 'from:deal_disbursements');
const log = find(openSpans, 'from:deal_disbursement_log');
check(count(openSpans, 'rpc:crm_deal_one') === 1 && count(openSpans, 'from:deal_disbursements') === 1 && count(openSpans, 'from:deal_disbursement_log') === 1, 'opening a deal reads the deal once and the disbursement row and its log once');
check(overlap(one, disb) && overlap(disb, log), 'the disbursement row and its log run with the deal, not after it (' + openWaves.length + ' waves)');
check(openWaves.length <= 3, 'deal open stays within three waves (' + openWaves.length + ')');
check(openHtml.includes('MD-26-97386') && openHtml.includes('97386 Main St') && openHtml.includes('$10.00') && openHtml.includes('1 change(s) logged.'), 'the opened deal still shows the file, the address, and the disbursement amount');

hash = '#/crm/deals/' + DEAL;
const brokenClient = client({ disbError: true });
let brokenHtml = '';
let brokenErr = '';
try {
  const broken = await dealsPage({ api: brokenClient.api, me: staff, params: { id: DEAL }, refresh() {}, cfg: null, assignees: [] });
  brokenHtml = toText(broken.body);
} catch (e) { brokenErr = e.message; }
check(!brokenErr && brokenHtml.includes('MD-26-97386') && !brokenHtml.includes('does not exist'), 'a failed disbursement read still opens the deal and does not show the database error');

hash = '#/crm/deals';
const listClient = client();
const tList = Date.now();
const list = await dealsPage({ api: listClient.api, me: staff, params: {}, refresh() {}, cfg: { customFields: [] } });
const listMs = Date.now() - tList;
await sleep(HOP + 30);
const listSpans = listClient.spans.map((s) => ({ ...s }));
const listWaves = wavesOf(listSpans);
const listHtml = toText(list.body);
console.log('DEALS-LIST', JSON.stringify({ ms: listMs, hop: HOP, requests: listSpans.length, peak: listClient.peak(), waves: listWaves.map((w) => w.names) }));
const filtersSpan = find(listSpans, 'rpc:crm_deal_filters');
const dealsSpan = find(listSpans, 'rpc:crm_deal_page');
const orderSpan = find(listSpans, 'rpc:crm_deal_order_fields');
const viewsSpan = find(listSpans, 'from:crm_views');
check(count(listSpans, 'rpc:crm_deal_filters') === 1 && count(listSpans, 'rpc:crm_deal_page') === 1 && count(listSpans, 'rpc:crm_deals') === 0 && count(listSpans, 'rpc:crm_deal_order_fields') === 1 && count(listSpans, 'from:crm_views') === 1, 'the Deals list reads filters, one page, order fields for that page, and views once each');
check(overlap(filtersSpan, dealsSpan) && overlap(filtersSpan, viewsSpan) && dealsSpan && orderSpan && orderSpan.start >= dealsSpan.end - 15, 'filters, the page, and the views bar leave together, and order fields wait for that page (' + listWaves.length + ' waves)');
check(listWaves.length <= 2, 'the Deals list stays within two waves (' + listWaves.length + ')');
check(listMs < HOP * 2, 'the list returns before order fields and Last Activity finish (' + listMs + ' ms)');
check(listHtml.includes('All Deals') && listHtml.includes('You see every deal owner'), 'the list body still has the views bar before the rows are drawn');
const listHost = paint(list);
check(!!listHost.querySelector('[data-open="' + DEAL + '"]') && listHost.textContent.includes('97386 Main St'), 'the list still shows the deal after it draws');
check(dealsSpan.args && dealsSpan.args.p_filter && dealsSpan.args.p_filter.status === 'Open' && !dealsSpan.args.p_filter.ownerId && !dealsSpan.args.p_filter.clientId, 'the usual list still asks for open deals and does not send an owner or a client');

hash = '#/crm/deals?owner=' + OTHER + '&status=Open';
const salesClient = client({ scope: 'own' });
const sales = await dealsPage({ api: salesClient.api, me: { ...staff, role: 'Sales Person', isAdmin: false, canConfigure: false }, params: {}, refresh() {}, cfg: { customFields: [] } });
const salesDeals = salesClient.spans.filter((s) => s.name === 'rpc:crm_deal_page');
const salesHtml = toText(sales.body);
check(salesDeals.length === 1 && salesDeals[0].args && salesDeals[0].args.p_filter && !salesDeals[0].args.p_filter.ownerId && !salesDeals[0].args.p_filter.clientId, 'a salesperson link that names another owner still asks only for their own deals');
check(salesHtml.includes('You see only your own deals.'), 'that salesperson still sees the own-deals note');

hash = '#/crm/deals?owner=' + OTHER;
const adminClient = client({ scope: 'all' });
await dealsPage({ api: adminClient.api, me: staff, params: {}, refresh() {}, cfg: { customFields: [] } });
const adminDeals = adminClient.spans.filter((s) => s.name === 'rpc:crm_deal_page');
check(adminDeals.length === 1 && adminDeals[0].args && adminDeals[0].args.p_filter && adminDeals[0].args.p_filter.ownerId === OTHER, 'an admin link that names an owner still sends that owner');

console.log(fail ? fail + ' failed' : 'crm deal list speed passed');
if (fail) process.exit(1);
