/* ESIGN-2 (John Coester, verbal on a call, Dec 10 2026 ~1:05 PM ET): each signer is emailed when staff press Send for signature.
 * The SQL behaviour (recipient, subject, link, sender, one per signer, cancel, rollback) is in test/test-esign-sql.sh.
 * This file checks the sender rule in the edge function code, the screen wording, and the migration's safety lines. No hosted project, no secrets. */
import { readFileSync } from 'node:fs';
import { senderIdFor, handleOutboxSend } from '../supabase/functions/_shared/outbox-core.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const deal = { processor_id: 'proc' };

// who sends it
ok(senderIdFor({ template_key: 'esign_request', sender_profile_id: 'portal-box' }, deal) === 'portal-box', 'a please-sign email is sent from the portal mailbox profile, not the processor');
ok(senderIdFor({ template_key: 'esign_request', sender_profile_id: null }, deal) === 'proc', 'no portal mailbox on the row: the file processor, as every other email');
ok(senderIdFor({ template_key: 'esign_code', sender_profile_id: 'portal-box' }, deal) === 'proc', 'the signing-code email is unchanged: the file processor');
ok(senderIdFor({ template_key: 'added_to_order', sender_profile_id: 'adder' }, deal) === 'adder', 'the added-to-order rule is unchanged');

// the send run uses the portal mailbox's Gmail and the row's display name, and records it
const sentMime = [];
const mk = (rowFrom, rowFromName) => ({
  clientId: 'id', clientSecret: 'secret', now: () => 1000, checkToken: async () => true,
  fetch: async (u, init) => {
    if (String(u).includes('oauth2') || String(u).includes('token')) return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    sentMime.push(Buffer.from(JSON.parse(init.body).raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return new Response(JSON.stringify({ id: 'gm1', threadId: 't1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  },
  rpcCalls: [],
  async rpc(fn, args) {
    this.rpcCalls.push([fn, args]);
    if (fn === 'outbox_claim_batch') return { mode: 'live', rows: [{ id: 'o1', to: 'signer@example.test', toName: 'Sam', cc: [], bcc: [], subject: 'You have a document to sign for MD-26-1', body: 'Hello Sam', from: rowFrom, fromName: rowFromName, attachmentIds: [] }] };
    if (fn === 'gmail_svc_token') return { refresh_token: 'rt', email: 'testportal@clatitle.com', status: 'connected' };
    return null;
  },
  async fileFor() { return { dealId: 'd', fileNumber: 'MD-26-1', processorId: 'portal-box', processorName: 'TEST PROCESSOR01', processorStatus: 'active' }; },
  async loadDocs() { return []; },
});
const run = async (deps) => handleOutboxSend(new Request('https://x.test/', { method: 'POST', headers: { 'x-outbox-send-token': 'x'.repeat(40) }, body: '{}' }), deps);
const d1 = mk('testportal@clatitle.com', 'CLA Title Portal');
const out1 = await (await run(d1)).json();
ok(out1.sent === 1 && /^From: .*CLA Title Portal.*<testportal@clatitle\.com>/m.test(sentMime[0]) && !/TEST PROCESSOR01/.test(sentMime[0]), 'the email goes out as "CLA Title Portal <testportal@clatitle.com>", not under the name of the profile that holds the connection');
const rec = d1.rpcCalls.find(([f]) => f === 'gmail_svc_record');
ok(rec && rec[1].p.from_email === 'testportal@clatitle.com' && rec[1].p.from_name === 'CLA Title Portal', 'the file Email tab records the same sender');
const d2 = mk('pat@clatitle.com', 'Pat Processor');
await run(d2);
ok(/^From: .*TEST PROCESSOR01.*<testportal@clatitle\.com>/m.test(sentMime[1]), 'a row for a different address keeps the sending profile\'s own name (unchanged)');

// the screen says what really happens
const ui = read('js/pages/esign-ui.js');
ok(/Each signer gets a Sign task in the portal and an email with a link straight to it\./.test(ui) && !/and an email in the portal/.test(ui), 'the Send for signature window says each signer gets an email with a link');
ok(/never includes the document or a code/.test(ui), 'and that the email never includes the document or a code');

// the migration and its rollback
const mig = read('supabase/migrations/20261210160000_esign_request_email.sql');
const rb = read('supabase/rollbacks/20261210160000_esign_request_email.sql');
ok(/^begin;\nset local lock_timeout = '3s';/m.test(mig) && /\ncommit;\s*$/.test(mig) && /^begin;\nset local lock_timeout = '3s';/m.test(rb) && /\ncommit;\s*$/.test(rb), 'migration and rollback are atomic with a lock timeout');
ok(/create unique index if not exists outbox_esign_request_once on public\.outbox \(task_id, to_profile_id\) where template_key = 'esign_request'/.test(mig) && /on conflict \(task_id, to_profile_id\) where template_key = 'esign_request' do nothing/.test(mig), 'one email per Sign task (one per signer per request)');
ok(/exception when others then\s+-- the email is extra/.test(mig), 'queueing the email never stops a request');
ok(/'https:\/\/testportal\.clatitle\.com\/#\/deals\/' \|\| q\.deal_id \|\| '\/tasks\/' \|\| new\.task_id/.test(mig), 'the link is the same deep link as the in-portal notice');
ok(!/q\.message|p_message|doc_sha256|code_hash|wire_instructions|signature_evidence/.test(mig.split('create or replace function private.trg_esign_request_email')[1].split('revoke all on function private.trg_esign_request_email')[0].replace(/--.*$/gm, '')), 'the email body never reads the staff message, the fingerprint, any code or wire flags');
ok((mig.match(/revoke all on function private\./g) || []).length === 6, 'every new function is closed to signed-in and signed-out users');
ok(/create or replace function private\.outbox_sender_of/.test(rb) && /drop trigger if exists signature_signers_request_email/.test(rb) && /drop index if exists public\.outbox_esign_request_once/.test(rb), 'the rollback removes the triggers and index and restores the sender rule');
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
