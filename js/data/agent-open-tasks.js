/* MF-126 (Matt Landsberg, Portal Feedback Dec 6 2026): when an agent has open
 * tasks, send them to the file (or the Open Tasks list) after login, and show a
 * dismissible banner with a link to complete those tasks. Agents only. One
 * listMyTasks read; a saved file deep link is left alone. */
import { holdsAgentRole } from './agent-user.js?v=202612080600';

export const FILE_RETURN_KEY = 'cla-portal-new:return';
export const BANNER_DISMISS_KEY = 'cla-mf-126-banner-dismissed';
export const ASK_COMPLETE_KEY = 'cla-mf-126-ask-complete';
export const SUMMARY_CACHE_KEY = 'cla-mf-126-summary';
const OPEN = ['todo', 'in_progress', 'blocked'];
// ESIGN-2 follow-up (John Coester, Dec 10 2026, 3:36 PM ET): the "please sign" email links to one Sign task,
// #/deals/<file id>/tasks/<Sign task id>. That is two segments after the file id, so the old pattern (at most one) threw the
// saved link away and the signer landed on their home page after signing in. One task page (or another tab's sub page) is kept now.
const FILE_RETURN = /^#\/deals\/[\w-]+(\/[\w-]+){0,2}(\?[\w=&%.,~-]*)?$/;

const store = {
  get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* already gone */ } },
};

export function isAgentUser(user) {
  return holdsAgentRole(user);   // a real agent signs in as 'Outside user'; the agent role is on their files (MF-126)
}

export function readSavedFileReturn({ consume = true } = {}) {
  const back = store.get(FILE_RETURN_KEY) || '';
  if (consume) store.del(FILE_RETURN_KEY);
  return FILE_RETURN.test(back) ? back : '';
}

// Rule 27 (CRM Bot, Dec 8 2026): the three MF-126 session keys belong to one person. Each stored value carries the owner id (the signed-in profile, or the
// demo user being viewed), and a value from another owner is ignored. So agent B, signing in after agent A in the same tab, or an admin using View as on B,
// never sees A's count, A's deal link or A's dismiss. A stored value in the old plain format (no owner) is ignored too.
const ownerOf = (user) => String((user && typeof user === 'object' ? user.id : user) || '');
const packOwned = (user, value) => JSON.stringify({ owner: ownerOf(user), value: String(value) });
function readOwned(key, user) {
  const raw = store.get(key);
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || typeof o.owner !== 'string' || !ownerOf(user) || o.owner !== ownerOf(user)) return null;
    return String(o.value);
  } catch (e) { return null; }
}

export function bannerDismissed(user) {
  return readOwned(BANNER_DISMISS_KEY, user) === '1';
}

export function dismissOpenTasksBanner(user) {
  if (!ownerOf(user)) return;
  store.set(BANNER_DISMISS_KEY, packOwned(user, '1'));
  store.del(ASK_COMPLETE_KEY);
}

export function setAskComplete(dealId, user) {
  if (dealId && ownerOf(user)) store.set(ASK_COMPLETE_KEY, packOwned(user, dealId));
  else store.del(ASK_COMPLETE_KEY);
}

export function askCompleteDeal(user) {
  return readOwned(ASK_COMPLETE_KEY, user) || '';
}

export function openTaskSummary(tasks) {
  const rows = (tasks || []).filter((t) => t.mine !== false && OPEN.includes(t.status)
    && (!t.deal || !t.deal.status || t.deal.status === 'Open'));
  const dealIds = [];
  const seen = new Set();
  for (const t of rows) {
    const id = t.dealId || (t.deal && t.deal.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    dealIds.push(id);
  }
  return { count: rows.length, dealIds };
}

export function completeOpenTasksHref(summary) {
  if (!summary || !summary.dealIds.length) return '';
  if (summary.dealIds.length === 1) return `#/deals/${summary.dealIds[0]}/tasks`;
  return '#/orders?view=tasks';
}

export function loginHashForOpenTasks(summary, { savedReturn = '' } = {}) {
  if (savedReturn) return savedReturn;
  if (!summary || !summary.dealIds.length) return '';
  if (summary.dealIds.length === 1) return `#/deals/${summary.dealIds[0]}`;
  return '#/orders?view=tasks';
}

export function cachedOpenTaskSummary(user) {
  try {
    const raw = readOwned(SUMMARY_CACHE_KEY, user);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.dealIds)) return null;
    return { count: Number(s.count) || 0, dealIds: s.dealIds.filter(Boolean) };
  } catch (e) {
    return null;
  }
}

export function cacheOpenTaskSummary(summary, user) {
  if (!ownerOf(user)) { store.del(SUMMARY_CACHE_KEY); return; }
  try { store.set(SUMMARY_CACHE_KEY, packOwned(user, JSON.stringify(summary || { count: 0, dealIds: [] }))); } catch (e) { /* ignore */ }
}

/* Logout, and demo View as start and stop: forget all three keys, whoever they belonged to. */
export function clearOpenTasksState() {
  store.del(SUMMARY_CACHE_KEY); store.del(BANNER_DISMISS_KEY); store.del(ASK_COMPLETE_KEY);
}

export async function loadAgentOpenTaskSummary(api, user) {
  if (!isAgentUser(user) || !api || !api.listMyTasks) return { count: 0, dealIds: [] };
  const tasks = await api.listMyTasks({ fileStatus: 'Open' });
  const summary = openTaskSummary(tasks);
  cacheOpenTaskSummary(summary, user);
  return summary;
}

export async function agentAfterLoginHash(api, user, savedReturn = '') {
  if (savedReturn) return savedReturn;
  if (!isAgentUser(user)) return '';
  const summary = await loadAgentOpenTaskSummary(api, user);
  const hash = loginHashForOpenTasks(summary);
  if (summary.dealIds.length === 1) setAskComplete(summary.dealIds[0], user);
  else setAskComplete('', user);
  return hash;
}

export function shouldLoadOpenTasksBanner(user) {
  return isAgentUser(user) && !bannerDismissed(user);
}

export function hideBannerOnThisPage(summary, { hash = '', dealId = '' } = {}) {
  if (!summary || !summary.dealIds.length) return true;
  const href = completeOpenTasksHref(summary);
  if (href && (hash || '').split('?')[0] === href.split('?')[0] && (href.includes('view=tasks') ? /(?:\?|&)view=tasks(?:&|$)/.test(hash) : /\/tasks(?:$|\?)/.test(hash) || false)) {
    if (href === '#/orders?view=tasks') return /(?:\?|&)view=tasks(?:&|$)/.test(hash);
    if (summary.dealIds.length === 1 && dealId === summary.dealIds[0] && /\/tasks(?:$|\?)/.test(hash)) return true;
  }
  return false;
}

export function openTasksBannerCopy(summary, { dealId = '', user = null } = {}) {
  if (!summary || !summary.dealIds.length) return null;
  const href = completeOpenTasksHref(summary);
  const ask = dealId && askCompleteDeal(user) === dealId && summary.dealIds[0] === dealId;
  if (ask) {
    return {
      href,
      message: 'You have open tasks on this file.',
      action: 'Complete open tasks?',
    };
  }
  if (summary.dealIds.length === 1) {
    return {
      href,
      message: summary.count === 1 ? 'You have an open task on a file.' : `You have ${summary.count} open tasks on a file.`,
      action: 'Complete open tasks',
    };
  }
  return {
    href,
    message: `You have ${summary.count} open task${summary.count === 1 ? '' : 's'} on ${summary.dealIds.length} files.`,
    action: 'Complete open tasks',
  };
}
