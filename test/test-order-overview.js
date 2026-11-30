/* Order overview is a real read. Hidden contacts stay hidden. A missing deal is an error, not an empty page. */
import { buildOrderOverview } from '../js/data/order-overview.js';
import { orderOverviewSupabase } from '../js/data/supabase-order-overview.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const deal = { id: 'deal-1', fileNumber: 'MD-26-97183', transactionType: 'Purchase', purchasePrice: 100, loanAmount: 80, stage: 1, status: 'Open', processorName: 'Paula Processor', processorId: 'u-proc', myRole: 'Client-Buyer', myRoles: ['Client-Buyer'], participants: [
  { role: 'Client-Buyer', contact: { firstName: 'Ben', lastName: 'Buyer', email: 'ben@example.test', phone: '301-555-0107', profileId: 'u-buyer', contactHidden: false } },
  { role: 'Listing Agent', contact: { firstName: 'Larry', lastName: 'Listing-Agent', email: 'larry@example.test', phone: '301-555-0106', profileId: 'u-lagent', contactHidden: true } },
  { role: 'Buyer Agent', contact: { firstName: 'Bianca', lastName: 'Buyer-Agent', email: 'bianca@example.test', phone: '301-555-0105', profileId: 'u-bagent', contactHidden: false } },
] };
const tasks = [{ id: 't1', dealId: 'deal-1', title: 'Earnest money deposit receipt', assignedRole: 'Client-Buyer', status: 'todo', ownerId: 'u-buyer' }, { id: 't2', dealId: 'deal-1', title: 'Seller bank', assignedRole: 'Client-Seller', status: 'todo', ownerId: 'u-seller' }];
const buyer = buildOrderOverview({ deal, me: { id: 'u-buyer', role: 'Outside user' }, tasks, documents: [{ id: 'd1', dealId: 'deal-1', sample: true }, { id: 'd2', dealId: 'deal-1' }], threads: [], activity: [{ id: 'a1', detail: 'staff only wire account 999', actorName: 'Paula' }] });
const hidden = buyer.parties.find((p) => p.label === 'Listing Agent');
ok(hidden && hidden.contactHidden && hidden.email === '' && hidden.phone === '' && !JSON.stringify(hidden).includes('larry@'), 'a hidden listing agent has no email or phone');
ok(buyer.emdPending === true && buyer.outstanding === 1, 'the buyer sees their own open task, including the EMD flag');
ok(!JSON.stringify(buyer.orderDetails).includes('999') && buyer.orderDetails.purchasePrice === 100, 'overview does not add a wire account and keeps the price already on the file');
const sales = buildOrderOverview({ deal: { ...deal, myRole: null, myRoles: [] }, me: { id: 'u-sp', role: 'Sales Person', isAdmin: false }, tasks, documents: [], threads: [], activity: [] });
ok(sales.canRequestUpdate === false && sales.canShareAccess === false && sales.parties.every((p) => p.canMessage === false), 'a view-only sales login cannot request, share, or message');
const agent = buildOrderOverview({ deal: { ...deal, myRole: 'Buyer Agent', myRoles: ['Buyer Agent'] }, me: { id: 'u-bagent', role: 'Outside user' }, tasks: [], documents: [], threads: [], activity: [], salesPeople: [{ id: 'u-sp', name: 'Sam Salesperson' }] });
ok((agent.parties.find((p) => p.salesRep) || {}).name === 'Sam Salesperson' && agent.parties.find((p) => p.label === 'Processor').name === 'Paula Processor' && agent.parties.find((p) => p.label === 'Processor').canMessage === true && agent.parties.find((p) => p.label === 'Listing Agent').canMessage === false, 'the person chosen as Processor stays Processor, and a hidden contact cannot be messaged');
const refi = buildOrderOverview({ deal: { ...deal, transactionType: 'Refinance', purchasePrice: 100 }, me: { id: 'u-proc', role: 'Processor', isAdmin: false }, tasks: [], documents: [], threads: [], activity: [] });
ok(refi.orderDetails.purchasePrice === null && refi.orderDetails.refinance === true, 'a refinance overview does not present a purchase price');
const staffTasks = [
  { id: 's1', dealId: 'deal-1', title: 'Staff review', assignedRole: 'Processor', status: 'todo', mine: true },
  { id: 's2', dealId: 'deal-1', title: 'Buyer form', assignedRole: 'Client-Buyer', status: 'todo', mine: false },
  { id: 's3', dealId: 'deal-1', title: 'Seller form', assignedRole: 'Client-Seller', status: 'todo' },
];
const staffOv = buildOrderOverview({ deal: { ...deal, myRole: null, myRoles: [], processorName: 'Paula', processorId: 'u-proc' }, me: { id: 'u-proc', role: 'Processor' }, tasks: staffTasks, documents: [], threads: [], activity: [] });
ok(staffOv.outstanding === 1 && staffOv.counts.tasks === 3, 'staff outstanding is mine; counts.tasks stays all open on the file');
let threw = false; try { buildOrderOverview({ deal: null, me: { id: 'u' } }); } catch (e) { threw = /not found/i.test(e.message); }
ok(threw, 'a missing order is an error');

const calls = [];
let activityCalls = 0;
const chain = (rows) => { const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, maybeSingle() { return Promise.resolve({ data: null, error: null }); }, then(fn) { return Promise.resolve(fn({ data: rows, error: null })); } }; return q; };
const sb = { from(table) { calls.push(table); return chain([]); } };
const api = { async getDeal(id) { if (id === 'missing') throw new Error('Order not found.'); return deal; }, async listTasks() { return tasks; }, async listDocuments() { return []; }, async listThreads() { return [{ id: 'th', subject: 'Hello', messages: [] }]; }, async listActivity() { activityCalls += 1; return { items: [{ id: 'a', createdAt: '2026-11-01T00:00:00Z', action: 'note', detail: 'Opened', actorName: 'Paula' }] }; } };
const supa = orderOverviewSupabase({ sb, ok: (r) => { if (r.error) throw new Error(r.error.message); return r.data; }, camel: (o) => o, me: async () => ({ id: 'u-proc', role: 'Processor' }), api });
const ov = await supa.getOrderOverview('deal-1');
ok(activityCalls === 0 && ov.activityDeferred === true && ov.recentActivity.length === 0 && ov.counts.activity == null, 'supabase overview does not read activity_log');
ok(ov.parties.some((p) => p.label === 'Buyer') && ov.counts.documents === 0 && ov.conversations[0].subject === 'Hello', 'supabase overview uses the deal, tasks, and threads it was given');
let missing = false; try { await supa.getOrderOverview('missing'); } catch (e) { missing = /not found/i.test(e.message); }
ok(missing, 'supabase overview does not replace a missing file with an empty page');
const ur = await supa.listUpdateRequests('deal-1');
const shares = await supa.listSharedAccess('deal-1');
ok(Array.isArray(ur) && Array.isArray(shares) && calls.includes('update_requests') && calls.includes('access_invites'), 'update requests and shared access are read from their tables');

const emailCalls = [];
const sbEmail = {
  from(table) {
    emailCalls.push(table);
    const q = {
      select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; },
      maybeSingle() { return Promise.resolve({ data: null, error: null }); },
      then(fn) {
        // FF-117: email and phone for the Processor and the Preprocessor come back from one .in() read.
        if (table === 'profiles') return Promise.resolve(fn({ data: [{ id: 'u-proc', first_name: 'Paula', last_name: 'Processor', email: 'paula@clatitle.test', phone: '301-555-0199' }], error: null }));
        return Promise.resolve(fn({ data: [], error: null }));
      },
    };
    return q;
  },
};
const apiNamed = {
  async getDeal() { return { ...deal, processorId: 'u-proc', processorName: 'Paula Processor', processorEmail: '', participants: deal.participants }; },
  async listTasks() { return []; }, async listDocuments() { return []; }, async listThreads() { return []; },
  async listActivity() { return { items: [] }; },
};
const camel = (o) => Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o;
const namedOv = await orderOverviewSupabase({
  sb: sbEmail,
  ok: (r) => { if (r && r.error) throw new Error(r.error.message); return r && Object.prototype.hasOwnProperty.call(r, 'data') ? r.data : r; },
  camel,
  me: async () => ({ id: 'u-staff', role: 'Processor' }),
  api: apiNamed,
}).getOrderOverview('deal-1');
const procParty = namedOv.parties.find((x) => x.label === 'Processor');
ok(procParty && procParty.email === 'paula@clatitle.test' && procParty.phone === '301-555-0199' && emailCalls.includes('profiles'), 'processor email loads when processorId is set even if the name is already known');

const denied = orderOverviewSupabase({
  sb: { from() { const q = { select() { return q; }, eq() { return q; }, maybeSingle() { return Promise.resolve({ data: null, error: { message: 'permission denied for column email' } }); } }; return q; } },
  ok: (r) => { if (r && r.error) throw new Error(r.error.message); return r.data; },
  camel,
  me: async () => ({ id: 'u-staff', role: 'Processor' }),
  api: apiNamed,
});
let deniedOv = null; let deniedThrew = false;
try { deniedOv = await denied.getOrderOverview('deal-1'); } catch (e) { deniedThrew = true; }
ok(!deniedThrew && deniedOv && deniedOv.parties.find((x) => x.label === 'Processor').name === 'Paula Processor', 'a denied processor email column does not reject the file overview');

const stuck = orderOverviewSupabase({
  sb: { from() { const q = { select() { return q; }, eq() { return q; }, in() { return new Promise(() => {}); } }; return q; } },
  ok: (r) => r, camel, me: async () => ({ id: 'u-staff', role: 'Processor' }), api: apiNamed,
});
const started = Date.now();
const stuckOv = await stuck.getOrderOverview('deal-1');
ok(stuckOv && stuckOv.parties.some((x) => x.label === 'Processor') && Date.now() - started < 3500, 'a processor contact read that never returns still finishes the overview');

const signedOutCalls = [];
const signedOut = orderOverviewSupabase({
  sb: {
    auth: { getSession: async () => ({ data: { session: null } }) },
    from(table) { signedOutCalls.push(table); const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, maybeSingle() { return Promise.resolve({ data: null, error: null }); }, then(fn) { return Promise.resolve(fn({ data: [], error: null })); } }; return q; },
  },
  ok: (r) => { if (r && r.error) throw new Error(r.error.message); return r && r.data; },
  camel,
  me: async () => ({ id: 'u-buyer', role: 'Outside user' }),
  api: { async getDeal() { return { ...deal, processorId: 'u-proc' }; }, async listTasks() { return []; }, async listDocuments() { return []; }, async listThreads() { return []; }, async listActivity() { return { items: [{ id: 'a', actorId: 'd3af9b26-44e1-4a72-b934-223a0982c49a', actorName: '' }] }; } },
});
const quiet = await signedOut.getOrderOverview('deal-1');
ok(quiet && !signedOutCalls.includes('profiles'), 'a file overview does not read profiles after the session is gone');
const { shouldQuietRest } = await import('../js/data/supabase-adapter.js');
ok(shouldQuietRest('https://example.supabase.co/rest/v1/profiles?select=id,first_name,last_name&id=in.(d3af)', true), 'a profiles name read is skipped after sign-out');
ok(shouldQuietRest('https://example.supabase.co/rest/v1/rpc/contact_types', true), 'contact_types is skipped after sign-out');
ok(!shouldQuietRest('https://example.supabase.co/rest/v1/rpc/portal_invite_lookup', true), 'an invite lookup still runs with no session');
ok(!shouldQuietRest('https://example.supabase.co/auth/v1/token?grant_type=password', true), 'sign-in itself is not a REST read');
ok(!shouldQuietRest('https://example.supabase.co/rest/v1/rpc/contact_types', false), 'contact_types runs while a session is open');

console.log(fail ? fail + ' failed' : 'order overview passed');
if (fail) process.exit(1);
