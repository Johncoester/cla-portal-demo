// MF-155 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
// "Once an email is read, remove the notification from Messages." Matt: "both" (the bell and the number on the Messages tab).
// The Messages tab number already dropped on read (FF-070). The bell kept the "New message" notification: reading a conversation now marks
// this person's unread message notifications for that conversation as read, and the bell repaints. Real adapter, fake client. No hosted project.
// Run: node --import ./test/register-supabase-fake.mjs test/test-mf-155-read-clears-bell.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';

const calls = [];
const chain = (table, op, row) => { const c = { table, op, row, filters: [] }; calls.push(c);
  const p = { eq(k, v) { c.filters.push(['eq', k, v]); return p; }, is(k, v) { c.filters.push(['is', k, v]); return p; }, like(k, v) { c.filters.push(['like', k, v]); return p; },
    in(k, v) { c.filters.push(['in', k, v]); return p; }, select() { return p; }, order() { return p; }, limit() { return p; }, single() { return Promise.resolve({ data: null, error: null }); },
    then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); } };
  return p; };
globalThis.__fakeSB = {
  auth: { onAuthStateChange() {}, async getUser() { return { data: { user: { id: 'u-buyer-1' } } }; }, async getSession() { return { data: { session: { user: { id: 'u-buyer-1' } } } }; }, async signOut() { return { error: null }; } },
  from(table) { return { update: (row) => chain(table, 'update', row), select: () => chain(table, 'select'), insert: (row) => chain(table, 'insert', row) }; },
  async rpc() { return { data: [], error: null }; }, functions: {}, channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
};
const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
const T = '11111111-2222-4333-8444-555555555555';
await api.markThreadRead(T);
const tp = calls.find((c) => c.table === 'thread_participants' && c.op === 'update');
assert.ok(tp && tp.row.last_read_at, 'the conversation is still marked read');
const n = calls.find((c) => c.table === 'notifications' && c.op === 'update');
assert.ok(n, 'its notifications are marked read too');
assert.equal(n.row.read_at, tp.row.last_read_at);
assert.deepEqual(n.filters, [['eq', 'profile_id', 'u-buyer-1'], ['eq', 'kind', 'message'], ['is', 'read_at', null], ['like', 'link', '%/' + T]], 'only this person\'s unread message notifications for this conversation');
calls.length = 0; await api.markThreadRead('not-a-uuid%');
assert.ok(!calls.some((c) => c.table === 'notifications'), 'a bad id never reaches the link filter');

// the mock does the same, and the page repaints the bell after the thread-read event
const mock = readFileSync(new URL('../js/data/mock-part-msgs.js', import.meta.url), 'utf8');
assert.match(mock, /n\.profileId === u\.id && n\.kind === 'message' && !n\.readAt && String\(n\.link \|\| ''\)\.endsWith\('\/' \+ threadId\)/);
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const h = app.slice(app.indexOf("window.addEventListener('cla:thread-read'"), app.indexOf('let bellKnown'));
assert.match(h, /api\.notificationCount\(\)\.then\(\(n\) => \{[^}]*paintNotificationBadge\(document, n\)/);
console.log('mf-155 read clears bell passed');
