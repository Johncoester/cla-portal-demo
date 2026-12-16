/* [SUPABASE] TWO-STEP LOGIN (MFA-1, John Coester, Dec 14 2026). Supabase Auth's authenticator-app login (TOTP) plus the public.mfa_* functions
 * of supabase/migrations/20261214170000_staff_two_step_login.sql. Same names and shapes as mock-part-two-step.js. */
import { ISSUER, APP_NAME, gateStep, cleanCode } from './two-step.js?v=202612151830';

const KEY = 'cla-portal-mfa-required';   // { uid, required, at }: "is it required for me" is asked at most every 10 minutes
const FRESH_MS = 10 * 60 * 1000;
const readCache = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
const writeCache = (v) => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* private mode: ask again next time */ } };
const errOf = (r) => { if (r && r.error) throw new Error(r.error.message || 'Two-step login did not work. Try again.'); return r ? r.data : null; };

export function twoStepSupabase({ sb, ok }) {
  const mfa = () => (sb.auth && sb.auth.mfa) || null;
  async function sessionUser() { try { const g = await sb.auth.getSession(); return (g && g.data && g.data.session && g.data.session.user) || null; } catch (e) { return null; } }
  async function verifiedFactor() {
    const u = await sessionUser(); const local = ((u && u.factors) || []).find((f) => f.status === 'verified' && f.factor_type === 'totp');
    if (local) return local.id;
    const all = errOf(await mfa().listFactors()); const f = ((all && all.totp) || []).find((x) => x.status === 'verified'); return f ? f.id : null;
  }
  async function status(force = false) {
    const u = await sessionUser(); if (!u) return { signedIn: false };
    const c = readCache();
    if (!force && c && c.uid === u.id && Date.now() - c.at < FRESH_MS) return c.status;
    let st;
    try { st = ok(await sb.rpc('mfa_status')) || {}; } catch (e) { if (force) throw e; st = {}; }   // not on this database yet: ask again in 10 minutes
    writeCache({ uid: u.id, at: Date.now(), status: st }); return st;
  }
  return {
    // what the sign-in gate must show: null, { step: 'code', factorId } or { step: 'setup' }
    async twoStepGate() {
      const m = mfa(); if (!m) return null;
      const aal = errOf(await m.getAuthenticatorAssuranceLevel()); if (!aal || !aal.currentLevel || aal.currentLevel === 'aal2') return null;
      if (aal.nextLevel === 'aal2') return { step: 'code', factorId: await verifiedFactor() };
      const st = await status();
      const step = gateStep({ level: aal.currentLevel, enrolled: !!st.enrolled, required: !!st.required });
      return step ? { step } : null;
    },
    async twoStepStatus() {
      const m = mfa(); const aal = m ? errOf(await m.getAuthenticatorAssuranceLevel()) : null; const st = await status(true);
      return { enrolled: !!st.enrolled, required: !!st.required, staff: !!st.staff, level: (aal && aal.currentLevel) || '' };
    },
    // start setting up: returns the QR code to scan and the key to type in by hand
    async twoStepEnroll() {
      const m = mfa(); if (!m) throw new Error('Two-step login is not available here.');
      const all = errOf(await m.listFactors());
      for (const f of ((all && all.all) || []).filter((x) => x.status !== 'verified')) errOf(await m.unenroll({ factorId: f.id }));   // an unfinished set-up
      const d = errOf(await m.enroll({ factorType: 'totp', issuer: ISSUER, friendlyName: `${APP_NAME} ${new Date().toISOString().slice(0, 10)}` }));
      return { factorId: d.id, qr: d.totp.qr_code, secret: d.totp.secret, uri: d.totp.uri };
    },
    async twoStepVerify(factorId, code) {
      const m = mfa(); const c = cleanCode(code); if (c.length !== 6) throw new Error('Enter the 6-digit code from Google Authenticator.');
      const id = factorId || await verifiedFactor(); if (!id) throw new Error('Set up two-step login first.');
      const r = await m.challengeAndVerify({ factorId: id, code: c });
      if (r && r.error) throw new Error(/invalid|expired/i.test(r.error.message || '') ? 'That code is not right. Codes change every 30 seconds: enter the one showing now.' : r.error.message);
      try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      return true;
    },
    // turn it off for yourself (not allowed for staff while an admin requires it)
    async twoStepTurnOff() {
      const st = await status(true); if (st.required) throw new Error('An administrator requires two-step login for CLA staff, so it cannot be turned off.');
      const id = await verifiedFactor(); if (!id) return true;
      errOf(await mfa().unenroll({ factorId: id })); try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      try { await sb.auth.refreshSession(); } catch (e) { /* the next request refreshes it */ }
      return true;
    },
    async listStaffTwoStep() { return (ok(await sb.rpc('mfa_staff_list')) || []).map((r) => ({ profileId: r.profile_id, firstName: r.first_name, lastName: r.last_name, email: r.email,
      role: r.role, enrolled: !!r.enrolled, enrolledAt: r.enrolled_at, lastResetAt: r.last_reset_at, staffRequired: !!r.staff_required })); },
    async resetTwoStep(profileId, reason) { return ok(await sb.rpc('mfa_reset', { p_profile: profileId, p_reason: reason || '' })); },
    async setStaffTwoStepRequired(on) { const r = ok(await sb.rpc('mfa_set_staff_required', { p_on: !!on })); try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ } return r; },
  };
}
