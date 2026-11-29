/* GMAIL-ONLY-A (John, chat 9:32 AM ET Nov 29 2026): the staff banner when their emails are not sending because Gmail is not connected. */
import { readFileSync } from 'node:fs';
import { GMAIL_ALERT_TEXT, CACHE_MS, gmailAlertApplies, loadGmailProblem, gmailAlertBanner, resetGmailAlertCache } from '../js/data/gmail-alert.js?v=202611314620';
import { toText } from '../js/ui.js?v=202611161500';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const s = (h) => toText(h);

ok(GMAIL_ALERT_TEXT === "Your emails aren't sending. Connect your Gmail (Profile Setting > Gmail > Connect).", "the banner uses John's exact wording");
ok(gmailAlertApplies({ id: 'u1' }) && !gmailAlertApplies({ id: 'u1' }, { outside: true }) && !gmailAlertApplies({ id: 'u1' }, { demo: true }) && !gmailAlertApplies(null), 'staff only: never clients, agents, TCs, lenders or demo view');

const b = s(gmailAlertBanner({ notSending: true, failed: 3 }, { page: 'dashboard' }));
ok(b.includes('data-gmail-alert') && b.includes('role="alert"') && b.includes('3 emails from the last 7 days were not sent.') && b.includes('href="#/profile"'), 'the banner names the count and links to Profile Setting');
ok(s(gmailAlertBanner({ notSending: true, failed: 1 }, { page: 'profile' })).includes('1 email from the last 7 days was not sent.') && !s(gmailAlertBanner({ notSending: true, failed: 1 }, { page: 'profile' })).includes('data-gmail-alert-connect'), 'on Profile Setting itself there is no extra link');
ok(s(gmailAlertBanner({ notSending: false, failed: 0 })) === '' && s(gmailAlertBanner(null)) === '', 'connected (or no answer): no banner');

resetGmailAlertCache();
let calls = 0;
const api = { async gmailSendProblem() { calls++; return { notSending: true, failed: 2 }; } };
const u = { id: 'u1' };
const [a1, a2] = await Promise.all([loadGmailProblem(api, u, { now: 1000 }), loadGmailProblem(api, u, { now: 1000 })]);
ok(a1.notSending && a2.failed === 2 && calls === 1, 'two pages at once share one database call');
await loadGmailProblem(api, u, { now: 1000 + CACHE_MS - 1 });
ok(calls === 1, 'the answer is reused for 2 minutes (no extra call on every page)');
await loadGmailProblem(api, u, { now: 1000 + CACHE_MS + 1 });
ok(calls === 2, 'and asked again after 2 minutes');
await loadGmailProblem(api, u, { now: 1000 + CACHE_MS + 2, force: true });
ok(calls === 3, 'Profile Setting always asks fresh, so the banner goes away right after connecting');
ok((await loadGmailProblem({ async gmailSendProblem() { throw new Error('x'); } }, { id: 'u2' })) === null && (await loadGmailProblem({}, u)) === null, 'an error or an adapter without the call means no banner, never a broken page');

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
ok(app.includes("gmail-alert.js?v=202611314620") && (app.match(/gmailAlertBanner\(gmailProblem, route\)/g) || []).length === 2, 'the shell shows the banner in both layouts');
ok(/PORTAL_MODE === 'supabase' && gmailAlertApplies\(u, \{ outside: isOutside\(u\.role\)/.test(app), 'only staff on the live portal ask the database');
const sql = readFileSync(new URL('../supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql', import.meta.url), 'utf8');
const core = readFileSync(new URL('../supabase/functions/_shared/outbox-core.mjs', import.meta.url), 'utf8');
ok(core.includes("Gmail is not connected to the portal (Profile Setting > Gmail > Connect).") && sql.includes("'Not sent: %Gmail is not connected to the portal%'")
  && core.includes('Gmail needs to be connected again') && sql.includes("'Not sent: %Gmail needs to be connected again%'"), 'the database matches the exact reasons outbox-send writes');
process.exit(fail ? 1 : 0);
