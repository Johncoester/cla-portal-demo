/* MFA-1 (John Coester, Dec 14 2026): two-step login with Google Authenticator. Authenticator codes, the sign-in gate on demo data, the admin
 * switch and lost-phone reset, the screens, and that the live site calls the functions supabase/migrations/20261214170000_staff_two_step_login.sql
 * creates. Fake people only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { totp, totpMatches, gateStep, base32Decode, randomSecret, codeOk } from '../js/data/two-step.js';
import { gateHtml, cardHtml, render } from '../js/pages/two-step.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ` (got: ${e.message})`)); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// RFC 6238 test vector (SHA-1): secret "12345678901234567890", 59 s -> 94287082 (last 6 digits 287082)
ok(await totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000) === '287082', 'authenticator codes match the published test value');
ok(await totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1111111109000) === '081804', 'and a second published value');
ok(base32Decode('GEZDGNBVGY3TQOJQ').length === 10 && randomSecret().length === 32, 'keys are 160 bits, written in base32');
const sec = randomSecret();
ok(await totpMatches(sec, await totp(sec, Date.now() - 30000)) && !(await totpMatches(sec, '000000x')), 'a code from 30 seconds ago still works; junk does not');
ok(codeOk('123 456') && !codeOk('12345'), 'six digits, spaces allowed');
ok(gateStep({ level: 'aal1', enrolled: true, required: false }) === 'code' && gateStep({ level: 'aal1', enrolled: false, required: true }) === 'setup'
  && gateStep({ level: 'aal2', enrolled: true, required: true }) === null && gateStep({ level: 'aal1', enrolled: false, required: false }) === null
  && gateStep({ level: '', enrolled: true, required: true }) === null, 'the gate asks for a code, asks for set-up, or lets the person through');

// demo data: each tab is its own sign-in
const store = mem();
const tab = () => createMockAdapter({ storage: store, sessionStorage: mem() });
let api = tab();
await api.signInDev('u-proc');
ok(await api.twoStepGate() === null, 'nothing is asked before anyone sets it up');
const e = await api.twoStepEnroll();
ok(/^[A-Z2-7]{32}$/.test(e.secret) && e.uri.startsWith('otpauth://totp/CLA%20Title%20Portal:'), 'setting up gives the key for Google Authenticator');
await refused(api.twoStepVerify(e.factorId, '12345'), /6-digit code/, 'a short code is refused');
const wrong = (await totp(e.secret)) === '000000' ? '111111' : '000000';
await refused(api.twoStepVerify(e.factorId, wrong), /not right/, 'a wrong code is refused');
await api.twoStepVerify(e.factorId, await totp(e.secret));
ok((await api.twoStepStatus()).enrolled && await api.twoStepGate() === null, 'the right code turns it on, and this sign-in is through');
api = tab(); await api.signInDev('u-proc');
const g = await api.twoStepGate();
ok(g && g.step === 'code', 'the next sign-in asks for the code');
await api.twoStepVerify(g.factorId, await totp(e.secret));
ok(await api.twoStepGate() === null, 'and lets them in after it');

// the admin switch
const admin = tab(); await admin.signInDev('u-admin');
await refused(admin.setStaffTwoStepRequired(true), /lock yourself out/, 'an admin who has not passed the code cannot turn the requirement on');
const ae = await admin.twoStepEnroll(); await admin.twoStepVerify(ae.factorId, await totp(ae.secret));
ok(await admin.setStaffTwoStepRequired(true) === true, 'after their own code, the admin requires it for staff');
const tc = tab(); await tc.signInDev('u-tc');
ok((await tc.twoStepGate() || {}).step === 'setup', 'a coordinator who never set it up must set it up first');
const seller = tab(); await seller.signInDev('u-seller');
ok(await seller.twoStepGate() === null, 'buyers, sellers and agents are not made to');
await refused(tc.twoStepTurnOff(), /requires two-step/, 'staff cannot turn it off while it is required');
const list = await admin.listStaffTwoStep();
ok(list.find((r) => r.profileId === 'u-proc').enrolled && !list.find((r) => r.profileId === 'u-tc').enrolled && !list.some((r) => r.profileId === 'u-seller'), 'the staff list shows who has set it up, without clients');
await refused(api.listStaffTwoStep(), /Only Admins/, 'a processor cannot open the staff list');
await refused(admin.resetTwoStep('u-proc', ' '), /Say why/, 'a reset needs a reason');
ok(await admin.resetTwoStep('u-proc', 'new phone') === 1, 'an admin resets a lost phone');
const again = tab(); await again.signInDev('u-proc');
ok((await again.twoStepGate() || {}).step === 'setup', 'after a reset they set it up again');

// screens
ok(toText(gateHtml({ step: 'code' })).includes('Google Authenticator') && toText(gateHtml({ step: 'code' })).includes('data-two-step-signout'), 'the code screen names the app and lets them sign out');
ok(toText(gateHtml({ step: 'setup' })).includes('data-two-step-begin'), 'the set-up screen starts the set-up');
ok(toText(cardHtml({ enrolled: true, required: true })).includes('data-two-step-required') && !toText(cardHtml({ enrolled: true, required: true })).includes('data-two-step-off'), 'Profile: no Turn off while it is required');
ok(toText(cardHtml({ enrolled: false, required: false })).includes('Turn on two-step login'), 'Profile: Turn on when it is off');
const page = await render({ api: admin, user: { isAdmin: true }, refresh() {} });
const ph = toText(page.body);
ok(ph.includes('data-two-step-switch="on"') && ph.includes('data-two-step-reset'), 'Admin > Two-Step Login shows the switch and Reset');
await refused(render({ api, user: { isAdmin: false } }), /does not exist/, 'the admin page is for admins only');

// the live site calls exactly what the migration creates
const sql = readFileSync('supabase/migrations/20261214170000_staff_two_step_login.sql', 'utf8'); const live = readFileSync('js/data/supabase-two-step.js', 'utf8');
for (const fn of [...live.matchAll(/sb\.rpc\('([a-z_]+)'/g)].map((m) => m[1])) ok(sql.includes(`create or replace function public.${fn}(`), `public.${fn} exists in the migration`);
ok(/if private\.mfa_blocked\(auth\.uid\(\)\) then/.test(sql) && sql.includes("p.role is distinct from 'Outside user'"), 'the database blocks staff who owe the code, never clients');
const app = readFileSync('js/app.js', 'utf8');
ok(app.includes('api.twoStepGate()') && app.indexOf('api.twoStepGate()') < app.indexOf('LOCKED LOGIN LINK'), 'every page checks the gate before anything else is drawn');

// Password reset with two-step on (Grok's rule 27 review, Dec 15): the code screen comes before the new-password screen.
{
  const { twoStepSupabase } = await import('../js/data/supabase-two-step.js');
  const store = {}; globalThis.sessionStorage = globalThis.sessionStorage || { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const user = { id: 'u1', factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] };
  let level = 'aal1';
  const sb = { auth: { getSession: async () => ({ data: { session: { user } } }), mfa: {
    getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: level, nextLevel: 'aal2' }, error: null }),
    challengeAndVerify: async ({ code }) => { if (code !== '123456') return { error: { message: 'Invalid TOTP code entered' } }; level = 'aal2'; return { data: {}, error: null }; },
    listFactors: async () => ({ data: { all: user.factors, totp: user.factors }, error: null }) } },
    rpc: async () => ({ data: { staff: true, required: false, enrolled: true }, error: null }) };
  const ts = twoStepSupabase({ sb, ok: (r) => { if (r.error) throw new Error(r.error.message); return r.data; } });
  const g = await ts.twoStepGate();
  ok(g && g.step === 'code' && g.factorId === 'f1', 'a reset-link sign-in with two-step on is asked for the code first');
  await ts.twoStepVerify(g.factorId, '123 456');
  ok((await ts.twoStepGate()) === null, 'after the code the gate lets them through to choose a new password');
  const resetAt = app.indexOf("const resetting = api.mode === 'supabase'");
  ok(resetAt > 0 && resetAt < app.indexOf('api.twoStepGate()') && /resetting && route\.page === 'login'/.test(app), 'the gate also runs on the login page during a password reset');
  ok(app.indexOf('api.twoStepGate()') < app.indexOf("if (recovery && route.page !== 'login')"), 'the code screen comes before the reset screen');
  const adapter = readFileSync('js/data/supabase-adapter.js', 'utf8');
  ok(/insufficient_aal\|AAL2/.test(adapter) && adapter.includes('Enter your Google Authenticator code first'), 'a refused new password is explained in plain words');
}

console.log(fail ? fail + ' failed' : 'two-step passed');
if (fail) process.exit(1);
