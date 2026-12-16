/* TWO-STEP LOGIN (MFA-1, John Coester, Dec 14 2026: "Let's use Google"). CLA staff sign in with their password and then a 6-digit code from
 * Google Authenticator (any authenticator app works: Microsoft Authenticator, 1Password). On the live site this is Supabase Auth's own
 * authenticator-app login; the database (supabase/migrations/20261214170000_staff_two_step_login.sql) refuses staff who have not entered the
 * code once an admin turns on "Require two-step login for all CLA staff". Buyers, sellers and agents may turn it on for themselves. */
export const ISSUER = 'CLA Title Portal';
export const APP_NAME = 'Google Authenticator';
export const APP_LINKS = {
  iphone: 'https://apps.apple.com/app/google-authenticator/id388497605',
  android: 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2',
};
export const LOST_PHONE = 'Lost or replaced your phone? Ask a CLA Title administrator to reset your two-step login, then set it up again.';
export const STAFF_ROLES_NOTE = 'Everyone who is not a buyer, seller or agent: processors, pre-processors, coordinators, sales and admins.';
export const codeOk = (c) => /^\d{6}$/.test(String(c || '').replace(/\s/g, ''));
export const cleanCode = (c) => String(c || '').replace(/\D/g, '');

// What the sign-in gate must show, from the sign-in level and the person's state. null = nothing, carry on.
//   level: 'aal1' (password only) | 'aal2' (code entered) | '' (no sign-in)
export function gateStep({ level, enrolled, required }) {
  if (!level || level === 'aal2') return null;
  if (enrolled) return 'code';
  if (required) return 'setup';
  return null;
}
export const canManageTwoStep = (u) => !!(u && u.isAdmin);

// Authenticator-app codes (RFC 6238: SHA-1, 30 seconds, 6 digits). Used by the demo data and the tests; the live site never checks codes in the browser.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Decode(s) {
  const clean = String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0; let val = 0; const out = [];
  for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; } }
  return new Uint8Array(out);
}
export function randomSecret(n = 20) {
  const bytes = new Uint8Array(n); globalThis.crypto.getRandomValues(bytes); let bits = 0; let val = 0; let out = '';
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export async function totp(secret, at = Date.now(), step = 30) {
  const counter = Math.floor(at / 1000 / step); const msg = new Uint8Array(8); let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const key = await globalThis.crypto.subtle.importKey('raw', base32Decode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, msg)); const o = h[h.length - 1] & 0xf;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 1e6).padStart(6, '0');
}
// accepts the code for now, 30 seconds ago or 30 seconds ahead (phone clocks drift)
export async function totpMatches(secret, code, at = Date.now()) {
  const c = cleanCode(code); if (c.length !== 6) return false;
  for (const d of [0, -30000, 30000]) if (await totp(secret, at + d) === c) return true;
  return false;
}
export const otpauthUri = (secret, account) => `otpauth://totp/${encodeURIComponent(ISSUER)}:${encodeURIComponent(account || '')}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}`;
