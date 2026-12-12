// MF-146 (Matt Landsberg, "Portal Feedback Dec 11", Agent User item 8; John approved Dec 12 2026):
// "Send to the same recipient as before" on How should we send your commission (both agents; check, wire or at settlement).
import { readFileSync } from 'node:fs';
import { SAME_RECIPIENT_LABEL, SAME_RECIPIENT_ROLES, cleanLastPayout, lastPayoutSummary, formMatchesPayout } from '../js/data/same-recipient.js';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
ok(SAME_RECIPIENT_LABEL === 'Send to the same recipient as before', 'the checkbox wording');
ok(SAME_RECIPIENT_ROLES.includes('Buyer Agent') && SAME_RECIPIENT_ROLES.includes('Listing Agent'), 'both agents get it');
const fed = cleanLastPayout({ payout_method: 'FedEx overnight', mail_street: '1 Fake St', mail_city: 'Rockville', mail_state: 'MD', mail_zip: '20850', bank_name: 'stale' });
ok(fed && fed.mail_street === '1 Fake St' && !('bank_name' in fed), 'a check keeps only its mailing address');
ok(lastPayoutSummary(fed) === 'FedEx overnight check to 1 Fake St, Rockville, MD 20850', 'check summary');
const wire = cleanLastPayout({ payout_method: 'Wire', bank_name: 'First Bank', account_name: 'A', routing: '011000015', account: '123456789' });
ok(lastPayoutSummary(wire) === 'Wire to First Bank, account ending 6789', 'wire summary shows only the last 4');
ok(cleanLastPayout({ payout_method: 'Wire', bank_name: 'B', routing: '••••0015', account: '••••6789', masked: true }) === null, 'masked numbers (View as) are never offered');
ok(cleanLastPayout({ payout_method: 'FedEx overnight', mail_street: '1 Fake St' }) === null, 'an incomplete address is not offered');
ok(cleanLastPayout({ payout_method: 'Carrier pigeon' }) === null && cleanLastPayout(null) === null, 'unknown methods are not offered');
ok(lastPayoutSummary(cleanLastPayout({ payout_method: 'At settlement' })) === 'At settlement', 'at settlement works too');
const vals = { payout_method: 'FedEx overnight', mail_street: '1 Fake St', mail_unit: '', mail_city: 'Rockville', mail_state: 'MD', mail_zip: '20850' };
ok(formMatchesPayout((k) => vals[k], fed) && !formMatchesPayout((k) => ({ ...vals, mail_zip: '20851' })[k], fed), 'the box starts ticked only when the form holds exactly those answers');
const page = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok(/name="wd_same"/.test(page) && /!k\.startsWith\('wd_'\)/.test(page), 'the checkbox is never saved with the answers');
ok(/prepareSavedWire\(c\), prepareSameRecipient\(c\)/.test(page), 'the saved wire default and the last payout are read together');
const sql = readFileSync(new URL('../supabase/migrations/20261212160000_mf146_same_recipient.sql', import.meta.url), 'utf8');
ok(/security definer/.test(sql) && /private\.effective_uid\(\)/.test(sql) && /owner_profile_id = pid/.test(sql) && /revoke all on function public\.get_my_last_commission_payout\(uuid\) from public, anon/.test(sql), 'own tasks only, signed-in only');
const supa = readFileSync(new URL('../js/data/supabase-agent-invite.js', import.meta.url), 'utf8');
ok(/rpc\('get_my_last_commission_payout', \{ p_exclude: excludeId \|\| null \}\)/.test(supa), 'the hosted adapter calls the new function once');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
