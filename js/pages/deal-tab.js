/* File-tab modules. Loading one evaluates local helpers only. It does not check who is signed in and it does not read a file. */
import { importWithRetry } from '../data/import-retry.js?v=202611242200';
const TABS = Object.assign(Object.create(null), {
  tasks: './dealtasks.js?v=202612080820',
  inbox: './dealmsgs.js?v=202612080470',
  email: './dealemail.js?v=202612080470',   // John, Nov 9: Gmail phase 1 (staff only; the tab module refuses everyone else)
  documents: './dealdocs.js?v=202612080470',
  contacts: './dealcontacts.js?v=202612080820',
  activity: './dealactivity.js?v=202611161500',
  closing: './dealclosing.js?v=202612080470',
  agreements: './dealagreements.js?v=202612080740',
  accounting: './dealaccounting.js?v=202612080820',
  title: './dealtitle.js?v=202612080470',
  funding: './dealfwp.js?v=202612080470',
  wires: './dealfwp.js?v=202612080470',
  policy: './dealfwp.js?v=202612080470',
});
const TASK_FORM = './dealtaskform.js?v=202612080820';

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

// Same 3 tries (200 ms, then 600 ms) as route scripts. A failed background warm is not kept, so the next real open tries again.
let importSpec = (spec) => import(spec);
let retryOpts = {};
const importTab = (spec) => importWithRetry(() => importSpec(spec), retryOpts);
let loadTab = importTab;
const flights = new Map();

export function useDealTabLoader(next) {
  const prev = loadTab;
  loadTab = typeof next === 'function' ? next : prev;
  return () => { loadTab = prev; };
}

// Tests only: replace the inner import while leaving the retry in place. Optional sleep / waits keep the test fast.
export function useDealTabImport(next, opts) {
  const prevImport = importSpec;
  const prevOpts = retryOpts;
  if (typeof next === 'function') importSpec = next;
  if (opts) retryOpts = opts;
  return () => { importSpec = prevImport; retryOpts = prevOpts; };
}

export function prefetchDealTab(tab, sub) {
  const spec = dealTabSpec(tab, sub);
  if (!spec) return null;
  let flight = flights.get(spec);
  if (!flight) {
    try { flight = Promise.resolve(loadTab(spec)); }
    catch (err) { flight = Promise.reject(err); }
    flights.set(spec, flight);
    const clear = () => { if (flights.get(spec) === flight) flights.delete(spec); };
    flight.then(clear, clear);
  }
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
