import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_PROJECT_REF, targetMode } from './gate.js';
import { PEOPLE } from './people.js';

/* MF-111 (Matt, Dec 2 2026): a buyer, seller or agent can message CLA Title on a file that has no Processor yet.
 *
 * The suite's seeded file (MD-26-99001) has a Processor and other specs depend on it, so this file never touches it.
 * The checks use their own fake file instead: notes = E2E-INBOX-FILE, street 101 E2E Inbox File, no Processor.
 * It is created once (the first run that finds it missing) with the same four client and agent people as the seeded file,
 * and it stays. Its notes do not start with E2E-RUN-, so cleanup-runs.mjs never deletes the order itself (a new order
 * carries tasks, folders and fees that the cleanup does not remove).
 *
 * What a run leaves behind on it is removed again, pass or fail (cleanInboxFile): its E2E-RUN conversations, their messages
 * and participants, the bell rows for the file, and the Processor, so the next run starts with no Processor.
 *
 * TEST only. Needs the service-role key that the e2e-roles-test job already holds. Never prints a key, a password or an address. */

export const INBOX_NOTES = 'E2E-INBOX-FILE';
export const INBOX_STREET = '101 E2E Inbox File';
export const INBOX_FILE_NUMBER = 'MD-26-99011';
const URL_BASE = `https://${TEST_PROJECT_REF}.supabase.co`;
const here = path.dirname(fileURLToPath(import.meta.url));

// Same people as the seeded file, matched by the sign-in address each secret holds.
const PEOPLE_ON_FILE = [
  ['Client-Buyer', 'E2E_CLIENT_BUYER_EMAIL'],
  ['Client-Seller', 'E2E_CLIENT_SELLER_EMAIL'],
  ['Buyer Agent', 'E2E_BUYER_AGENT_EMAIL'],
  ['Listing Agent', 'E2E_LISTING_AGENT_EMAIL'],
];

function config() {
  if (targetMode() !== 'test') throw new Error('The file inbox checks run on TEST only.');
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (url !== URL_BASE) throw new Error(`Refusing. SUPABASE_URL must be the TEST project (${TEST_PROJECT_REF}).`);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) throw new Error('Missing secret SUPABASE_SERVICE_ROLE_KEY.');
  // A legacy service_role key is a JWT and also goes in Authorization. A new secret key (sb_secret_...) goes in apikey only.
  return { headers: { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json', ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) } };
}

async function rest(method, route, body) {
  const { headers } = config();
  const res = await fetch(`${URL_BASE}/rest/v1/${route}`, {
    method,
    headers: method === 'GET' ? headers : { ...headers, Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route.split('?')[0]} failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : [];
}

/* Creating an order runs triggers that the service-role key may not execute (phone_or_raise), so the order and its people are
 * written the way Place Order writes them: signed in as the E2E Processor, with the portal's public key. Everything else
 * (the Processor assignment and the cleanup) uses the service-role key, like cleanup-runs.mjs. */
async function processorSession() {
  const text = fs.readFileSync(path.join(here, '..', '..', '..', 'config.js'), 'utf8');
  if (!text.includes(URL_BASE)) throw new Error('config.js does not point at CLA Portal Live Test. Refusing to sign in.');
  const m = text.match(/anonKey:\s*'([^']+)'/);
  if (!m) throw new Error('config.js has no portal key.');
  const email = process.env[PEOPLE.processor.emailEnv] || '';
  const password = process.env[PEOPLE.processor.passwordEnv] || '';
  if (!email || !password) throw new Error(`Missing secret ${PEOPLE.processor.emailEnv} or ${PEOPLE.processor.passwordEnv}.`);
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: m[1], 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`The E2E Processor sign-in for the file inbox setup failed (HTTP ${res.status}).`);
  const json = await res.json();
  return { key: m[1], token: json.access_token, id: json.user && json.user.id };
}

async function asProcessor(session, method, route, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${route}`, {
    method,
    headers: { apikey: session.key, Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json', Accept: 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route.split('?')[0]} as the Processor failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : [];
}

const eq = (v) => encodeURIComponent(String(v));
const inList = (list) => `in.(${list.join(',')})`;

export async function processorProfileId() {
  const email = String(process.env.E2E_PROCESSOR_EMAIL || '').trim().toLowerCase();
  if (!email) throw new Error('Missing secret E2E_PROCESSOR_EMAIL.');
  const rows = await rest('GET', `profiles?select=id,role&email=eq.${eq(email)}`);
  if (rows.length !== 1) throw new Error('The E2E Processor profile was not found on TEST.');
  return rows[0].id;
}

/* Finds the suite's no-Processor file, or creates it. Returns { id, fileNumber }. */
export async function ensureInboxFile() {
  const found = await rest('GET', `deals?select=id,file_number,street,processor_id&notes=eq.${INBOX_NOTES}`);
  if (found.length > 1) throw new Error('More than one E2E-INBOX-FILE order is on TEST.');
  if (found.length === 1) {
    if (found[0].street !== INBOX_STREET) throw new Error('The E2E-INBOX-FILE order does not have the expected street. Refusing to use it.');
    return { id: found[0].id, fileNumber: found[0].file_number };
  }
  if ((await rest('GET', `deals?select=id&file_number=eq.${INBOX_FILE_NUMBER}`)).length) throw new Error(`File number ${INBOX_FILE_NUMBER} is already used by another order.`);
  const seed = await rest('GET', 'deals?select=id&notes=eq.E2E-ROLE-FILE');
  if (seed.length !== 1) throw new Error('The seeded E2E file (E2E-ROLE-FILE) was not found, so its people cannot be copied.');
  const parts = await rest('GET', `deal_participants?select=contact_id,role,contacts(email)&deal_id=eq.${seed[0].id}&role=${inList(PEOPLE_ON_FILE.map(([r]) => `"${r}"`))}`);
  const people = PEOPLE_ON_FILE.map(([role, envName]) => {
    const email = String(process.env[envName] || '').trim().toLowerCase();
    if (!email) throw new Error(`Missing secret ${envName}.`);
    const row = parts.find((p) => p.role === role && String((p.contacts && p.contacts.email) || '').trim().toLowerCase() === email);
    if (!row) throw new Error(`The seeded file has no ${role} with that sign-in address.`);
    return { role, contact_id: row.contact_id };
  });
  const session = await processorSession();
  const maker = session.id || await processorProfileId();
  // No processor_id: this file has no Processor.
  const [deal] = await asProcessor(session, 'POST', 'deals', {
    street: INBOX_STREET, city: 'Annapolis', state: 'MD', zip: '21401', county: 'Anne Arundel',
    transaction_type: 'Purchase', status: 'Open', stage: 0, purchase_price: 100000,
    notes: INBOX_NOTES, created_by: maker, file_number: INBOX_FILE_NUMBER, is_demo: false,
  });
  await asProcessor(session, 'POST', 'deal_participants', people.map((p) => ({ deal_id: deal.id, contact_id: p.contact_id, role: p.role })));
  return { id: deal.id, fileNumber: deal.file_number };
}

// Signed in as the E2E Processor, the way the Processor list on the file changes it: the service-role key cannot run the order triggers.
export async function setProcessor(dealId, profileId) {
  const rows = await asProcessor(await processorSession(), 'PATCH', `deals?id=eq.${dealId}&select=id`, { processor_id: profileId || null });
  if (rows.length !== 1) throw new Error('The Processor change did not reach the file.');
}

export async function fileProcessor(dealId) {
  const rows = await rest('GET', `deals?select=processor_id&id=eq.${dealId}`);
  return rows.length ? rows[0].processor_id : undefined;
}

export async function inboxThreads(dealId) {
  return rest('GET', `threads?select=id,subject,file_inbox,created_by&deal_id=eq.${dealId}&subject=like.${eq('E2E-RUN-*')}`);
}

export async function threadPeople(threadId) {
  return (await rest('GET', `thread_participants?select=profile_id&thread_id=eq.${threadId}`)).map((r) => r.profile_id);
}

/* Leaves the file the way the first run found it: no Processor, none of this suite's conversations or bell rows. */
export async function cleanInboxFile(dealId) {
  const problems = [];
  const step = async (label, fn) => { try { await fn(); } catch (e) { problems.push(`${label}: ${e.message}`); } };
  await step('processor', () => setProcessor(dealId, null));
  const threads = (await inboxThreads(dealId).catch(() => [])).map((t) => t.id);
  if (threads.length) {
    const list = inList(threads);
    await step('messages', () => rest('DELETE', `messages?thread_id=${list}&select=thread_id`));
    await step('thread_participants', () => rest('DELETE', `thread_participants?thread_id=${list}&select=thread_id`));
    await step('threads', () => rest('DELETE', `threads?id=${list}&select=id`));
  }
  await step('notifications', () => rest('DELETE', `notifications?deal_id=eq.${dealId}&select=id`));
  if (problems.length) console.error(`File inbox cleanup left something behind:\n  ${problems.join('\n  ')}`);
  return problems;
}
