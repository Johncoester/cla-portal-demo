/* MF-112 (Matt, Dec 2 2026, Gmail 1a2374f610c657fd): "Will you be in <state> at the time of closing?" is removed from every screen.
   Not touched: the seller intake "In-state resident?" Yes/No (MF-042). */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { toText } from '../js/ui.js';
import { render } from '../js/pages/dealclosing.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// 1. The Closing tab, for staff, a buyer and an agent, on a Florida and a Maryland file, with an unanswered buyer on it.
const calls = [];
const row = { participantId: 'p-b', dealId: 'deal-x', partyRole: 'Client-Buyer', name: 'Ada Buyer', propertyState: 'FL', inStateAtClosing: null, mine: true, canAnswer: true, whereText: 'Not answered yet', flag: null };
const mk = (state) => ({
  listSettlements: async () => [], getClosingOfficeDefault: async () => ({ offices: [] }), listClosingProposals: async () => [],
  listClosingLocations: async () => { calls.push('listClosingLocations'); return [{ ...row, propertyState: state }]; },
  answerClosingLocation: async () => { calls.push('answer'); },
});
const users = [{ id: 'u-p', role: 'Processor', firstName: 'Pat', lastName: 'Proc' }, { id: 'u-b', role: 'Client-Buyer', accountRole: 'Client-Buyer', firstName: 'Ada', lastName: 'Buyer' }, { id: 'u-a', role: 'Buyer Agent', firstName: 'Bo', lastName: 'Agent' }];
for (const state of ['FL', 'MD']) for (const user of users) {
  const page = await render({ api: mk(state), user, deal: { id: 'deal-x', fileNumber: 'T-1', state, closingDate: '2026-12-15' }, refresh() {} });
  const t = toText(page.body);
  ok(!/time of closing/i.test(t) && !/will you be in/i.test(t) && !/where will (you|your clients|\w+) be at closing/i.test(t) && !t.includes('data-loc-') && !t.includes('loc-q') && !t.includes('where-at-closing'), `${user.role} on a ${state} file sees no in-state question on the Closing tab`);
}
ok(!calls.length, 'the Closing tab no longer reads the closing-location rows (one fewer call when the page opens)');

// 2. The source of every page and data file never draws the question again.
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'vendor' ? [] : walk(p)) : /\.js$/.test(f) ? [p] : []; });
const root = new URL('../js', import.meta.url).pathname;
const hits = walk(root).filter((f) => /at the time of closing|data-loc-prompt|data-loc-fields|locPromptHtml|To do: where will you be/i.test(readFileSync(f, 'utf8').replace(/\/\/ MF-112[^\n]*|\/\* WHERE EACH[\s\S]*?\*\//g, '')));
ok(!hits.length, 'no screen file mentions the question' + (hits.length ? ': ' + hits.join(', ') : ''));
const deal = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
ok(!deal.includes('closingLocationPrompt') && !deal.includes('closingLocationFlags') && !deal.includes('data-location-flag'), 'File Overview no longer asks for the prompt or the in-state flag banner');

// 3. Nobody gets a reminder asking it.
const { closingLocationPart } = await import('../js/data/mock-part-closing-location.js');
const part = closingLocationPart({ load: () => ({ deals: [{ id: 'd', status: 'Open', state: 'FL' }], participants: [], contacts: [], outbox: [], notifications: [] }), save() {}, needUser: () => ({ id: 'u' }), now: () => 'now', fail: (m) => { throw new Error(m); }, nid: () => 'id', isStaffView: () => true, dealOr404: (u, id) => ({ id }), contactOf() {}, fileRoles: () => [], fullName: () => '', notify() {}, prof() {}, localDate: () => '2026-12-02' });
ok(await part.remindClosingLocations() === 0, 'the reminder run creates nothing');

// 4. MF-042: the seller intake "In-state resident?" Yes/No is still there.
const flat = readFileSync(new URL('../js/data/templates.js', import.meta.url), 'utf8');
ok(flat.includes("sellerYn('in_state', 'In-state resident?')"), 'MF-042 seller intake "In-state resident?" is untouched');
console.log(fail ? `mf-112: ${fail} failed` : 'mf-112: passed');
if (fail) process.exit(1);
