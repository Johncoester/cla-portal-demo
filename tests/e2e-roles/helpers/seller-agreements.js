import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_PROJECT_REF, targetMode } from './gate.js';
import { PEOPLE } from './people.js';
import { INBOX_NOTES, INBOX_STREET } from './file-inbox.js';

/* MF-102 / MF-103 / MF-107 (Matt, Dec 2 2026): TEST-only set-up and clean-up for the seller Agreements and seller task checks.
 *
 * Everything here works on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011; see helpers/file-inbox.js) and on the E2E buyer's
 * and E2E seller's own rows. Every call first checks that the deal id it was given is that fake file (notes and street), and refuses otherwise,
 * so it can never touch MD-26-99001 or a real file. It does not touch the wire-fraud or file-inbox specs' own rows (threads, Processor, bell rows).
 * TEST only. Uses the service-role key the e2e-roles-test job already holds. Never prints a key, a password or an address. */
const URL_BASE = `https://${TEST_PROJECT_REF}.supabase.co`;
const here = path.dirname(fileURLToPath(import.meta.url));
const eq = (v) => encodeURIComponent(String(v));

function headers(write) {
  if (targetMode() !== 'test') throw new Error('The seller agreement checks run on TEST only.');
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (url !== URL_BASE) throw new Error(`Refusing. SUPABASE_URL must be the TEST project (${TEST_PROJECT_REF}).`);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) throw new Error('Missing secret SUPABASE_SERVICE_ROLE_KEY.');
  return { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json', ...(write ? { Prefer: 'return=representation' } : {}), ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
}

async function rest(method, route, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${route}`, { method, headers: headers(method !== 'GET'), body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route.split('?')[0]} failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : [];
}

// Refuses any deal that is not the suite's fake inbox file.
async function assertFakeFile(dealId) {
  const rows = await rest('GET', `deals?select=id,notes,street&id=eq.${eq(dealId)}`);
  if (rows.length !== 1 || rows[0].notes !== INBOX_NOTES || rows[0].street !== INBOX_STREET) throw new Error('Refusing. That is not the E2E-INBOX-FILE fake file.');
}

const profileCache = new Map();
export async function profileIdOf(key) {
  if (profileCache.has(key)) return profileCache.get(key);
  const person = PEOPLE[key];
  const email = String((person && process.env[person.emailEnv]) || '').trim().toLowerCase();
  if (!email) throw new Error(`Missing secret ${person && person.emailEnv}.`);
  const rows = await rest('GET', `profiles?select=id&email=eq.${eq(email)}`);
  if (rows.length !== 1) throw new Error(`The E2E ${key} profile was not found on TEST.`);
  profileCache.set(key, rows[0].id);
  return rows[0].id;
}

// The agreements the portal asks people to acknowledge (wire_fraud, privacy, e_consent today).
export async function agreementList() {
  return rest('GET', 'agreements?select=code,version,title&order=code');
}

// The acknowledgements one E2E person has on the fake file.
export async function acksOf(dealId, key) {
  await assertFakeFile(dealId);
  return rest('GET', `agreement_acks?select=id,agreement_code&deal_id=eq.${eq(dealId)}&profile_id=eq.${eq(await profileIdOf(key))}`);
}

/* Puts one E2E person (buyer or seller) back to "nothing acknowledged yet" on the fake file. Only that person's rows are removed. */
export async function clearAcks(dealId, keys = ['buyer', 'seller']) {
  await assertFakeFile(dealId);
  for (const key of keys) await rest('DELETE', `agreement_acks?deal_id=eq.${eq(dealId)}&profile_id=eq.${eq(await profileIdOf(key))}&select=id`);
}

/* Records the given agreements as already acknowledged for one E2E person, the same row the Acknowledge button writes. */
export async function setAcks(dealId, key, codes) {
  await assertFakeFile(dealId);
  const profile = await profileIdOf(key);
  const roleLabel = PEOPLE[key].label.replace(/^Client-/, '');
  const all = await agreementList();
  const rows = codes.map((code) => {
    const a = all.find((x) => x.code === code);
    if (!a) throw new Error(`Unknown agreement ${code}.`);
    return { deal_id: dealId, agreement_code: a.code, version: a.version, profile_id: profile, role_label: roleLabel };
  });
  if (rows.length) await rest('POST', 'agreement_acks', rows);
}

// One of the E2E seller's own tasks on the fake file, by template code (for example forwarding_address).
export async function sellerTask(dealId, templateCode) {
  await assertFakeFile(dealId);
  const rows = await rest('GET', `tasks?select=id,status,form_data,saved_by,saved_at,owner_profile_id,title&deal_id=eq.${eq(dealId)}&assigned_role=eq.Client-Seller&template_code=eq.${eq(templateCode)}&owner_profile_id=eq.${eq(await profileIdOf('seller'))}&status=neq.cancelled`);
  if (rows.length !== 1) throw new Error(`Expected one E2E seller task ${templateCode} on the fake file, found ${rows.length}.`);
  return rows[0];
}

/* A task's status can only be changed by a person who manages the file (a database guard: "You can only complete tasks assigned to you"),
 * and the service-role key has no person behind it. So a status change is written signed in as the E2E Processor, the way
 * helpers/seed-tasks.js reopens the seeded file's tasks. Everything else (answers, who saved it) is written with the service-role key. */
async function patchStatusAsProcessor(taskId, status) {
  const text = fs.readFileSync(path.join(here, '..', '..', '..', 'config.js'), 'utf8');
  if (!text.includes(URL_BASE)) throw new Error('config.js does not point at CLA Portal Live Test. Refusing to sign in.');
  const m = text.match(/anonKey:\s*'([^']+)'/);
  if (!m) throw new Error('config.js has no portal key.');
  const email = process.env[PEOPLE.processor.emailEnv] || '';
  const password = process.env[PEOPLE.processor.passwordEnv] || '';
  if (!email || !password) throw new Error(`Missing secret ${PEOPLE.processor.emailEnv} or ${PEOPLE.processor.passwordEnv}.`);
  const login = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: m[1], 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!login.ok) throw new Error(`The E2E Processor sign-in for the task reset failed (HTTP ${login.status}).`);
  const { access_token: token } = await login.json();
  const res = await fetch(`${URL_BASE}/rest/v1/tasks?id=eq.${eq(taskId)}&select=id`, {
    method: 'PATCH', headers: { apikey: m[1], Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ status }),
  });
  const body = await res.text();
  if (!res.ok || !body || JSON.parse(body).length !== 1) throw new Error(`The status change did not reach the task (HTTP ${res.status}): ${body.slice(0, 200)}`);
}

// Puts that task back the way a new order has it: To do, no answers, nobody saved it.
export async function resetSellerTask(dealId, templateCode) {
  const t = await sellerTask(dealId, templateCode);
  // Status first (signed in as the E2E Processor), as PR 657 did for leaveOneOpenTask / restoreOneOpenTask: once the MF-152 seller check
  // completes this task, it is Done, and the database refuses the service-role clearing of completed_at on a client's Done task
  // ("You can only complete tasks assigned to you"). Reopening it as the Processor first lets the reset through.
  if (t.status !== 'todo') await patchStatusAsProcessor(t.id, 'todo');
  // The guard refuses ANY service-role change of completed_at / completed_by on a client's task, even when the task is already To do
  // (a task reopened earlier can still carry completed_at). So, like PR 657's restore, clear only the answers and who saved them.
  await rest('PATCH', `tasks?id=eq.${eq(t.id)}&select=id`, { form_data: {}, saved_at: null, saved_by: null });
  return t.id;
}

/* Makes the task look the way it does when the seller's own agent filled it in for them. The agent's save path leaves the owner as the seller and the
 * status as it was, and records the agent as the person who saved it. The agent is the E2E Listing Agent, who is on the fake file. */
export async function markFilledByAgent(dealId, templateCode, answers) {
  const t = await sellerTask(dealId, templateCode);
  const agent = await profileIdOf('listingAgent');
  await rest('PATCH', `tasks?id=eq.${eq(t.id)}&select=id`, { form_data: answers, saved_at: new Date().toISOString(), saved_by: agent });
  return t.id;
}

/* Leaves the fake file the way the first run found it for these checks. Returns the problems it could not fix (it never throws). */
export async function cleanSellerAgreements(dealId, templateCodes = ['forwarding_address']) {
  const problems = [];
  const step = async (label, fn) => { try { await fn(); } catch (e) { problems.push(`${label}: ${e.message}`); } };
  await step('acknowledgements', () => clearAcks(dealId));
  for (const code of templateCodes) await step(`task ${code}`, () => resetSellerTask(dealId, code));
  if (problems.length) console.error(`Seller agreement cleanup left something behind:\n  ${problems.join('\n  ')}`);
  return problems;
}

/* MF-152 (Matt, Dec 14 2026): leave exactly ONE open task for an E2E buyer or seller on the fake file, so completing it is their last task.
 * Every other open task of that person is set to cancelled (the database refuses 'done' on an incomplete form) (signed in as the E2E Processor, as above), and every agreement is acknowledged.
 * Returns what to put back. Only that person's own rows on the fake file are touched. */
export async function leaveOneOpenTask(dealId, key, templateCode) {
  await assertFakeFile(dealId);
  const profile = await profileIdOf(key);
  const role = PEOPLE[key].label;
  const rows = await rest('GET', `tasks?select=id,status,template_code&deal_id=eq.${eq(dealId)}&assigned_role=eq.${eq(role)}&owner_profile_id=eq.${eq(profile)}`);
  const target = rows.find((r) => r.template_code === templateCode);
  if (!target) throw new Error(`The E2E ${key} has no ${templateCode} task on the fake file.`);
  const before = rows.map((r) => ({ id: r.id, status: r.status, template_code: r.template_code }));
  if (target.status !== 'todo') await patchStatusAsProcessor(target.id, 'todo');   // status first: a service-role change of completed_at on a client's task is refused
  await rest('PATCH', `tasks?id=eq.${eq(target.id)}&select=id`, { form_data: {}, saved_at: null, saved_by: null });
  for (const r of rows) {
    if (r.id === target.id || ['done', 'cancelled'].includes(r.status)) continue;
    await patchStatusAsProcessor(r.id, 'cancelled');   // not 'done': the database refuses done on a form with required answers missing; cancelled tasks are not counted as to do
  }
  await clearAcks(dealId, [key]);
  await setAcks(dealId, key, (await agreementList()).map((a) => a.code));
  return { dealId, key, before, targetId: target.id };
}

// Puts that person's tasks and acknowledgements back the way leaveOneOpenTask found them. Returns the problems it could not fix (never throws).
export async function restoreOneOpenTask(state) {
  const problems = [];
  if (!state) return problems;
  const step = async (label, fn) => { try { await fn(); } catch (e) { problems.push(`${label}: ${e.message}`); } };
  await step('acknowledgements', () => clearAcks(state.dealId, [state.key]));
  for (const r of state.before) {
    await step(`task ${r.template_code}`, async () => {
      const now = (await rest('GET', `tasks?select=id,status&id=eq.${eq(r.id)}`))[0];
      // status first (signed in as the Processor): the database refuses a service-role change of completed_at on a client's task
      if (now && now.status !== r.status) await patchStatusAsProcessor(r.id, r.status);
      if (r.id === state.targetId) await rest('PATCH', `tasks?id=eq.${eq(r.id)}&select=id`, { form_data: {}, saved_at: null, saved_by: null });
    });
  }
  if (problems.length) console.error(`MF-152 cleanup left something behind:\n  ${problems.join('\n  ')}`);
  return problems;
}
