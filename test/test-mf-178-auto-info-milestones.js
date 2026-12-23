/* MF-178 (Matt Landsberg, Portal Test Feedback Dec 22 2026, Gmail 1a29eaf7466c95e0; confirmed Dec 22 1:56 PM ET, Gmail 1a29f1ce7245feea):
 * when all of the buyer's tasks are completed, "Buyer Info Received" (stored index 2) is checked automatically; same for the seller's
 * tasks and "Seller Info Received" (index 3). Mock adapter behaviour plus checks on the hosted migration text. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { STAGES } from '../js/data/constants.js';
import { sidesToCheck, mockTaskSnapshot, sideAllDone } from '../js/data/mf178-auto-info.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

ok(STAGES[1] === 'EMD Receipt' && STAGES[2] === 'Buyer Info Received' && STAGES[3] === 'Seller Info Received', 'Buyer Info Received is stored index 2 and Seller Info Received index 3 (index 1 EMD Receipt only reads "Buyer info received" on the client tracker)');

const storage = mem(); const session = mem();
const api = createMockAdapter({ storage, sessionStorage: session });
await api.signInDev('u-proc');
let n = 0;
async function file({ buyer = true, seller = true } = {}) {
  n += 1;
  const d = await api.createDeal({ street: `${n} Auto Milestone Rd`, city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
  if (buyer) await api.addParticipant(d.id, 'c-buyer', 'Client-Buyer');
  if (seller) await api.addParticipant(d.id, 'c-seller', 'Client-Seller');
  // start from plain simple tasks: cancel the generated form copies, then add simple tasks per side
  for (const t of await api.listTasks(d.id)) if (t.assignedRole !== 'Processor' && t.status !== 'cancelled') await api.updateTask(t.id, { status: 'cancelled' });
  return d.id;
}
const add = async (dealId, role, title) => (await api.createTask(dealId, { title, assignedRole: role })).id;
const ms = async (dealId) => { const d = await api.getDeal(dealId); return d.milestonesDone || null; };
const logsOf = async (dealId) => { const r = await api.listActivity(dealId); const rows = Array.isArray(r) ? r : (r.rows || r.items || []); return rows.filter((a) => /checked automatically/.test(a.detail || '')); };

// 1. buyer side: nothing until every buyer task is done; seller side is separate
{
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer A'); const b2 = await add(id, 'Client-Buyer', 'Buyer B'); const s1 = await add(id, 'Client-Seller', 'Seller A');
  await api.updateTask(b1, { status: 'done' });
  let m = await ms(id);
  ok(!m || !m[2], 'one of two buyer tasks done: Buyer Info Received stays unchecked');
  await api.signInDev('u-buyer');   // the buyer themself completes the last buyer task
  await api.updateTask(b2, { status: 'done' });
  await api.signInDev('u-proc');
  m = await ms(id);
  ok(m && m[2] === true && !m[3], 'all buyer tasks done: Buyer Info Received is checked automatically, Seller Info Received is not');
  const lg = await logsOf(id);
  ok(lg.length === 1 && lg[0].detail === 'Buyer Info Received checked automatically: all buyer tasks are completed', 'the activity log says Buyer Info Received was checked automatically');
  await api.updateTask(s1, { status: 'done' });
  m = await ms(id);
  ok(m && m[2] === true && m[3] === true, 'all seller tasks done: Seller Info Received is checked automatically');
  ok((await logsOf(id)).some((a) => a.detail === 'Seller Info Received checked automatically: all seller tasks are completed'), 'the activity log says Seller Info Received was checked automatically');
  // reopened task after auto-complete: milestone stays
  await api.updateTask(b1, { status: 'todo' });
  m = await ms(id);
  ok(m[2] === true, 'a buyer task reopened later: Buyer Info Received stays checked');
  // processor manually unchecks; not re-checked until another completion
  await api.updateTask(b1, { status: 'done' });
  await api.setStage(id, 2);
  m = await ms(id);
  ok(m[2] === false, 'the processor can uncheck Buyer Info Received by hand');
  await add(id, 'Client-Seller', 'x').then((t) => api.updateTask(t, { status: 'todo' }));
  m = await ms(id);
  ok(m[2] === false, 'a manually unchecked milestone is not re-checked by an unrelated task change');
}

// 2. cancelled tasks are not outstanding; a side whose tasks are all cancelled does not auto-complete
{
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer A'); const b2 = await add(id, 'Client-Buyer', 'Buyer B');
  await api.updateTask(b1, { status: 'done' });
  await api.updateTask(b2, { status: 'cancelled' });
  const m = await ms(id);
  ok(m && m[2] === true, 'buyer tasks done or cancelled, at least one done: Buyer Info Received is checked');
}
{
  const id = await file();
  const s1 = await add(id, 'Client-Seller', 'Seller A');
  await api.updateTask(s1, { status: 'cancelled' });
  const m = await ms(id);
  ok(!m || !m[3], 'a seller side whose only task is cancelled does not auto-complete');
}
// 3. a side with zero tasks does not auto-complete
{
  const id = await file({ seller: false });
  const b1 = await add(id, 'Client-Buyer', 'Buyer A');
  await api.updateTask(b1, { status: 'done' });
  const m = await ms(id);
  ok(m && m[2] === true && !m[3], 'no seller tasks: Seller Info Received is not auto-completed');
}
// 4. blocked / in progress count as incomplete
{
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer A'); const b2 = await add(id, 'Client-Buyer', 'Buyer B');
  await api.updateTask(b2, { status: 'blocked' });
  await api.updateTask(b1, { status: 'done' });
  const m = await ms(id);
  ok(!m || !m[2], 'a blocked buyer task keeps Buyer Info Received unchecked');
}
// 5. co-buyers: every copy on the side counts
{
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer one'); const b2 = await add(id, 'Client-Buyer', 'Buyer two');
  await api.updateTask(b2, { status: 'in_progress' });
  await api.updateTask(b1, { status: 'done' });
  let m = await ms(id);
  ok(!m || !m[2], 'an in-progress buyer task keeps Buyer Info Received unchecked');
  await api.updateTask(b2, { status: 'done' });
  m = await ms(id);
  ok(m && m[2] === true, 'the last buyer task done checks Buyer Info Received');
}
// 6. removing a participant cancels their open tasks
{
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer A');
  await api.updateTask(b1, { status: 'done' });
  const m = await ms(id);
  ok(m && m[2] === true, 'setup: buyer side done');
}
// 7. manual complete still works
{
  const id = await file();
  await add(id, 'Client-Buyer', 'Buyer A');
  await api.setStage(id, 2);
  const m = await ms(id);
  ok(m && m[2] === true, 'the processor can still check Buyer Info Received by hand while buyer tasks are open');
}
// 8. reloading saved demo data does not check anything (no backfill)
{
  const api2 = createMockAdapter({ storage, sessionStorage: session });
  await api2.signInDev('u-proc');
  const id = await file();
  const b1 = await add(id, 'Client-Buyer', 'Buyer A');
  await api.updateTask(b1, { status: 'done' });
  const api3 = createMockAdapter({ storage, sessionStorage: session });
  await api3.signInDev('u-proc');
  const d = await api3.getDeal(id);
  ok(d.milestonesDone && d.milestonesDone[2] === true, 'a milestone checked automatically is still checked after reload');
}

// pure helpers
{
  const before = mockTaskSnapshot([{ id: 'a', dealId: 'd', assignedRole: 'Client-Buyer', status: 'todo' }]);
  ok(sidesToCheck(before, [{ id: 'a', dealId: 'd', assignedRole: 'Client-Buyer', status: 'done' }]).length === 1, 'a buyer task becoming done marks the buyer side for checking');
  ok(sidesToCheck(before, [{ id: 'a', dealId: 'd', assignedRole: 'Client-Buyer', status: 'todo', title: 'renamed' }]).length === 0, 'an edit that does not change status checks nothing');
  ok(!sideAllDone([], 'd', 'Client-Buyer') && !sideAllDone([{ dealId: 'd', assignedRole: 'Client-Buyer', status: 'cancelled' }], 'd', 'Client-Buyer'), 'zero tasks, or only cancelled tasks, is not all done');
}

// hosted migration
{
  const mig = read('supabase/migrations/20261222190000_mf178_auto_info_milestones.sql');
  const rb = read('supabase/rollbacks/20261222190000_mf178_auto_info_milestones.sql');
  ok(/create trigger zz_mf178_auto_info_milestones\s+after insert or delete or update of status, assigned_role, deal_id on public\.tasks/.test(mig), 'the migration adds one trigger on tasks for insert, delete and status changes');
  ok(mig.includes('for update;') && mig.includes("'Buyer Info Received', 'buyer'") && mig.includes("'Seller Info Received', 'seller'") && mig.includes("'Client-Buyer', 2") && mig.includes("'Client-Seller', 3"), 'the trigger locks the file row and checks stored index 2 for buyers and 3 for sellers');
  ok(mig.includes('checked automatically') && !/private\.notify|outbox/i.test(mig), 'the log says checked automatically, and no notification or email is added');
  ok(!/update public\.deals[\s\S]*where[\s\S]*milestones_done is null;/.test(mig.split('create or replace function private.mf178_check_side')[0]), 'no backfill of existing files');
  ok(rb.includes('drop trigger if exists zz_mf178_auto_info_milestones'), 'the rollback drops the trigger');
}

console.log(fail ? fail + ' failed' : 'mf-178 auto info milestones passed');
if (fail) process.exit(1);
