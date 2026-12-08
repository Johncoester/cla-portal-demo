import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetMode, TEST_PROJECT_REF } from './gate.js';
import { PEOPLE, FILE_STREET, SEED_MARKER } from './people.js';
import { isE2EBrokerageToken } from './e2e-commission-cleanup.js';

/* John, Nov 13 8:49 AM ET: every walkthrough run starts from clean test data. global-setup.js calls reopenSeedClientTasks
 * before the first test, so the E2E buyer's and E2E seller's form tasks on the seeded file are To do again.
 *
 * FF-069d (Janine, Nov 12): a finished task is read-only for the client. The buyer tests below complete the seeded
 * buyer's Lender information, Upload identification and Personal information tasks on MD-26-99001, so the next run
 * (and a later test in the same run) found them Done, saw "This task is complete. The answers are below." and no form,
 * and timed out after 1.5 minutes. Before each of those tests, the processor puts the seeded buyer's own copy back to
 * To do, the same change a processor makes with the Status list on the Tasks tab (only status: the portal role may not write
 * completed_at or completed_by). The answers stay.
 * TEST only. Mock runs start from fresh sample data. Passwords and tokens are never logged. */

const TEST_URL = `https://${TEST_PROJECT_REF}.supabase.co`;
const here = path.dirname(fileURLToPath(import.meta.url));

function publishableKey() {
  const text = fs.readFileSync(path.join(here, '..', '..', '..', 'config.js'), 'utf8');
  if (!text.includes(TEST_URL)) throw new Error('config.js does not point at CLA Portal Live Test. Refusing to reopen tasks.');
  const m = text.match(/anonKey:\s*'([^']+)'/);
  if (!m) throw new Error('config.js has no portal key.');
  return m[1];
}

async function call(method, route, { key, token, body } = {}) {
  const res = await fetch(`${TEST_URL}${route}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${token || key}`, 'Content-Type': 'application/json', Accept: 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Reopening the seeded buyer task failed (${method} ${route.split('?')[0]}, HTTP ${res.status}): ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}

async function signInRest(key, person) {
  const email = process.env[person.emailEnv] || '';
  const password = process.env[person.passwordEnv] || '';
  if (!email || !password) throw new Error(`Missing secret ${person.emailEnv} or ${person.passwordEnv}.`);
  const json = await call('POST', '/auth/v1/token?grant_type=password', { key, body: { email, password } });
  return { token: json.access_token, id: json.user && json.user.id };
}

/* templateCode: lender_info, id_upload or personal_info. dealId: the TEST seed file just opened. Returns how many reopened. */
export async function reopenSeedBuyerTask(dealId, templateCode) {
  if (targetMode() !== 'test') return 0;
  if (!/^[0-9a-f-]{36}$/i.test(String(dealId)) || !/^[a-z_]+$/.test(templateCode)) throw new Error('Bad file or task code.');
  const key = publishableKey();
  const buyer = await signInRest(key, PEOPLE.buyer);
  const processor = await signInRest(key, PEOPLE.processor);
  if (!buyer.id) throw new Error('The seeded buyer sign-in returned no user.');
  const filter = `deal_id=eq.${dealId}&template_code=eq.${templateCode}&assigned_role=eq.Client-Buyer&owner_profile_id=eq.${buyer.id}&status=eq.done`;
  const rows = await call('PATCH', `/rest/v1/tasks?${filter}&select=id`, { key, token: processor.token, body: { status: 'todo' } });
  return Array.isArray(rows) ? rows.length : 0;
}

/* Before the run: every Done form task the E2E buyer or E2E seller owns on the seeded file (notes = E2E-ROLE-FILE) goes back
 * to To do. Signature tasks are left alone (a signature is completed by signing). Other people on the file are not touched.
 * Returns { buyer: n, seller: n }. */
export async function reopenSeedClientTasks() {
  if (targetMode() !== 'test') return { buyer: 0, seller: 0 };
  const key = publishableKey();
  const processor = await signInRest(key, PEOPLE.processor);
  const deals = await call('GET', '/rest/v1/deals?notes=eq.E2E-ROLE-FILE&select=id', { key, token: processor.token });
  if (!Array.isArray(deals) || deals.length !== 1) throw new Error(`Expected one seeded test file (E2E-ROLE-FILE), found ${Array.isArray(deals) ? deals.length : 0}.`);
  const out = {};
  for (const [name, role] of [['buyer', 'Client-Buyer'], ['seller', 'Client-Seller']]) {
    const person = await signInRest(key, PEOPLE[name]);
    if (!person.id) throw new Error(`The seeded ${name} sign-in returned no user.`);
    const filter = `deal_id=eq.${deals[0].id}&assigned_role=eq.${role}&owner_profile_id=eq.${person.id}&kind=eq.form&status=eq.done`;
    const rows = await call('PATCH', `/rest/v1/tasks?${filter}&select=id`, { key, token: processor.token, body: { status: 'todo' } });
    out[name] = Array.isArray(rows) ? rows.length : 0;
  }
  return out;
}

/* Before the run: if a prior e2e left an E2E token in Brokerage on a Commission information task on the seeded
 * file (notes = E2E-ROLE-FILE, street = 100 E2E Test File, MD-26-99001), clear that field only. Other answers stay.
 * TEST only. A Processor REST GET of tasks.form_data returns 403 (42501), so this uses the same service-role key
 * the e2e job already holds for other fixtures (seller-agreements, file-inbox). Never prints a key. Returns { cleared }. */
function serviceHeaders(write) {
  if (targetMode() !== 'test') throw new Error('Clearing leftover brokerage runs on TEST only.');
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (url !== TEST_URL) throw new Error(`Refusing. SUPABASE_URL must be the TEST project (${TEST_PROJECT_REF}).`);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) throw new Error('Missing secret SUPABASE_SERVICE_ROLE_KEY.');
  return { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json', ...(write ? { Prefer: 'return=representation' } : {}), ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
}

async function serviceRest(method, route, body) {
  const res = await fetch(`${TEST_URL}/rest/v1/${route}`, { method, headers: serviceHeaders(method !== 'GET'), body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Clearing leftover brokerage failed (${method} ${route.split('?')[0]}, HTTP ${res.status}): ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : [];
}

export async function clearSeedE2EBrokerage() {
  if (targetMode() !== 'test') return { cleared: 0 };
  const deals = await serviceRest('GET', `deals?notes=eq.${SEED_MARKER}&street=eq.${encodeURIComponent(FILE_STREET)}&select=id,notes,street`);
  if (!Array.isArray(deals) || deals.length !== 1) throw new Error(`Expected one seeded test file (${SEED_MARKER}), found ${Array.isArray(deals) ? deals.length : 0}.`);
  const deal = deals[0];
  if (deal.notes !== SEED_MARKER || deal.street !== FILE_STREET) throw new Error('Refusing. That is not the seeded E2E-ROLE-FILE fake file.');
  const dealId = deal.id;
  if (!/^[0-9a-f-]{36}$/i.test(String(dealId))) throw new Error('Bad seed file id. Refusing to clear brokerage.');
  const tasks = await serviceRest('GET', `tasks?deal_id=eq.${dealId}&template_code=eq.commissions&select=id,form_data`);
  let cleared = 0;
  for (const t of Array.isArray(tasks) ? tasks : []) {
    const fd = t && t.form_data && typeof t.form_data === 'object' ? t.form_data : {};
    if (!isE2EBrokerageToken(fd.brokerage)) continue;
    if (!/^[0-9a-f-]{36}$/i.test(String(t.id))) throw new Error('Bad task id. Refusing to clear brokerage.');
    const next = { ...fd, brokerage: '' };
    await serviceRest('PATCH', `tasks?id=eq.${t.id}&deal_id=eq.${dealId}&template_code=eq.commissions&select=id`, { form_data: next });
    cleared += 1;
  }
  return { cleared };
}


/* MF-125 and MF-129 need the E2E Buyer Agent and Listing Agent to have an agent profile (the My Agent Profile form).
 * seed-accounts made the logins without one, so their Profile page was the plain "Profile Setting" with no agent form.
 * An agent who signs up from an invite gets the row from the app; this does the same for the two E2E agents, by calling
 * the same public update_my_agent_profile function the Profile page calls, as that agent, with the phone already on their
 * profile. Only when the row is missing. Fake data, TEST only, no service-role key. Returns how many it created. */
export async function ensureSeedAgentProfiles() {
  if (targetMode() !== 'test') return 0;
  const key = publishableKey();
  let made = 0;
  for (const name of ['buyerAgent', 'listingAgent']) {
    const agent = await signInRest(key, PEOPLE[name]);
    if (!agent.id) throw new Error(`The seeded ${name} sign-in returned no user.`);
    const have = await call('GET', `/rest/v1/agent_profiles?profile_id=eq.${agent.id}&select=profile_id`, { key, token: agent.token });
    if (Array.isArray(have) && have.length) continue;
    const prof = await call('GET', `/rest/v1/profiles?id=eq.${agent.id}&select=phone`, { key, token: agent.token });
    const phone = prof && prof[0] && /^\D*(\d\D*){10}$/.test(String(prof[0].phone || '')) ? prof[0].phone : '301-555-0148';
    await call('POST', '/rest/v1/rpc/update_my_agent_profile', { key, token: agent.token, body: { p: { cellPhone: phone } } });
    made += 1;
  }
  return made;
}
