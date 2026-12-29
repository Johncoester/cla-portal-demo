/* MF-189 Mail Boss filters, sorting, search and email age (Matt Landsberg, Dec 27 2026, Gmail 1a2b92feffe1acbc; confirmed Dec 28 2026,
 * Gmail 1a2bd7392f282a76). Fake data only. Run: node test/test-mf-189-mail-boss-filters.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
globalThis.location = { hash: '#/orders?view=mail', search: '', pathname: '/', href: 'http://localhost/' };
const { mailBossAge } = await import('../js/data/mail-boss.js');
const mailBoss = await import('../js/pages/mail-boss.js');
const { gmailSupabase } = await import('../js/data/supabase-gmail.js');

const now = Date.UTC(2026, 11, 29, 12);
const ago = (h) => new Date(now - h * 3600000).toISOString();
ok(mailBossAge(ago(3), now) === '3h', 'under a day shows hours');
ok(mailBossAge(ago(23.9), now) === '23h', '23 hours is still hours');
ok(mailBossAge(ago(52), now) === '2d 4h', 'over a day shows days and hours');
ok(mailBossAge(ago(24), now) === '1d 0h', 'exactly one day');
ok(mailBossAge(ago(0.5), now) === '30m', 'under an hour shows minutes');
ok(mailBossAge(ago(-1), now) === '0m' && mailBossAge('', now) === '' && mailBossAge('nope', now) === '', 'odd dates are handled');

const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'e' + i, dealId: 'd1', sentAt: new Date(Date.now() - 3.5 * 3600000).toISOString(), fromName: 'Sender ' + i, fromEmail: 's@example.test', subject: 'Subject ' + i, fileNumber: 'MD-26-90001', unread: true }));
const open = async (api, role = 'Processor') => {
  const v = await mailBoss.render({ api, user: { id: 'u', role } });
  const { document, window } = parseHTML('<!doctype html><html><body><div id="root">' + String(v.body) + '</div></body></html>');
  const root = document.getElementById('root'); v.mount(root); await wait();
  const set = async (k, val, ev = 'change', ms = 20) => {
    const el = root.querySelector('[data-mb="' + k + '"]');
    Object.defineProperty(el, 'value', { value: val, writable: true, configurable: true });
    el.dispatchEvent(new window.Event(ev)); await wait(ms);
  };
  return { root, set, q: (s) => root.querySelector(s), count: () => root.querySelectorAll('[data-mail-boss-row]').length };
};

const calls = []; let answer = mk(50);
const t = await open({ mode: 'supabase', async mailBossList() { throw new Error('unused'); }, async mailBossSearch(a) { calls.push(a); return { rows: answer, processors: a.withProcessors ? [{ id: 'p1', name: '<b>Pat</b> Proc' }] : null }; } });
ok(calls.length === 1 && calls[0].limit === 50 && calls[0].offset === 0 && calls[0].sort === 'newest' && calls[0].withProcessors, 'opening makes one call for the list and the processor choices');
ok(t.count() === 50 && t.q('[data-mail-boss-age]').textContent === '3h', 'rows show the email age');
ok(t.q('[data-mb="processor"]').textContent.includes('<b>Pat</b> Proc') && !t.q('[data-mb="processor"] b'), 'processor choices are listed and escaped');
ok(['Open', 'On Hold', 'Closed', 'Cancelled'].every((s) => t.q('[data-mb="status"]').textContent.includes(s)), 'file status choices');
ok(['Newest first', 'Oldest first', 'File number'].every((s) => t.q('[data-mb="sort"]').textContent.includes(s)), 'sort choices');
ok(t.q('[data-mail-boss-clear]').hidden, 'Clear is hidden at first');
answer = mk(52).slice(49);
t.q('[data-mail-boss-more]').click(); await wait();
ok(calls[1].offset === 50 && !calls[1].withProcessors && t.count() === 52, 'next page continues and skips a repeated row');

answer = mk(2);
await t.set('unread', '1');
ok(calls.at(-1).unread === true && calls.at(-1).offset === 0 && t.count() === 2, 'unread filter reloads from the start');
await t.set('status', 'Closed');
ok(calls.at(-1).status === 'Closed' && calls.at(-1).unread, 'status filter combines');
await t.set('processor', 'p1');
ok(calls.at(-1).processor === 'p1', 'processor filter');
await t.set('sort', 'file');
ok(calls.at(-1).sort === 'file' && t.q('[data-mail-boss-more]').textContent === 'Show more emails', 'sorting');
const before = calls.length;
answer = [];
await t.set('search', 'MD', 'input', 10);
await t.set('search', ' MD-26 ', 'input', 450);
ok(calls.length === before + 1 && calls.at(-1).search === 'MD-26', 'typing makes one search after a pause');
ok(t.q('[data-mail-boss-status]').textContent === 'No emails match these filters.', 'no matches says so');
answer = mk(3);
t.q('[data-mail-boss-clear]').click(); await wait();
const c = calls.at(-1);
ok(!c.search && !c.unread && !c.status && !c.processor && c.sort === 'newest' && t.count() === 3 && t.q('[data-mail-boss-clear]').hidden, 'Clear resets everything');

// a slow earlier answer does not overwrite a newer one
const pending = [];
const s = await open({ mode: 'supabase', mailBossSearch: () => new Promise((r) => pending.push(r)) });
await s.set('sort', 'oldest');
pending[1]({ rows: mk(1) }); await wait();
pending[0]({ rows: mk(5) }); await wait();
ok(s.count() === 1, 'a stale answer is ignored');

const fb = await open({ mode: 'supabase', async mailBossSearch() { return { rows: [], unsupported: true }; }, async mailBossList() { return mk(4); } });
ok(fb.count() === 4 && fb.q('[data-mail-boss-filters]').hidden, 'without the database function the plain list still works');
const rf = await open({ mode: 'supabase', async mailBossSearch() { const e = new Error('Mail Boss is for CLA operations.'); e.mailBossRefused = true; throw e; } });
ok(rf.q('[data-mail-boss-status]').textContent.startsWith('Mail Boss is for'), 'a server refusal shows the plain message');

for (const role of ['Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin']) {
  const v = await mailBoss.render({ api: { mode: 'supabase', async mailBossSearch() {} }, user: { id: 'u', role } });
  ok(String(v.body).includes('data-mail-boss-filters'), role + ' gets the filters');
}
for (const role of ['Sales Person', 'Sales Team', 'Outside user', 'Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Employee']) {
  let refused = false;
  try { await mailBoss.render({ api: { mode: 'supabase', async mailBossSearch() {} }, user: { id: 'u', role } }); } catch { refused = true; }
  ok(refused, role + ' is still refused');
}

// adapter
let sent; let reply = { data: { rows: [{ id: 'x' }], processors: [{ id: 'p1', name: 'Pat' }] } };
const ad = gmailSupabase({ sb: { rpc: async (n, a) => { sent = [n, a]; return reply; } }, ok: (r) => r.data, camel: (x) => x });
const r1 = await ad.mailBossSearch({ search: 'abc', unread: true, status: 'Open', processor: 'none', sort: 'file', offset: 50 });
ok(sent[0] === 'mail_boss_search' && sent[1].p_search === 'abc' && sent[1].p_unread && sent[1].p_status === 'Open' && sent[1].p_unassigned && sent[1].p_processor === null && sent[1].p_sort === 'file' && sent[1].p_offset === 50 && r1.rows.length === 1, 'the adapter passes the filters to mail_boss_search');
reply = { error: { code: 'PGRST202', message: 'Could not find the function public.mail_boss_search in the schema cache' } };
ok((await ad.mailBossSearch()).unsupported, 'a missing function falls back');
reply = { error: { code: '42501', message: 'no' } };
let err; try { await ad.mailBossSearch(); } catch (e) { err = e; }
ok(err && err.mailBossRefused, 'a refusal is passed on');

const sql = read('supabase/migrations/20261229120000_mf189_mail_boss_search.sql');
ok(sql.includes('not private.mail_boss_allowed()') && !/body_html/.test(sql) && !/policy|function private\.mail_boss_allowed|function public\.mail_boss_list/i.test(sql.replace(/^--.*$/gm, '')), 'the new function reuses the MF-176 access check and changes nothing else');
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
