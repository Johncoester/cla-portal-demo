/* NG-11 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098):
 * the processor is alerted as soon as the buyer or seller says they won't attend closing OR picks online settlement. */
import { readFileSync, existsSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '11 Alert Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
const file = (await api.getDeal(deal.id)).fileNumber;

const taskFor = async (who, role) => { await api.signInDev(who); return (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === role); };
const buyer = await taskFor('u-buyer', 'Client-Buyer');
const seller = await taskFor('u-seller', 'Client-Seller');
ok(buyer && seller, 'buyer and seller each have a Personal information task');

const alerts = async (who) => { await api.signInDev(who); return (await api.listNotifications({ limit: 100 })).filter((n) => n.dealId === deal.id && /attend closing|online settlement/.test(n.title)); };
const save = async (who, id, data, complete = false) => { await api.signInDev(who); return api.saveTaskForm(id, data, { complete }); };

// ---- Seller ----
await save('u-seller', seller.id, { attending_closing: 'Yes', settlement_type: 'In person' });
ok((await alerts('u-proc')).length === 0, 'seller: attending + in person sends no alert');

await save('u-seller', seller.id, { attending_closing: 'No', settlement_type: 'In person' });
let a = await alerts('u-proc');
ok(a.length === 1, 'seller: answering No to attending alerts the processor');
ok(a[0] && /\(Seller\)/.test(a[0].title) && /won't attend closing/.test(a[0].title) && !/online/.test(a[0].title), 'seller alert names the Seller and says won\'t attend closing: ' + (a[0] && a[0].title));
ok(a[0] && a[0].title.includes(file), 'seller alert names the file ' + file);
ok(a[0] && a[0].link === `#/deals/${deal.id}/tasks/${seller.id}`, 'seller alert links to the task on the file');
const sellerName = a[0] ? a[0].title.split(' (Seller)')[0] : '';
ok(sellerName && !/^The seller$/.test(sellerName), 'seller alert names the client: ' + sellerName);

await save('u-seller', seller.id, { attending_closing: 'No', settlement_type: 'In person', notes: 'call me' });
ok((await alerts('u-proc')).length === 1, 'seller: re-saving the same No sends no duplicate alert');

await save('u-seller', seller.id, { attending_closing: 'No', settlement_type: 'Online' });
a = await alerts('u-proc');
ok(a.length === 2 && /picked online settlement/.test(a[0].title) && !/won't attend/.test(a[0].title), 'seller: switching to Online settlement sends a new alert saying online settlement');

await save('u-seller', seller.id, { attending_closing: 'No', settlement_type: 'Online' });   // same answers again
ok((await alerts('u-proc')).length === 2, 'seller: completing with the same answers sends no duplicate alert');

await save('u-seller', seller.id, { attending_closing: 'Yes', settlement_type: 'In person' });
ok((await alerts('u-proc')).length === 2, 'seller: changing back to Yes / In person sends no alert');
await save('u-seller', seller.id, { attending_closing: 'No', settlement_type: 'Online' });
a = await alerts('u-proc');
ok(a.length === 3 && /won't attend closing and picked online settlement/.test(a[0].title), 'seller: No and Online together in one save = one alert saying both');

// ---- Buyer ----
const before = (await alerts('u-proc')).length;
await save('u-buyer', buyer.id, { attending_closing: 'Yes' });
ok((await alerts('u-proc')).length === before, 'buyer: attending Yes sends no alert');
await save('u-buyer', buyer.id, { attending_closing: 'No' });
a = await alerts('u-proc');
ok(a.length === before + 1, 'buyer: answering No to attending alerts the processor');
ok(a[0] && /\(Buyer\)/.test(a[0].title) && /won't attend closing/.test(a[0].title) && a[0].title.includes(file), 'buyer alert names the Buyer, the file and won\'t attend closing: ' + (a[0] && a[0].title));
ok(a[0] && a[0].link === `#/deals/${deal.id}/tasks/${buyer.id}`, 'buyer alert links to the buyer task');
await save('u-buyer', buyer.id, { attending_closing: 'No', notes: 'again' });
ok((await alerts('u-proc')).length === before + 1, 'buyer: re-saving the same No sends no duplicate alert');
await save('u-buyer', buyer.id, { attending_closing: 'Yes' });
await save('u-buyer', buyer.id, { attending_closing: 'No' });
ok((await alerts('u-proc')).length === before + 2, 'buyer: Yes then No again sends a new alert');

// ---- Who sees it ----
const proc = await alerts('u-proc');
ok(proc.length === before + 2 && proc.every((n) => n.fileNumber === file), 'processor sees the alerts with the file number');
await api.signInDev('u-buyer');
ok((await alerts('u-buyer')).length === 0, 'the buyer does not get the processor alert');
await api.signInDev('u-seller');
ok((await alerts('u-seller')).length === 0, 'the seller does not get the processor alert');
const d2 = await (async () => { await api.signInDev('u-admin'); return api.getDeal(deal.id); })();
if (d2.preprocessorUserId) ok((await alerts(d2.preprocessorUserId)).length === proc.length, 'the preprocessor on the file sees the same alerts');
else console.log('note: file has no preprocessor');

// ---- SQL mirror ----
const mig = 'supabase/migrations/20261217142500_ng11_closing_attendance_alert.sql';
ok(existsSync(mig) && existsSync('supabase/rollbacks/20261217142500_ng11_closing_attendance_alert.sql'), 'SQL migration and rollback exist');
if (existsSync(mig)) { const s = readFileSync(mig, 'utf8');
  ok(/after update of form_data on public\.tasks/.test(s) && /attending_closing/.test(s) && /settlement_type/.test(s) && /preprocessor_user_id/.test(s), 'SQL trigger watches saved answers and alerts processor and preprocessor'); }

console.log(fail ? fail + ' failed' : 'NG-11 passed');
if (fail) process.exit(1);
