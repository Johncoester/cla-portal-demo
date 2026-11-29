/* GMAIL-ONLY-A (John Coester, chat 9:32 AM ET Nov 29 2026): no fallback sender. When portal emails on a staff member's files
 * failed because their own Gmail is not connected, show them a banner until they connect. The database decides
 * (public.gmail_send_problem); this file only caches the answer so the shell does not ask on every page. */
import { html } from '../ui.js?v=202611161500';

export const GMAIL_ALERT_TEXT = "Your emails aren't sending. Connect your Gmail (Profile Setting > Gmail > Connect).";
export const CACHE_MS = 120000;

let cache = { key: '', at: 0, value: null, pending: null };

export function resetGmailAlertCache() { cache = { key: '', at: 0, value: null, pending: null }; }

/* who can get the banner: staff who send portal email (not clients, agents, TCs or lenders) */
export function gmailAlertApplies(u, { outside = false, demo = false } = {}) {
  return !!u && !!u.id && !outside && !demo;
}

/* { notSending, failed } or null. Never throws; a missing database function means no banner. */
export async function loadGmailProblem(api, u, { now = Date.now(), force = false } = {}) {
  if (!api || typeof api.gmailSendProblem !== 'function' || !u || !u.id) return null;
  const key = String(u.id);
  if (!force && cache.key === key && cache.value && now - cache.at < CACHE_MS) return cache.value;
  if (!force && cache.key === key && cache.pending) return cache.pending;
  cache.key = key;
  cache.pending = Promise.resolve().then(() => api.gmailSendProblem()).then((v) => {
    const value = { notSending: !!(v && v.notSending), failed: Math.max(0, Number(v && v.failed) || 0) };
    cache = { key, at: now, value, pending: null };
    return value;
  }).catch(() => { cache.pending = null; return null; });
  return cache.pending;
}

export function gmailAlertBanner(problem, route = {}) {
  if (!problem || !problem.notSending) return '';
  const n = problem.failed;
  const onProfile = route && route.page === 'profile';
  return html`<div class="notice warn" data-gmail-alert role="alert"><strong>${GMAIL_ALERT_TEXT}</strong>${n ? ` ${n === 1 ? '1 email' : `${n} emails`} from the last 7 days ${n === 1 ? 'was' : 'were'} not sent.` : ''}${onProfile ? '' : html` <a class="m-btn" href="#/profile" data-gmail-alert-connect>Connect Gmail</a>`}</div>`;
}
