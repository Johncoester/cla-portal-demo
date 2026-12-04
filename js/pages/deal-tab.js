/* File-tab modules. Loading one evaluates local helpers only. It does not check who is signed in and it does not read a file. */
const TABS = Object.assign(Object.create(null), {
  tasks: './dealtasks.js?v=202612032100',
  inbox: './dealmsgs.js?v=202612022000',
  email: './dealemail.js?v=202612021500',   // John, Nov 9: Gmail phase 1 (staff only; the tab module refuses everyone else)
  documents: './dealdocs.js?v=202612031900',
  contacts: './dealcontacts.js?v=202612032100',
  activity: './dealactivity.js?v=202611161500',
  closing: './dealclosing.js?v=202612031300',
  agreements: './dealagreements.js?v=202612031900',
  accounting: './dealaccounting.js?v=202612031300',
  title: './dealtitle.js?v=202611247700',
  funding: './dealfwp.js?v=202611247700',
  wires: './dealfwp.js?v=202611247700',
  policy: './dealfwp.js?v=202611247700',
});
const TASK_FORM = './dealtaskform.js?v=202612032100';

function ownSpec(tab) {
  if (typeof tab !== 'string' || !Object.prototype.hasOwnProperty.call(TABS, tab)) return '';
  const spec = TABS[tab];
  return typeof spec === 'string' && spec ? spec : '';
}

export function dealTabSpec(tab, sub) {
  const spec = ownSpec(tab);
  if (!spec) return '';
  return tab === 'tasks' && sub ? TASK_FORM : spec;
}

const importTab = (spec) => import(spec);
let loadTab = importTab;

export function useDealTabLoader(next) {
  const prev = loadTab;
  loadTab = typeof next === 'function' ? next : prev;
  return () => { loadTab = prev; };
}

export function prefetchDealTab(tab, sub) {
  const spec = dealTabSpec(tab, sub);
  if (!spec) return null;
  let flight;
  try { flight = Promise.resolve(loadTab(spec)); }
  catch (err) { flight = Promise.reject(err); }
  flight.catch(() => {});
  return flight;
}

// Tab speed (Dec 3 2026): once a file page is up, load the code of the tabs people open most (Tasks, Documents, Messages, Contacts) while the
// browser is idle, so the first click on each does not wait for its modules. Code only: nothing is read from the database and no one is checked here.
// The tab still loads and checks everything itself when opened. Skipped when a test swapped the loader.
const WARM_TABS = ['tasks', 'documents', 'inbox', 'contacts'];
let warmed = false;
export function warmDealTabs(current) {
  if (warmed || loadTab !== importTab || typeof window === 'undefined' || typeof document === 'undefined') return false;
  warmed = true;
  const go = () => WARM_TABS.filter((t) => t !== current).forEach((t) => prefetchDealTab(t));
  const idle = typeof window.requestIdleCallback === 'function' ? (fn) => window.requestIdleCallback(fn, { timeout: 2000 }) : (fn) => setTimeout(fn, 300);
  setTimeout(() => idle(go), 400);
  return true;
}
