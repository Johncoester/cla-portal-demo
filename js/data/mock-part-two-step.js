/* mock adapter: TWO-STEP LOGIN (MFA-1, John Coester, Dec 14 2026). Same names and shapes as supabase-two-step.js. On demo data there is no QR code
 * picture: the setup screen shows the key to type into Google Authenticator by hand, and real authenticator codes are checked (two-step.js).
 * Demo data cannot enforce anything on a server; the sign-in screen asks for the code the same way. Nothing is ever emailed. */
import { ISSUER, gateStep, randomSecret, totpMatches, otpauthUri, cleanCode } from './two-step.js?v=202612151830';

export function twoStepMock(x) {
  const { load, save, me, needUser, fail, sess, now } = x;
  const state = () => { const d = load(); if (!d.twoStep) d.twoStep = { required: false, factors: {}, audit: [] }; return d.twoStep; };
  const PASSED = 'cla-portal-demo-two-step';   // this tab's sign-in passed the code check (per person)
  const passed = (id) => { try { return sess.getItem(PASSED) === id; } catch (e) { return false; } };
  const staff = (u) => !!u && u.role !== 'Outside user';
  const needAdminHere = () => { const u = needUser(); if (!u.isAdmin) fail('Only Admins and Super admins can manage two-step login.'); return u; };
  const level = (u) => (passed(u.id) ? 'aal2' : 'aal1');
  return {
    async twoStepGate() {
      const u = me(); if (!u) return null; const s = state(); const f = s.factors[u.id];
      const step = gateStep({ level: level(u), enrolled: !!(f && f.verified), required: s.required && staff(u) });
      return step ? { step, factorId: step === 'code' ? f.id : undefined } : null;
    },
    async twoStepStatus() { const u = needUser(); const s = state(); const f = s.factors[u.id];
      return { enrolled: !!(f && f.verified), required: !!(s.required && staff(u)), staff: staff(u), level: level(u) }; },
    async twoStepEnroll() {
      const u = needUser(); const s = state(); const secret = randomSecret();
      s.factors[u.id] = { id: `fac-${u.id}-${Date.now()}`, secret, verified: false, at: now() }; save();
      return { factorId: s.factors[u.id].id, qr: null, secret, uri: otpauthUri(secret, u.email) };
    },
    async twoStepVerify(factorId, code) {
      const u = needUser(); const s = state(); const f = s.factors[u.id];
      if (cleanCode(code).length !== 6) fail('Enter the 6-digit code from Google Authenticator.');
      if (!f || (factorId && f.id !== factorId)) fail('Set up two-step login first.');
      if (!(await totpMatches(f.secret, code))) fail('That code is not right. Codes change every 30 seconds: enter the one showing now.');
      if (!f.verified) { f.verified = true; f.at = now(); }
      save(); try { sess.setItem(PASSED, u.id); } catch (e) { /* ignore */ } return true;
    },
    async twoStepTurnOff() { const u = needUser(); const s = state(); if (s.required && staff(u)) fail('An administrator requires two-step login for CLA staff, so it cannot be turned off.');
      delete s.factors[u.id]; save(); return true; },
    async listStaffTwoStep() {
      needAdminHere(); const s = state();
      return load().profiles.filter((p) => p.status === 'active' && staff(p)).map((p) => { const f = s.factors[p.id];
        const resets = s.audit.filter((a) => a.targetId === p.id && a.action === 'reset').map((a) => a.at).sort();
        return { profileId: p.id, firstName: p.firstName, lastName: p.lastName, email: p.email, role: p.role, enrolled: !!(f && f.verified), enrolledAt: f && f.verified ? f.at : null,
          lastResetAt: resets.length ? resets[resets.length - 1] : null, staffRequired: !!s.required }; })
        .sort((a, b) => (a.enrolled - b.enrolled) || `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
    },
    async resetTwoStep(profileId, reason) {
      const u = needAdminHere(); const s = state(); const why = String(reason || '').trim().slice(0, 300);
      if (!load().profiles.some((p) => p.id === profileId)) fail('That person was not found.');
      if (!why) fail('Say why you are resetting it (for example "new phone").');
      const n = s.factors[profileId] ? 1 : 0; delete s.factors[profileId];
      s.audit.push({ at: now(), actorId: u.id, targetId: profileId, action: 'reset', detail: `${why} (${n} authenticator(s) removed)` }); save(); return n;
    },
    async setStaffTwoStepRequired(on) {
      const u = needAdminHere(); const s = state();
      if (on && !passed(u.id)) fail('Set up two-step login on your own account and sign in with the code first, so you cannot lock yourself out.');
      s.required = !!on; s.audit.push({ at: now(), actorId: u.id, targetId: null, action: on ? 'required_on' : 'required_off', detail: '' }); save(); return !!on;
    },
    twoStepIssuer: ISSUER,
  };
}
