// MF-176 "Mail Boss" (Matt Landsberg, 'Portal Test Feedback Dec 22', Gmail 1a29eaf7466c95e0, Dec 22 2026): a Mail Boss tab on
// My Orders that lists the file emails that came in, across files, newest first, so CLA operations can see them and help respond.
// Answers (Gmail 1a29f1ce7245feea, 1a29f389a8159007): only emails tied to a file; sales people left out for now; CLA transaction
// coordinators yes, agents' transaction coordinators (Outside user logins) no.
// The page only decides whether to show the tab. The database (public.mail_boss_list) checks the role again and refuses everyone else.
import { canUseGmail } from './gmail-email.js?v=202611191000';

export const MAIL_BOSS_ROLES = ['Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin'];
const LEFT_OUT = ['Sales Person', 'Sales Team', 'Outside user', 'Employee'];
export const MAIL_BOSS_PAGE = 50;

export function canUseMailBoss(u) {
  if (!u || u.accountRole || (u.status && u.status !== 'active')) return false;
  if (MAIL_BOSS_ROLES.includes(u.role)) return true;
  // Admin access on another role counts as Admin, except sales people / sales teams (Matt: leave sales people out for now).
  return !!u.isAdmin && !LEFT_OUT.includes(u.role);
}

// Where a row opens: that file's Email tab with this email opened (hosted data, and a login that can use the Email tab).
// Otherwise the file itself.
export const mailBossHref = (row, user, hosted) => (hosted && canUseGmail(user)
  ? `#/deals/${encodeURIComponent(row.dealId)}/email?mail=${encodeURIComponent(row.id)}`
  : `#/deals/${encodeURIComponent(row.dealId)}`);

export const mailBossAddress = (r) => [r.street, [r.city, r.state, r.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

// The email id a Mail Boss link asked the file Email tab to open (?mail=<id>), or ''.
export function mailFromHash(hash) {
  const q = String(hash || '').split('?')[1] || '';
  const v = new URLSearchParams(q).get('mail') || '';
  return /^[0-9a-zA-Z-]{1,64}$/.test(v) ? v : '';
}
