/* MF-122 (Matt Landsberg, Dec 6 2026; answer Dec 7: "for an agent task, the agent can write notes and CLA can also see them"). Fake data only.
 * The agent who owns an agent task writes a private note on it. They and CLA staff read it. Buyers, sellers and the other side's agent never do. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { prepareAgentNote, cleanAgentNote, AGENT_NOTE_HINT, AGENT_NOTE_FIELD } from '../js/data/agent-task-note.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [...((form && form.querySelectorAll) ? form.querySelectorAll('input,select,textarea') : [])]
      .filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button')
      .map((el) => [el.name, el.value == null ? '' : String(el.value)]);
  }
  *entries() { yield* this.pairs; }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
  get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; }
};
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const rejects = async (p) => { try { await p(); return false; } catch (e) { return true; } };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
const asUser = async (id) => { await api.signInDev(id); return api.getSession(); };
const bTask = 't-1-commissions-bagent';
const NOTE = 'Please send my commission to the moon';

let user = await asUser('u-bagent');
const mine = await api.getTask(bTask);
ok(mine.assignedRole === 'Buyer Agent' && mine.ownerId === user.id, 'the buyer agent owns their own commission task');
ok((await api.getAgentTaskNote(bTask)).note === '', 'no note yet reads as an empty note');
await api.saveAgentTaskNote(bTask, `  ${NOTE}  `);
ok((await api.getAgentTaskNote(bTask)).note === NOTE, 'the agent reads their own note back (trimmed)');
ok(await rejects(() => api.saveAgentTaskNote(bTask, 'x'.repeat(4001))), 'a note over 4,000 characters is refused');
ok((await api.getAgentTaskNote(bTask)).note === NOTE, 'the refused note changed nothing');

user = await asUser('u-lagent'); ok((await api.getAgentTaskNote(bTask)) === null && await rejects(() => api.saveAgentTaskNote(bTask, 'mine now')), "the other side's agent can neither read nor write it");
user = await asUser('u-buyer'); ok((await api.getAgentTaskNote(bTask)) === null && await rejects(() => api.saveAgentTaskNote(bTask, 'x')), 'the buyer can neither read nor write it');
user = await asUser('u-seller'); ok((await api.getAgentTaskNote(bTask)) === null, 'the seller cannot read it');
user = await asUser('u-proc'); ok((await api.getAgentTaskNote(bTask)).note === NOTE, 'the processor reads it'); ok(await rejects(() => api.saveAgentTaskNote(bTask, 'x')), 'the processor cannot write the agent\'s note');
user = await asUser('u-admin'); ok((await api.getAgentTaskNote(bTask)).note === NOTE, 'an admin reads it');
const clientTask = (await api.listTasks('deal-1')).find((t) => t.assignedRole === 'Client-Buyer');
user = await asUser('u-buyer'); ok(!!clientTask && await rejects(() => api.saveAgentTaskNote(clientTask.id, 'x')), 'a note cannot go on a client task');

// the task form
user = await asUser('u-bagent');
let t = await api.getTask(bTask); await prepareAgentNote({ api, user, t });
let htmlText = toText(intakeFormHtml(t, { page: true, state: 'MD' }));
ok(t.agentNote && t.agentNote.canWrite && htmlText.includes(`name="${AGENT_NOTE_FIELD}"`) && htmlText.includes(AGENT_NOTE_HINT) && htmlText.includes(NOTE), 'the agent sees an editable My notes box holding their note');
const saved = []; const orig = api.saveTaskForm; api.saveTaskForm = (id, data, o) => { saved.push(data); return orig.call(api, id, data, o); };
document.body.innerHTML = htmlText;
mountIntakeForm(document.body, { api, t, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
const box = form.querySelector(`[name="${AGENT_NOTE_FIELD}"]`);
box.value = 'Wire to the moon bank on Fridays';
form.querySelector('button[data-mode="save"]').dispatchEvent(new Event('click', { bubbles: true }));
form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 50));
ok((await api.getAgentTaskNote(bTask)).note === 'Wire to the moon bank on Fridays', 'Save progress saves the note');
ok(saved.length > 0 && saved.every((d) => !(AGENT_NOTE_FIELD in d)), 'the note is never part of the task answers');
api.saveTaskForm = orig;

user = await asUser('u-proc');
t = await api.getTask(bTask); await prepareAgentNote({ api, user, t });
htmlText = toText(intakeFormHtml(t, { page: true, state: 'MD' }));
ok(t.agentNote && !t.agentNote.canWrite && htmlText.includes('data-agent-note="read"') && htmlText.includes('Wire to the moon bank on Fridays') && !htmlText.includes(`name="${AGENT_NOTE_FIELD}"`), 'the processor sees the note read-only, with no box to type in');
user = await asUser('u-lagent');
t = await api.getTask('t-1-commissions-lagent').catch(() => null);
if (t) { await prepareAgentNote({ api, user, t }); ok(!t.agentNote || !toText(intakeFormHtml(t, { page: true, state: 'MD' })).includes('Wire to the moon'), "the listing agent never sees the buyer agent's note on their own task"); }
user = await asUser('u-buyer');
t = (await api.getTask(clientTask.id)); await prepareAgentNote({ api, user, t });
ok(!t.agentNote && !toText(intakeFormHtml(t, { page: true, state: 'MD' })).includes('data-agent-note'), 'a client task has no notes box');

// clearing, helpers, wiring, SQL boundaries
user = await asUser('u-bagent'); await api.saveAgentTaskNote(bTask, '   ');
ok((await api.getAgentTaskNote(bTask)).note === '', 'an empty note removes it');
ok(cleanAgentNote('  hi ') === 'hi' && cleanAgentNote(null) === '', 'cleanAgentNote trims');
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
ok(src('../js/pages/dealtasks.js').includes('prepareAgentNote({ api, user, t: full })'), 'the Tasks tab expander loads the note too');
const sql = src('../supabase/migrations/20261208060000_mf122_agent_task_notes.sql');
ok(/enable row level security/.test(sql) && !/create policy/i.test(sql) && /revoke all on table public\.agent_task_note from public, anon, authenticated/.test(sql), 'the table has RLS on, no policy and no direct grant');
ok(/t\.owner_profile_id is distinct from pid/.test(sql) && /if not \(private\.can_access_deal\(t\.deal_id\) and \(t\.owner_profile_id is not distinct from pid or private\.is_staffish\(\)\)\) then return null; end if;/.test(sql), 'only the owner writes; a read needs can_access_deal for the file and the owner or staff');
ok(!/emails?|outbox|notify/i.test(src('../js/data/agent-task-note.js')), 'notes are never emailed or notified');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
