/* GMAIL-ONLY-E (John, chat 9:32 AM ET Nov 29 2026; Connect checklist #2): "You've been added to order X" goes from the adding staff
 * member's Gmail. The SQL behaviour is in test/test-added-to-order-email-sql.sh. No hosted project, no secrets. */
import { readFileSync } from 'node:fs';
import { senderIdFor, pickSender } from '../supabase/functions/_shared/outbox-core.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const deal = { processor_id: 'proc' };
ok(senderIdFor({ template_key: 'added_to_order', sender_profile_id: 'adder' }, deal) === 'adder', 'an added-to-order email is sent from the person who added them');
ok(senderIdFor({ template_key: 'added_to_order', sender_profile_id: null }, deal) === 'proc', 'no adder recorded: the file processor');
ok(senderIdFor({ template_key: 'task_flow_email', sender_profile_id: 'someone' }, deal) === 'proc', 'every other email still goes from the file processor');
ok(senderIdFor({ template_key: null }, deal) === 'proc' && senderIdFor({}, {}) === null, 'plain rows: processor, or none');
ok(pickSender({ dealId: 'd', fileNumber: 'F', processorId: null }).ok === false, 'no sender: Not sent with a reason (unchanged)');
const idx = read('supabase/functions/outbox-send/index.ts');
ok(/select\('deal_id, template_key, sender_profile_id'\)/.test(idx) && /const senderId = senderIdFor\(o, d\)/.test(idx) && /\.eq\('id', senderId\)/.test(idx), 'outbox-send reads the sender with the shared rule');
const mig = read('supabase/migrations/20261131460000_mf094_added_to_order_email.sql');
const rb = read('supabase/rollbacks/20261131460000_mf094_added_to_order_email.sql');
ok(/^begin;\nset local lock_timeout = '3s';/m.test(mig) && /\ncommit;\s*$/.test(mig) && /^begin;\nset local lock_timeout = '3s';/m.test(rb), 'migration and rollback are atomic with a lock timeout');
ok(/exception when others then\s+-- the email is extra/.test(mig), 'adding a person never fails because of the email');
ok(/create unique index outbox_added_to_order_once on public\.outbox \(deal_id, to_profile_id\) where template_key = 'added_to_order'/.test(mig), 'one email per person per file');
ok(/c\.profile_id is null then return null/.test(mig) && /agent_invites i where i\.status = 'pending' and lower\(i\.email\)/.test(mig), 'no email for someone new who is getting the portal invite');
ok(!/'added_to_order'\s+and\s+not\s*\(/.test(mig) && !/and not \(o2?\.template_key/.test(mig), 'null template keys still count as ordinary file emails');
ok(/drop trigger if exists participants_added_email/.test(rb) && (rb.match(/create or replace function/g) || []).length === 5, 'rollback restores A, B and C and drops the new objects');
ok(/pg_trigger_depth\(\) > 1 or v_uid is null or coalesce\(current_setting\('cla\.bulk_add', true\), ''\) = 'on' then return null/.test(mig), 'system, cascade and bulk adds send nothing');
ok(/d\.status in \('Closed', 'Cancelled'\) then return null/.test(mig), 'closed and cancelled files send nothing');
ok(/st\.retry_safe_only and not \(v_to ~ st\.test_address_regex and v_to ~ '\^clatestportal/.test(mig) && /send_blocked\)\s*values/.test(mig), 'TEST holds a non-test address at queue time');
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
