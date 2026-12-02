import { TEST_PROJECT_REF, targetMode } from './gate.js';

/* FF-037 / FF-057 (Francis Santos, Dec 2 2026): read-only look at, and cleanup of, the wire-fraud acknowledgements on the suite's own
 * fake file (E2E-INBOX-FILE, MD-26-99011; see helpers/file-inbox.js). Nothing here touches MD-26-99001 or any real file.
 * TEST only. Uses the service-role key the e2e-roles-test job already holds. Never prints a key, a password or an address. */
const URL_BASE = `https://${TEST_PROJECT_REF}.supabase.co`;

function headers() {
  if (targetMode() !== 'test') throw new Error('The wire-fraud checks run on TEST only.');
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (url !== URL_BASE) throw new Error(`Refusing. SUPABASE_URL must be the TEST project (${TEST_PROJECT_REF}).`);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!key) throw new Error('Missing secret SUPABASE_SERVICE_ROLE_KEY.');
  return { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json', ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
}

// The wire-fraud acknowledgements saved on one file.
export async function wireFraudAcks(dealId) {
  const res = await fetch(`${URL_BASE}/rest/v1/agreement_acks?select=id,profile_id&deal_id=eq.${dealId}&agreement_code=eq.wire_fraud`, { headers: headers() });
  const text = await res.text();
  if (!res.ok) throw new Error(`GET agreement_acks failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : [];
}

// Removes the wire-fraud acknowledgements on the suite's own fake file so every run starts, and ends, with none.
export async function clearWireFraudAcks(dealId) {
  const res = await fetch(`${URL_BASE}/rest/v1/agreement_acks?deal_id=eq.${dealId}&agreement_code=eq.wire_fraud`, { method: 'DELETE', headers: headers() });
  if (!res.ok) throw new Error(`DELETE agreement_acks failed (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
}
