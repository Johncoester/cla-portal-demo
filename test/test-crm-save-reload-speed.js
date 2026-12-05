/* After Save, the lead page and the company page should not wait out each read.
 * A fixed delay per request. No hosted project and no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-crm-save-reload-speed.js
 *
 * Serial reload on main, same 60 ms hop, second render, caches warm:
 * Lead save before: 9 waves, 544 ms, 9 requests.
 * Company save before: 6 waves, 363 ms, 6 requests.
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
let hash = '#/crm/leads';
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

const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/crm.js');
const { crmSupabase } = await import('../js/data/supabase-crm.js');

const HOP = 60;
const LEAD = '11111111-1111-4111-8111-111111111111';
const LEAD2 = '22222222-2222-4222-8222-222222222222';
const ACCT = '33333333-3333-4333-8333-333333333333';
const ACCT2 = '44444444-4444-4444-8444-444444444444';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
let fail = 0;
let leaks = 0;
process.on('unhandledRejection', () => { leaks += 1; });
const check = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = () => sleep(HOP + 40);

const meUser = { id: 'u1', name: 'Ada Admin', role: 'Admin', isAdmin: true, email: 'ada@example.test', firstName: 'Ada', lastName: 'Admin' };
const leadRow = (id, first, last, extra = {}) => ({
  id, first_name: first, last_name: last, company: 'Harbor Title', email: `${first.toLowerCase()}@example.test`, phone: '3015550101',
  source: 'Referral', status: 'New', notes: 'Looking', owner_id: 'u1', account_id: null, converted_at: null, archived_at: null,
  created_at: '2026-12-01T15:00:00Z', contact_type: 'realtor', role_in_company: '', ...extra,
});
const leads = [
  leadRow(LEAD, 'Riley', 'Sample'),
  leadRow(LEAD2, 'Alex', 'Other'),
];
const accounts = [
  { id: ACCT, name: 'Harbor Title', kind: 'brokerage', phone: '301-555-0100', website: 'https://harbor.example.test', city: 'Rockville', state: 'MD', notes: 'Kept', owner_id: 'u1', ownerName: 'Ada Admin', archived: false, archived_at: null, canEdit: true },
  { id: ACCT2, name: 'Other Co', kind: 'other', phone: '', website: '', city: '', state: 'MD', notes: '', owner_id: 'u1', ownerName: 'Ada Admin', archived: false, archived_at: null, canEdit: true },
];
const note = (id, entity, entityId, subject) => ({
  id, entity, entity_id: entityId, kind: 'note', subject, body: '', status: 'done', created_at: '2026-12-02T15:00:00Z', created_by: 'u1', owner_id: 'u1',
});
const file = (id, entity, entityId, name) => ({
  id, entity, entity_id: entityId, note_id: null, name, mime_type: 'application/pdf', size: 1200, uploaded_by: 'u1', created_at: '2026-12-02T15:00:00Z',
});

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
  const user = opts.user || meUser;
  const sb = {
    from(table) {
      const filters = [];
      const api = {
        select() { return api; }, eq(col, val) { filters.push({ op: 'eq', col, val }); return api; },
        in(col, val) { filters.push({ op: 'in', col, val }); return api; },
        is() { return api; }, order() { return api; }, limit() { return api; }, gte() { return api; }, neq() { return api; },
        maybeSingle() { return run(true); },
        then(res, rej) { return run(false).then(res, rej); },
      };
      const run = async (one) => {
        const args = { one, filters: filters.map((f) => ({ op: f.op, col: f.col, val: f.val })) };
        await hop('from:' + table, args);
        return answerFrom(table, one, args.filters, opts);
      };
      return api;
    },
    async rpc(name, args) {
      await hop('rpc:' + name, args || {});
      return answerRpc(name, args || {}, opts);
    },
  };
  const ok = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : null; };
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  const crm = crmSupabase({ sb, ok, camel, me: async () => user, flags: { crm: true } });
  return { api: crm, spans, peak: () => peak, reset() { spans.length = 0; inflight = 0; peak = 0; } };
}

function answerFrom(table, one, filters, opts) {
  const eq = (col) => { const hit = filters.find((f) => f.op === 'eq' && f.col === col); return hit ? hit.val : undefined; };
  const stamped = filters.some((f) => f.op === 'in');
  if (table === 'crm_leads') {
    const rows = leads.map((l) => ({ ...l, ...(opts.converted && l.id === LEAD ? { converted_at: '2026-12-04T15:00:00Z', converted_contact_id: 'c9', status: 'Converted/Current Client' } : {}) }));
    if (one) { const row = rows.find((l) => l.id === eq('id')) || null; return { data: row, error: null }; }
    return { data: rows, error: null };
  }
  if (table === 'crm_attachments') {
    if (opts.fileError) return { data: null, error: { message: 'Could not load the files.' } };
    const entity = eq('entity'); const id = eq('entity_id');
    const rows = [];
    if (entity === 'lead' && id === LEAD) rows.push(file('file1', 'lead', LEAD, 'contract.pdf'));
    if (entity === 'account' && id === ACCT) rows.push(file('file2', 'account', ACCT, 'deed.pdf'));
    return { data: one ? rows[0] || null : rows, error: null };
  }
  if (table === 'crm_activities') {
    if (opts.notesError && !stamped) return { data: null, error: { message: 'Could not load the notes.' } };
    if (stamped) return { data: [], error: null };
    const entity = eq('entity'); const id = eq('entity_id');
    const rows = [];
    if (entity === 'lead' && id === LEAD) rows.push(note('note1', 'lead', LEAD, 'Fee <due>'));
    if (entity === 'account' && id === ACCT) rows.push(note('note2', 'account', ACCT, 'Site visit'));
    return { data: rows, error: null };
  }
  if (table === 'crm_emails') {
    if (opts.emailError) return { data: null, error: { message: 'Could not load the emails.' } };
    const entity = eq('entity'); const id = eq('entity_id');
    if (entity === 'lead' && id === LEAD) return { data: [{ id: 'em1', from_email: 'ada@example.test', to_emails: ['riley@example.test'], cc_emails: [], bcc_emails: [], subject: 'Hello Riley', body_html: '<p>Hi</p>', status: 'drafted', scheduled_at: null, created_at: '2026-12-03T15:00:00Z' }], error: null };
    if (entity === 'account' && id === ACCT) return { data: [{ id: 'em2', from_email: 'ada@example.test', to_emails: ['office@harbor.example.test'], cc_emails: [], bcc_emails: [], subject: 'Hello Harbor', body_html: '<p>Hi</p>', status: 'drafted', scheduled_at: null, created_at: '2026-12-03T15:00:00Z' }], error: null };
    return { data: [], error: null };
  }
  if (table === 'crm_opportunities') {
    if (opts.oppError) return { data: null, error: { message: 'Could not load the pipeline.' } };
    if (eq('account_id') === ACCT) return { data: [{ id: 'opp1', name: 'Harbor referral', stage: 'New', account_id: ACCT, est_volume: 1000, archived_at: null }], error: null };
    return { data: [], error: null };
  }
  return { data: one ? null : [], error: null };
}
function answerRpc(name, args, opts) {
  if (name === 'crm_owners' || name === 'crm_assignees') return { data: [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }], error: null };
  if (name === 'crm_settings') return { data: {}, error: null };
  if (name === 'crm_account_list') {
    if (opts.listError) return { data: null, error: { message: 'Could not load the companies.' } };
    if (opts.missingCompany) return { data: [], error: null };
    return { data: accounts, error: null };
  }
  if (name === 'crm_account_detail') {
    if (opts.detailError || opts.missingCompany) return { data: null, error: { message: 'Detail failed.' } };
    if (args.p_id === ACCT) return { data: { contactList: [{ id: 'c1', name: 'Casey Client', roleInCompany: '', contactType: 'realtor', ownerName: 'Ada Admin', relationshipStatus: '', orders: 0, volume: 0 }], orders: [] }, error: null };
    return { data: { contactList: [], orders: [] }, error: null };
  }
  if (name === 'crm_invited_meetings') {
    if (args.p_entity === 'lead' && args.p_id === LEAD) return { data: [{ id: 'meet1', entity: 'lead', entity_id: LEAD, kind: 'meeting', subject: 'Kickoff', starts_at: '2026-12-10T15:00:00Z', ends_at: '2026-12-10T16:00:00Z', host_id: 'u1', created_at: '2026-12-01T15:00:00Z' }], error: null };
    return { data: [], error: null };
  }
  return { data: [], error: null };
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
const mentionsOther = (spans) => spans.some((s) => JSON.stringify(s.args || {}).includes(OTHER));

async function open(box, section, id) {
  hash = `#/crm/${section}/${id}`;
  return render({ api: box.api, params: { section, id }, refresh() {}, go() {} });
}
async function reload(opts, section, id) {
  const box = client(opts);
  await open(box, section, id);
  box.reset();
  const t0 = Date.now();
  const view = await open(box, section, id);
  return { box, view, ms: Date.now() - t0, spans: box.spans.map((s) => ({ ...s })) };
}
const textOf = (view) => toText(view && view.body);

const lead = await reload({}, 'leads', LEAD);
const leadWaves = wavesOf(lead.spans);
const leadHtml = textOf(lead.view);
console.log('LEAD-SAVE before', JSON.stringify({ ms: 544, hop: HOP, requests: 9, waves: 9 }));
console.log('LEAD-SAVE after', JSON.stringify({ ms: lead.ms, hop: HOP, requests: lead.spans.length, peak: lead.box.peak(), waves: leadWaves.length, waveNames: leadWaves.map((w) => w.names) }));
const leadFiles = find(lead.spans, 'from:crm_attachments');
const leadNotes = find(lead.spans, 'from:crm_activities');
const leadMeetings = find(lead.spans, 'rpc:crm_invited_meetings');
const leadEmails = find(lead.spans, 'from:crm_emails');
const leadList = lead.spans.filter((s) => s.name === 'from:crm_leads' && s.args && s.args.one === false)[0];
const leadOneSpan = lead.spans.filter((s) => s.name === 'from:crm_leads' && s.args && s.args.one === true)[0];
check(count(lead.spans, 'from:crm_leads') === 2 && count(lead.spans, 'from:crm_attachments') === 1 && count(lead.spans, 'rpc:crm_invited_meetings') === 1 && count(lead.spans, 'from:crm_emails') === 1 && count(lead.spans, 'rpc:crm_account_list') === 1, 'a lead reload still reads the lead, the list, the files, the meetings, the emails, and the companies once each (' + lead.spans.length + ' requests)');
check(overlap(leadOneSpan, leadFiles) && overlap(leadOneSpan, leadNotes) && overlap(leadOneSpan, leadMeetings) && overlap(leadOneSpan, leadEmails) && overlap(leadOneSpan, leadList), 'the lead, files, notes, meetings, emails, and the lead list leave together (' + leadWaves.length + ' waves)');
check(leadWaves.length <= 3, 'lead reload stays within three waves (' + leadWaves.length + ')');
check(leadHtml.includes('Riley Sample') && leadHtml.includes('Fee &lt;due&gt;') && !leadHtml.includes('Fee <due>') && leadHtml.includes('contract.pdf') && leadHtml.includes('Hello Riley') && leadHtml.includes('Kickoff') && leadHtml.includes('2 of 2') && leadHtml.includes('Alex Other'), 'the lead page still shows the name, the escaped note, the file, the email, the meeting, and the previous lead');
const leadHost = document.getElementById('app');
leadHost.innerHTML = leadHtml;
if (lead.view.mount) lead.view.mount(leadHost);
const convert = leadHost.querySelector('[data-convert]');
if (convert) convert.click();
const convertModal = document.getElementById('modal');
check(!!convert && !!convertModal && convertModal.textContent.includes('Harbor Title') && convertModal.textContent.includes('Other Co'), 'Convert still lists the companies loaded for this open lead');
if (convertModal) convertModal.remove();

const company = await reload({}, 'accounts', ACCT);
const companyWaves = wavesOf(company.spans);
const companyHtml = textOf(company.view);
console.log('COMPANY-SAVE before', JSON.stringify({ ms: 363, hop: HOP, requests: 6, waves: 6 }));
console.log('COMPANY-SAVE after', JSON.stringify({ ms: company.ms, hop: HOP, requests: company.spans.length, peak: company.box.peak(), waves: companyWaves.length, waveNames: companyWaves.map((w) => w.names) }));
const companyList = find(company.spans, 'rpc:crm_account_list');
const companyDetail = find(company.spans, 'rpc:crm_account_detail');
const companyFiles = find(company.spans, 'from:crm_attachments');
const companyNotes = find(company.spans, 'from:crm_activities');
const companyPipe = find(company.spans, 'from:crm_opportunities');
const companyEmails = find(company.spans, 'from:crm_emails');
check(count(company.spans, 'rpc:crm_account_list') === 1 && count(company.spans, 'rpc:crm_account_detail') === 1 && count(company.spans, 'from:crm_attachments') === 1 && count(company.spans, 'from:crm_activities') === 1 && count(company.spans, 'from:crm_opportunities') === 1 && count(company.spans, 'from:crm_emails') === 1 && count(company.spans, 'rpc:crm_invited_meetings') === 0, 'a company reload still reads the list, the detail, the files, the notes, the pipeline, and the emails once each (' + company.spans.length + ' requests)');
check(overlap(companyList, companyDetail) && overlap(companyList, companyFiles) && overlap(companyList, companyNotes) && overlap(companyList, companyPipe) && overlap(companyList, companyEmails), 'the company list, detail, files, notes, pipeline, and emails leave together (' + companyWaves.length + ' waves)');
check(companyWaves.length <= 1, 'company reload stays within one wave (' + companyWaves.length + ')');
check(companyHtml.includes('Harbor Title') && companyHtml.includes('Casey Client') && companyHtml.includes('Site visit') && companyHtml.includes('deed.pdf') && companyHtml.includes('Hello Harbor') && companyHtml.includes('Harbor referral') && companyHtml.includes('No orders yet.'), 'the company page still shows the name, the client, the note, the file, the email, and the pipeline');

const sales = await reload({ user: { id: 'u1', name: 'Sam Sales', role: 'Sales Person', isAdmin: false, email: 'sam@example.test', firstName: 'Sam', lastName: 'Sales' } }, 'leads', LEAD);
const salesHtml = textOf(sales.view);
const salesList = sales.spans.find((s) => s.name === 'from:crm_leads' && s.args && s.args.one === false);
check(!mentionsOther(sales.spans) && count(sales.spans, 'rpc:crm_account_list') === 1 && salesList && !(salesList.args.filters || []).some((f) => f.col === 'owner_id'), 'a salesperson reload still uses the same company list and lead list, and does not ask for another person\'s id');
check(salesHtml.includes('Riley Sample'), 'that salesperson still sees the lead');

const converted = await reload({ converted: true }, 'leads', LEAD);
const convertedHtml = textOf(converted.view);
check(count(converted.spans, 'rpc:crm_account_list') === 0 && convertedHtml.includes('Riley Sample') && !convertedHtml.includes('data-convert>'), 'a converted lead reload does not load every company and has no Convert button');

const processor = await reload({ user: { id: 'proc1', name: 'Pat Processor', role: 'Processor', isAdmin: false, email: 'pat@example.test', firstName: 'Pat', lastName: 'Processor' } }, 'leads', LEAD);
check(count(processor.spans, 'rpc:crm_account_list') === 0 && textOf(processor.view).includes('Riley Sample'), 'a read-only processor reload does not load every company and still shows the lead');

const missingLead = textOf(await open(client({ fileError: true, notesError: true }), 'leads', '99999999-9999-4999-8999-999999999999'));
await quiet();
check(missingLead.includes('Lead not found.') && !missingLead.includes('Could not load the files.') && leaks === 0, 'a missing lead still says Lead not found, and a file read that already started does not leak (' + leaks + ')');

const brokenFiles = textOf(await open(client({ fileError: true, notesError: true }), 'leads', LEAD));
await quiet();
check(brokenFiles.includes('Could not load the files.') && !brokenFiles.includes('Could not load the notes.') && leaks === 0, 'a failed file read still fails the lead page before the notes error, with nothing left unhandled (' + leaks + ')');

const missingCo = textOf(await open(client({ missingCompany: true }), 'accounts', ACCT));
await quiet();
check(missingCo.includes('Company not found.') && !missingCo.includes('Detail failed.') && leaks === 0, 'a missing company still says Company not found, and the detail error does not replace it (' + leaks + ')');

const brokenDetail = textOf(await open(client({ detailError: true, oppError: true }), 'accounts', ACCT));
await quiet();
check(brokenDetail.includes('Detail failed.') && !brokenDetail.includes('Could not load the pipeline.') && leaks === 0, 'a failed company detail still fails the page before the pipeline error (' + leaks + ')');

const emailLead = await reload({ emailError: true }, 'leads', LEAD);
const emailCo = await reload({ emailError: true }, 'accounts', ACCT);
check(textOf(emailLead.view).includes('Riley Sample') && textOf(emailLead.view).includes('No emails yet.') && textOf(emailCo.view).includes('Harbor Title') && textOf(emailCo.view).includes('No emails yet.'), 'a failed email read still opens the lead and the company');

console.log(fail ? fail + ' failed' : 'crm save reload speed passed');
if (fail) process.exit(1);
