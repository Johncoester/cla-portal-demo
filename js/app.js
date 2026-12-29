// app.js : hash router + role-aware layout (topbar, sidebar, welcome title, footer).
import { openNotification } from './data/bell-open.js?v=202611162100';
import { getAdapter } from './data/adapter.js?v=202612291500';
import { createNotificationLive, paintNotificationBadge, bellNum, keepBellCount, keptBellCount } from './data/notif-live.js?v=202612041430';
import { importWithRetry } from './data/import-retry.js?v=202611242200';
import { prefetchDealTab } from './pages/deal-tab.js?v=202612290760';
import { html, raw, toText, esc, $, $$, toast, closeModal, fmtDate, fmtMoney } from './ui.js?v=202611161500';
import { fileDatesHtml, fileDateCanEdit, showsDisbursementDate, mountFileDates } from './pages/file-dates.js?v=202612290760';
import { runsOrders, isProcessor, isStaff, isClient, isAgent, isOutside, roleLabel, fileRolesLabel, accountTypeLabel, isClientOnlyUser, phoneTyping, formatMoneyInput, localDate } from './data/constants.js?v=202612080470';
import { canUseCrm } from './data/crm.js?v=202612171215';
import { canManageRoleAccess } from './data/role-access.js?v=202611100100';
import { canUseGmail } from './data/gmail-email.js?v=202611191000';
import { canSeeGmailStatus } from './data/gmail-status.js?v=202611314630';
import { canSeeActivityTime, startActivityTracker, stopActivityTracker } from './data/activity-time.js?v=202612111500';   // MF-135
import { gmailAlertApplies, loadGmailProblem, gmailAlertBanner } from './data/gmail-alert.js?v=202611314620';
import { readSavedFileReturn, dismissOpenTasksBanner, shouldLoadOpenTasksBanner, cachedOpenTaskSummary, loadAgentOpenTaskSummary, agentAfterLoginHash, hideBannerOnThisPage, openTasksBannerCopy, clearOpenTasksState } from './data/agent-open-tasks.js?v=202612210800';
import { acctCanRead } from './data/accounting.js?v=202612161610';
import { setModuleMap, modOn, modBeta, moduleById, canManageModules, BETA_LABEL } from './data/modules.js?v=202612080470';
import { phaseOf } from './data/agent-portal.js?v=202612210830';
import { scheduleNavLines } from './data/scheduling-details.js?v=202612080470';
import { applyTheme, themeOn } from './theme.js?v=202611070139';   // CARD THEME MOCKUP (opt-in, ?theme=cards); off = unchanged
import { icon } from './pages/theme-cards.js?v=202612161610';
import { canInviteAgents } from './data/agent-profile.js?v=202612080470';
import { yourAgentHtml, withContactPhone } from './pages/your-agent.js?v=202612080470';
import { fwpCanRead } from './data/funding-wire-policy.js?v=202611070139';
import { titleCanRead } from './data/title.js?v=202612080470';
import { LOCK_KEY, lockForToken, readLock, safeLanding, sectionHash, routeAllowed, canViewAs, effectiveLockUser, canReachPayoffs, canOpenTaskSetup, legacyTemplatesHash } from './data/locked-links.js?v=202612171215';   // John, Nov 4: one locked login link per fake user
import { isFeedbackPilot } from './data/staff-feedback.js?v=202611312900';
import { syncStaffFeedbackWidget, openStaffFeedbackPanel, hideStaffFeedbackPanel } from './pages/staff-feedback-widget.js?v=202611312900';
import { botRegistry } from './data/bot-registry.js?v=202611080400';
import { canRequestVoice, voiceRouteOk } from './data/voice-demo.js?v=202611102100';
import { mountVoiceChrome, prepareVoiceShell, stopVoiceNow, voiceMenuHtml } from './pages/voice-panel.js?v=202611161500';
import { orderPin, mainPin, homeSearch, moreWrap, noteRecent, wireSideSearch } from './sidebar-search.js?v=202612080760';   // John, Nov 4 call: sidebar search + pinned order nav
import { staffDealNav, wireFileFolds } from './file-sidebar.js?v=202612141700';
import { WORKSPACES, wsById, usesWorkspaces, currentWs, lastWs, setWs, clearSessionWs, routeWs, navInWs, hrVisible, hrOnly } from './workspace.js?v=202612151830';
import { hrCanManage, hrIsSuper, HR_HEARTBEAT_MS } from './data/hr.js?v=202611314800';   // HR workspace (John + Francis, Nov 4)   // John, Nov 4: Workspace dropdown (Admin / Super admin)
import { applyActing, writeActing, ACTING_LABEL } from './data/acting-role.js?v=202612111400';   // MF-114: View as Agent / Buyer or Seller
import { headerShowsAgentNameOnly } from './data/agent-user.js?v=202612210800';   // NG-14: agents see only their name in the top-right header
import { guardPageFromFileDrops } from './pages/file-drop.js?v=202612222000';   // MF-173: a file dropped outside an upload area does not open in the browser and lose the page
// Speed (Dec 8 2026): pointing at, touching or focusing a Place Order button starts the people list Place Order opens with, so it is already
// on its way when the click lands. The data layer keeps one start for 90 seconds, so repeating this costs nothing.
['pointerover', 'touchstart', 'focusin'].forEach((type) => document.addEventListener(type, (e) => {
  const link = e.target && e.target.closest ? e.target.closest('a[href="#/orders/new"]') : null;
  if (link) { warmPlaceOrderModules(); getAdapter().then((api) => { if (api && api.readPlaceOrderPeopleEarly) api.readPlaceOrderPeopleEarly(); }).catch(() => {}); }
}, { passive: true }));
// Speed (Dec 8 2026, round five): the first Place Order open after a reload waited on its own script files, five loads in a row (the page, its 11 helpers, then
// three more levels), before it could draw. They are fetched once, after the first page has painted for a person who can place orders, and when the button is
// pointed at, so the click finds them already loaded. Only script files (cached by the browser); no data is read.
let placeOrderModules = false;
let placeOrderCtx = null;   // the adapter and person the idle layout warm-up uses (set when a page that can place orders finishes)
let placeOrderMod = null; let layoutAsked = false;
// Round nine: the off-screen layout warm-up starts once BOTH the page code is loaded and a page that can place orders has painted, in either order.
// In 0800 it only started when the after-paint step was the first to load the code; a pointer already resting on + Place Order after a reload
// loaded it first (hover), so the person was never handed over and the warm-up never ran.
function warmLayoutSoon() {
  const m = placeOrderMod, ctx = placeOrderCtx;
  if (layoutAsked || !ctx || !m || typeof m.warmPlaceOrderLayout !== 'function') return;
  layoutAsked = true;
  const go = () => { try { m.warmPlaceOrderLayout(ctx); } catch (e) { /* the first open just does this work itself */ } };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 200);
}
function warmPlaceOrderModules() {
  if (placeOrderModules) return;
  placeOrderModules = true;
  try { if (typeof window !== 'undefined' && window.claPreload) window.claPreload('orders/new'); } catch (e) { /* the import below loads them level by level */ }   // round six: every Place Order script file at once (index.html lists them)
  try { import('./pages/ordernew.js?v=202612222000').then((m) => { placeOrderMod = m; warmLayoutSoon(); }).catch(() => { placeOrderModules = false; }); } catch (e) { placeOrderModules = false; }   // the plain import, not the route loader: a failed fetch here must not look like a page open
}
// PHONE FORMAT (Matt, Oct 31): every phone input (data-phone, or a form field of type tel) formats itself as xxx-xxx-xxxx while typing
document.addEventListener('input', (e) => { const el = e.target; if (!(el instanceof HTMLInputElement) || !(el.type === 'tel' || el.hasAttribute('data-phone'))) return;
  const v = phoneTyping(el.value); if (v !== el.value) el.value = v; });
// NG-3 (Nathaly, Dec 16 2026): a phone pasted or filled in by the browser (autofill) with dashes, dots, parentheses or +1
// is formatted the same way, even when a maxlength would cut the pasted text short. Leaving the box formats it too.
const isPhoneBox = (el) => el instanceof HTMLInputElement && (el.type === 'tel' || el.hasAttribute('data-phone'));
const formatPhoneBox = (el) => { const v = phoneTyping(el.value); if (v !== el.value) el.value = v; };
document.addEventListener('paste', (e) => { const el = e.target; if (!isPhoneBox(el) || !e.clipboardData) return;
  const text = e.clipboardData.getData('text'); if (!text) return; e.preventDefault();
  const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? el.value.length;
  el.value = phoneTyping(el.value.slice(0, a) + text + el.value.slice(b));
  try { el.setSelectionRange(el.value.length, el.value.length); } catch (err) { /* some input types have no selection */ }
  el.dispatchEvent(new Event('input', { bubbles: true })); });
document.addEventListener('change', (e) => { if (isPhoneBox(e.target)) formatPhoneBox(e.target); });
document.addEventListener('focusout', (e) => { if (isPhoneBox(e.target)) formatPhoneBox(e.target); });
// MONEY FORMAT (Matt, Nov 3 (b)): every <input data-money> shows commas while typing (485,000). The save does not depend on this display.
document.addEventListener('input', (e) => { const el = e.target; if (el instanceof HTMLInputElement && el.hasAttribute('data-money')) formatMoneyInput(el); });
document.addEventListener('focusout', (e) => { const el = e.target; if (el instanceof HTMLInputElement && el.hasAttribute('data-money')) { formatMoneyInput(el); el.value = el.value.replace(/\.$/, ''); } });

let fetchRoute = (load) => load();
export function useRouteLoader(next) {
  const prev = fetchRoute;
  fetchRoute = typeof next === 'function' ? next : prev;
  return () => { fetchRoute = prev; };
}
const loadRoute = (load) => importWithRetry(() => fetchRoute(load));
const pages = {
  login: () => loadRoute(() => import('./pages/entry.js?v=202612172345')),
  dashboard: () => loadRoute(() => import('./pages/dashboard.js?v=202612290760')),
  orders: () => loadRoute(() => import('./pages/orders.js?v=202612180215')),
  'orders/new': () => loadRoute(() => import('./pages/ordernew.js?v=202612222000')),
  deal: () => loadRoute(() => import('./pages/deal.js?v=202612290760')),
  users: () => loadRoute(() => import('./pages/users.js?v=202612080470')),
  profile: () => loadRoute(() => import('./pages/profile.js?v=202612222000')),
  'contact-us': () => loadRoute(() => import('./pages/contact.js?v=202611161500')),
  teams: () => loadRoute(() => import('./pages/teams.js?v=202611161500')),
  templates: () => loadRoute(() => import('./pages/templates.js?v=202612222000')),
  'admin/templates': () => loadRoute(() => import('./pages/templates.js?v=202612222000')),
  library: () => loadRoute(() => import('./pages/library.js?v=202612080470')),
  activity: () => loadRoute(() => import('./pages/activity.js?v=202611161500')),
  outbox: () => loadRoute(() => import('./pages/outbox.js?v=202612080470')),
  tasks: () => loadRoute(() => import('./pages/tasks.js?v=202612290760')),            // Matt, Nov 2: all tasks across files (filters, sort, Buyer / Seller / Agent groups)
  'task-grid': () => loadRoute(() => import('./pages/taskgrid.js?v=202612180215')),   // Matt, Nov 2: files down the side. MF-053: File No, Property, Closing Date, then the four party columns.
  schedule: () => loadRoute(() => import('./pages/schedule.js?v=202612290740')),   // public closing-time link (no sign-in needed)
  'schedule-party': () => loadRoute(() => import('./pages/schedule-party.js?v=202612172345')),   // MF-056 buyer / seller scheduling link (no sign-in)
  crm: () => loadRoute(() => import('./pages/crm.js?v=202612291500')),   // John, Nov 2: the CRM. Only reachable when the `crm` feature flag is on (features.js)
  modules: () => loadRoute(() => import('./pages/modules.js?v=202612080470')),
  'role-access': () => loadRoute(() => import('./pages/role-access.js?v=202611161500')),   // John, Nov 9: Admin / Settings > Role access (Super admin only)
  'agent-invites': () => loadRoute(() => import('./pages/agent-invites.js?v=202612080470')),   // John, Nov 4: invite agents; Create and Resend email from the inviter's Gmail
  'agent-invite': () => loadRoute(() => import('./pages/agent-signup.js?v=202612222000')),     // the agent's one-time setup link (no sign-in)
  underwriters: () => loadRoute(() => import('./pages/underwriters.js?v=202612161610')),
  'tax-rates': () => loadRoute(() => import('./pages/tax-rates.js?v=202612080470')),
  hr: () => loadRoute(() => import('./pages/hr.js?v=202612080470')),                   // HR workspace (John + Francis, Nov 4; Zoho People style)
  'sign': () => loadRoute(() => import('./pages/esign-link.js?v=202612141900')),   // ESIGN-ROOM (John, Dec 10): DocuSign-style signing from the email link (no sign-in)
  'signed': () => loadRoute(() => import('./pages/esign-signed.js?v=202612141900')),   // ESIGN-DONE (John, Dec 10): the completed PDF from the Completed email link (no sign-in)
  'hr-invite': () => loadRoute(() => import('./pages/hr-invite.js?v=202611310300')),   // the employee's one-time login setup link (no sign-in; nothing sent)   // John, Nov 3 call: per-state underwriter split (Admin / Super admin)
  offices: () => loadRoute(() => import('./pages/offices.js?v=202612080470')),   // John, Nov 4: Admin > Offices (the closing office picker reads them)
  'admin/email-templates': () => loadRoute(() => import('./pages/email-templates.js?v=202612222000')),   // John, Nov 9: Admin > Email Templates (file Email tab)
  'admin/gmail': () => loadRoute(() => import('./pages/gmail-status.js?v=202611314630')),   // GMAIL-ONLY-C: Admin > Gmail Status
  'admin/two-step': () => loadRoute(() => import('./pages/two-step.js?v=202612151830')),   // MFA-1 (John, Dec 14 2026): Admin > Two-Step Login
  'admin/activity': () => loadRoute(() => import('./pages/activity-time.js?v=202612111500')),   // MF-135 (Matt, Dec 9 2026): Admin > Activity Time
  'task-builder': () => loadRoute(() => import('./pages/task-builder.js?v=202611310000')),   // John, Nov 13: Admin > Task Builder (Admin / Super admin; TB-1 list of flows)
  demo: () => loadRoute(() => import('./pages/demo-view.js?v=202612101830')),   // permanent Demo mode: Super admin views a seeded demo user
  'voice-demo': () => loadRoute(() => import('./pages/voice-demo.js?v=202611161500')),   // signed-in Live Test only; the header Voice test panel is the test, this route is not a file
  'staff-feedback': () => loadRoute(() => import('./pages/staff-feedback.js?v=202611312900')),};
// pages behind a feature flag: when the flag is off the route is "Page not found" and the module is never loaded
const FLAGGED = { crm: 'crm' };
const PUBLIC = new Set(['login', 'schedule', 'schedule-party', 'agent-invite', 'hr-invite', 'sign', 'signed']);
// MODULE SWITCHES (John, Nov 3): which switchable module a route belongs to (data/modules.js). Not Live = beta: only Admins / Super admins get it.
export function routeModule(route) {
  const p = route.page;
  if (p === 'crm') return route.params.section === 'deals' ? 'crm-deals' : route.params.section === 'calls' ? 'calls' : 'crm';
  if (p === 'deal' && route.params.tab === 'accounting') return route.params.v === 'payoffs' ? 'payoffs' : route.params.v === 'postclosing' ? 'post-closing' : 'accounting';   // live40: Payoffs / HOA has its own switch (child of Accounting)
  if (p === 'deal' && ['funding', 'wires', 'policy'].includes(route.params.tab)) return route.params.tab;
  if (p === 'deal' && route.params.tab === 'title') return 'title';   // John, Nov 4: order > Title
  if (p === 'hr') return 'hr';   // HR: off = Super admins only (Beta)
  return ['tasks', 'task-grid', 'library'].includes(p) ? p : null;
}

function parse() {
  const h = (location.hash || '#/').replace(/^#\/?/, '').split('?')[0]; const seg = h.split('/').filter(Boolean);
  if (!seg.length || seg[0] === 'work-queue') return { page: 'dashboard', params: {} };
  if (seg[0] === 'deals' && seg[1]) return { page: 'deal', params: { id: seg[1], tab: seg[2] || 'overview', sub: seg[3], v: new URLSearchParams((location.hash || '').split('?')[1] || '').get('v') || '' } };   // v: the Accounting view (route guard: payoffs views)
  if (seg[0] === 'orders' && seg[1] === 'new') return { page: 'orders/new', params: {} };
  if (seg[0] === 'admin' && seg[1] === 'templates') return { page: 'admin/templates', params: {} };
  if (seg[0] === 'admin' && seg[1] === 'email-templates') return { page: 'admin/email-templates', params: {} };
  if (seg[0] === 'admin' && seg[1] === 'gmail') return { page: 'admin/gmail', params: {} };
  if (seg[0] === 'admin' && seg[1] === 'two-step') return { page: 'admin/two-step', params: {} };
  if (seg[0] === 'admin' && seg[1] === 'activity') return { page: 'admin/activity', params: {} };
  if (seg[0] === 'users') return { page: 'users', params: { mode: seg[1] || 'list', id: seg[2] } };
  if (seg[0] === 'crm') return { page: 'crm', params: { section: seg[1] || 'home', id: seg[2] || '', sub: seg[3] || '' } };
  if (seg[0] === 'agent-invite') return { page: 'agent-invite', params: { token: seg[1] || '' } };
  if (seg[0] === 'sign') return { page: 'sign', params: { token: seg[1] || '' } };   // ESIGN-ROOM: the please-sign email link (no sign-in)
  if (seg[0] === 'signed') return { page: 'signed', params: { token: seg[1] || '' } };   // ESIGN-DONE: the Completed email link (no sign-in)
  if (seg[0] === 'hr') return { page: 'hr', params: { section: seg[1] === 'employees' && seg[2] ? 'employee' : (seg[1] || 'home'), id: seg[1] === 'employees' ? (seg[2] || '') : '' } };
  if (seg[0] === 'hr-invite') return { page: 'hr-invite', params: { token: seg[1] || '' } };
  if (seg[0] === 'schedule') return { page: 'schedule', params: { token: seg[1] || '' } };
  if (seg[0] === 'schedule-party') return { page: 'schedule-party', params: { token: seg[1] || '' } };
  if (seg[0] === 'staff-feedback') return { page: 'staff-feedback', params: { id: seg[1] || '' } };
  return { page: seg[0], params: {} };
}
export const go = (path) => { if (location.hash === '#' + path) render(); else location.hash = path; };
export const homeFor = (u) => (u && u.role === 'Employee' ? '/hr' : isClientOnlyUser(u) ? '/orders' : '/dashboard');   // live40: clients land on Open Orders   // an HR-only login lives in HR
const RETURN_KEY = 'cla-portal-new:return';
// MF-188 (Matt Landsberg, Dec 27 2026): the link in a new-file email was opened in a browser still signed in to another account.
// The screen names only the account already signed in (nothing about the file or who the link was for). "Switch account" uses the
// normal Logout and the existing return-after-login link, so the next sign-in comes back to this file and the database decides again.
export function fileUnavailableView(u) {
  const name = `${u.firstName || ''} ${u.lastName || ''}`.trim();
  const who = u.email ? (name ? `${name} (${u.email})` : u.email) : (name || 'this account');
  let locked = false; try { locked = !!sessionStorage.getItem(LOCK_KEY); } catch (e) { locked = false; }
  const canSwitch = !locked && !u.demoViewActive;
  const back = location.hash;
  return { title: 'File not available', crumbs: [['Not available']],
    body: html`<div class="box-title" data-file-unavailable><h2>This file isn't available</h2></div>
      <p class="err-text">You are signed in as <b data-file-unavailable-who>${who}</b>, and this account can't open this file.</p>
      <p>${canSwitch ? 'If you got this link by email, switch to the account for the email address the link was sent to. If that is already this account, contact your CLA Title team.' : 'Go back and open a file from your list, or contact your CLA Title team.'}</p>
      <p>${canSwitch ? html`<button type="button" class="m-btn" data-switch-account>Switch account</button> ` : ''}<a class="back-btn" href="#${homeFor(u)}">Back</a></p>`,
    mount: (el) => { const b = el.querySelector('[data-switch-account]'); if (!b) return;
      b.addEventListener('click', () => { const out = document.querySelector('[data-signout]'); if (!out) return;
        try { sessionStorage.setItem(RETURN_KEY, back); } catch (e) { /* the next sign-in lands on home */ }
        b.disabled = true; out.click(); }); } };
}
export function savedFileReturn() {
  return readSavedFileReturn({ consume: true });
}
export const dashLabel = (u) => isClientOnlyUser(u) ? 'Open Orders' : u.isAdmin ? 'Admin' : ({ 'Processor': 'Work Queue', 'Preprocessor': 'Work Queue', 'Sales Person': 'Team Dashboard', 'Sales Team': 'Team Dashboard', 'Transaction Coordinator': 'Dashboard', 'Buyer Agent': 'Transactions', 'Listing Agent': 'Transactions', 'Client-Buyer': 'My Closing', 'Client-Seller': 'My Closing', 'Outside user': 'Dashboard' }[u.role]);

// HR workspace menu (data/hr.js decides who gets what): HR managers / Super admins the Zoho-style sections, everyone else My profile (+ My team)
export function hrNavFor(u) {
  if (!u || !u.hrRole || !hrVisible(u)) return [];
  const b = modBeta('hr'); const items = []; const add = (id, label, href, cls) => items.push({ id, label, href, cls, beta: b });
  if (hrCanManage(u)) { add('hr-home', 'HR Home', '#/hr', 'orders'); add('hr-employees', 'Employee Information', '#/hr/employees', 'contact-us'); add('hr-add', 'Add Employee', '#/hr/add', 'documents');
    add('hr-departments', 'Departments', '#/hr/departments', 'documents'); add('hr-designations', 'Designations', '#/hr/designations', 'documents'); }
  if (u.hrEmployeeId) add('hr-me', 'My profile', '#/hr/me', 'contact-us');
  if (u.hrEmployeeId && u.hrHasReports) add('hr-team', 'My team', '#/hr/team', 'contact-us');
  if (hrIsSuper(u)) add('hr-settings', 'HR Settings', '#/hr/settings', 'documents');
  if (hrCanManage(u)) add('hr-documents', 'HR Documents', '#/hr/documents', 'documents');   // John, Nov 4 HR review: below the Settings gear at the bottom of the sidebar
  return items;
}
export function navFor(u, dealId, unread, features = {}, ws = 'everything', demo = null) {
  if (ws === null) return [{ id: 'home', label: 'Home', href: '#/dashboard', cls: 'orders', beta: false }];   // neutral Home: nothing picked yet
  if (ws === 'hr') return hrNavFor(u);   // the HR workspace has its own menu (not part of Everything)
  const items = [];
  const add = (id, label, href, cls) => items.push({ id, label, href, cls });
  if (!isClientOnlyUser(u)) add('dashboard', dashLabel(u), '#/dashboard', 'orders');   // live40: no "My files" item for clients
  add('orders', u.role === 'Transaction Coordinator' ? 'Orders' : 'Open Orders', '#/orders', 'orders');
  if (isOutside(u.role) || isAgent(u.role)) add('open-tasks', 'Open Tasks', '#/orders?view=tasks', 'task');   // TC-NEW-TASKS-PAGE-1: my open tasks across files (orders.js)
  if ((u.isAdmin || isStaff(u.role) || u.role === 'Transaction Coordinator') && modOn('tasks')) add('tasks', 'All Tasks', '#/tasks', 'task');
  if (canOpenTaskSetup(u, demo) && modOn('task-grid')) add('task-grid', 'Task Grid', '#/task-grid', 'task');
  if (u.isAdmin) { add('users/new', 'Create User', '#/users/new', 'documents'); add('users', 'User List', '#/users', 'documents'); add('teams', 'Teams', '#/teams', 'contact-us'); add('offices', 'Offices', '#/offices', 'contact-us'); }   // John, Nov 4: Admin > Offices (Admin / Super admin)
  if (features.crm && canUseCrm(u) && modOn('crm')) add('crm', 'CRM', '#/crm', 'contact-us');   // feature flag + CLA staff only (not TCs, not outside users)
  if (modOn('library')) add('library', 'Library', '#/library', 'documents');
  if (runsOrders(u) || u.isAdmin) add('activity', 'Activity Log', '#/activity', 'activity');
  if (canOpenTaskSetup(u, demo)) add('templates', 'Task Templates', '#/admin/templates', 'task');
  if (u.isAdmin) add('email-templates', 'Email Templates', '#/admin/email-templates', 'inbox');
  if (canSeeActivityTime(u)) add('activity-time', 'Activity Time', '#/admin/activity', 'orders');   // MF-135 (Matt, Dec 9 2026): Processor / Preprocessor active time
  if (canSeeGmailStatus(u)) add('gmail-status', 'Gmail Status', '#/admin/gmail', 'inbox');   // GMAIL-ONLY-C (John, Nov 29)   // John, Nov 9: Admins build; staff select on a file
  if (u.isAdmin) add('two-step', 'Two-Step Login', '#/admin/two-step', 'documents');   // MFA-1 (John, Dec 14 2026): Admin > Two-Step Login
  if (canOpenTaskSetup(u, demo)) add('task-builder', 'Task Builder', '#/task-builder', 'task');   // John, Nov 13: its own admin item (Admin / Super admin)
  if (runsOrders(u) || u.isAdmin || u.role === 'Transaction Coordinator') add('outbox', 'Reminder Outbox', '#/outbox', 'inbox');
  if (isFeedbackPilot(u, { demoActive: !!(demo && demo.active) }) ) add('staff-feedback', 'Portal feedback', '#/staff-feedback', 'inbox');
  if (canInviteAgents(u)) add('agent-invites', 'Agent Invites', '#/agent-invites', 'contact-us');   // John, Nov 4
  if (canManageModules(u)) add('modules', 'Modules', '#/modules', 'documents');
  if (canManageRoleAccess(u)) add('role-access', 'Role access', '#/role-access', 'documents');   // John, Nov 9: which roles see CRM / Accounting / HR (Super admin)
  if (canManageModules(u)) add('underwriters', 'Underwriter Splits', '#/underwriters', 'documents');   // John, Nov 3 call (Admin / Super admin)
  if (canManageModules(u)) add('tax-rates', 'Tax rates', '#/tax-rates', 'documents');
  let out = items.map((n) => ({ ...n, beta: modBeta(n.id) }));
  if (ws === 'everything') return out.filter((n) => navInWs(n.id, ws));   // Everything keeps Portal and the other admin pages. Task Templates is Admin / Settings only.
  if (ws === 'crm') { const i = out.findIndex((n) => n.id === 'crm'); if (i >= 0) {   // the CRM workspace spells out its main sections
    const c = out[i].beta; const sub = [['crm-home', 'CRM Home', '#/crm', 'contact-us', c], ['crm-deals', 'Deals', '#/crm/deals', 'orders', c || modBeta('crm-deals'), 'crm-deals'],
      ['crm-contacts', 'Clients', '#/crm/contacts', 'contact-us', c], ['crm-leads', 'Leads', '#/crm/leads', 'contact-us', c], ['crm-calls', 'Calls', '#/crm/calls', 'task', c || modBeta('calls'), 'calls'],
      ['crm-templates', 'Email Templates', '#/crm/templates', 'documents', c]].filter((x) => !x[5] || modOn(x[5])).map(([id, label, href, cls, beta]) => ({ id, label, href, cls, beta }));
    out.splice(i, 1, ...sub); } }
  return out.filter((n) => navInWs(n.id, ws));
}

async function layout(u, view, route, ws = 'everything', prep = {}) {
  const api = await getAdapter();
  const dealId = route.page === 'deal' ? route.params.id : null;
  const dealRead = (view && view.deal) ? view.deal : (prep.deal !== undefined ? prep.deal : (dealId ? (api.readDeal ? api.readDeal(dealId) : api.getDeal(dealId)).catch(() => null) : null));
  const token = ++layoutToken;
  // Tab speed (Dec 3 2026): the bell count (an RLS-heavy count on TEST, often the slowest read of a tab switch) no longer holds the page.
  // After this person's first page, the shell draws with their last count and the new count is painted when it arrives.
  // The first page after sign-in, or another person, still waits for the count.
  const unreadSrc = Promise.resolve(prep.unread !== undefined ? prep.unread : api.notificationCount());
  const bellW = () => (typeof api.writeSerial === 'function' ? api.writeSerial() : null);
  const known = u && u.id ? keptBellCount(bellKnown, u.id, bellW()) : null;   // same person, nothing saved since (mark read is a save)
  const countW = prep.unread !== undefined ? (typeof prep.unreadW === 'number' ? prep.unreadW : null) : bellW();   // the write count when this count was asked for
  let freshUnread = null;
  unreadSrc.then((n) => {
    const v = Number(n) || 0; freshUnread = v;
    if (!u || !u.id) return;
    bellKnown = keepBellCount(u.id, v, countW);
    if (known === null) return;
    const paint = () => { if (token === layoutToken && $('#app') && $('#app').getAttribute('data-route-user') === u.id) paintNotificationBadge(document, v); };
    paint(); setTimeout(paint, 0);
  }, () => {});
  const openTasksP = shouldLoadOpenTasksBanner(u)
    ? (cachedOpenTaskSummary(u) || loadAgentOpenTaskSummary(api, u).catch(() => null))
    : null;
  const [unreadAtDraw, deal, agentsLoaded, gmailProblem, openTasksSummary] = await Promise.all([
    known === null ? unreadSrc : known,
    dealRead,
    prep.agents !== undefined && isOutside(u.role) ? prep.agents : (isOutside(u.role) && api.listMyAgents ? api.listMyAgents(dealId ? { dealId } : {}).catch(() => []) : []),
    // GMAIL-ONLY-A: one cached call (2 min) for staff, in parallel with the bell count
    PORTAL_MODE === 'supabase' && gmailAlertApplies(u, { outside: isOutside(u.role), demo: !!(DEMO_VIEW && DEMO_VIEW.active) }) ? loadGmailProblem(api, u, { force: route.page === 'profile' }) : null,
    openTasksP,
  ]);
  const unread = freshUnread !== null ? freshUnread : unreadAtDraw;
  if (token === layoutToken) shellDeal = deal;   // voice panel: the order header already on screen
  const cnt = (tab) => html`<span class="tab-count" data-tab-count="${tab}" hidden></span>`;
  const HR_CUR = { home: 'hr-home', employees: 'hr-employees', employee: 'hr-employees', add: 'hr-add', departments: 'hr-departments', designations: 'hr-designations', me: 'hr-me', team: 'hr-team', settings: 'hr-settings', documents: 'hr-documents' };
  const navPage = route.page === 'admin/templates' ? 'templates' : route.page === 'admin/email-templates' ? 'email-templates' : route.page === 'admin/gmail' ? 'gmail-status' : route.page === 'admin/two-step' ? 'two-step' : route.page === 'admin/activity' ? 'activity-time' : route.page;
  const cur = navPage === 'hr' ? (HR_CUR[route.params.section] || '') : navPage === 'crm' && ws === 'crm' ? ({ home: 'crm-home', deals: 'crm-deals', contacts: 'crm-contacts', leads: 'crm-leads', calls: 'crm-calls', templates: 'crm-templates' }[route.params.section] || '') : (navPage === 'dashboard' && ws === null ? 'home' : navPage + (navPage === 'users' && route.params.mode === 'new' ? '/new' : ''));
  // card theme only: an inline SVG icon + the label in a span (shown as a tooltip in the icon-only sidebar); the link text stays the same
  const tc = themeOn(); const ICO = { 'hr-home': 'dashboard', 'hr-employees': 'users', 'hr-add': 'users/new', 'hr-departments': 'teams', 'hr-designations': 'templates', 'hr-me': 'contacts', 'hr-team': 'teams', 'hr-settings': 'modules', 'hr-documents': 'documents', home: 'dashboard', title: 'documents', 'crm-home': 'crm', 'crm-deals': 'orders', 'crm-contacts': 'contacts', 'crm-leads': 'users/new', 'crm-calls': 'closing', 'crm-templates': 'templates' };   // workspace menu items reuse the card-theme icons
  const lbl = (id, label) => (tc ? html`${icon(ICO[id] || id)}<span class="nav-label">${label}</span>` : label); const tip = (label, beta) => (tc || beta ? raw(` title="${esc(label)}${beta ? ` (${BETA_LABEL})` : ''}"`) : '');
  const betaTag = (id) => html`<span class="beta-badge" data-beta-badge="${id}" title="${BETA_LABEL}">Beta</span>`;
  const hrTip = (n) => (/^hr-/.test(n.id) ? raw(` title="${esc(n.label)}${n.beta ? ` (${BETA_LABEL})` : ''}" aria-label="${esc(n.label)}" data-tip="${esc(n.label)}" data-hr-nav="${n.id}"`) : tip(n.label, n.beta));   // John, Nov 4: HR icons get hover labels
  const tasksView = new URLSearchParams((location.hash || '').split('?')[1] || '').get('view') === 'tasks';   // Open Tasks lives on the orders route
  const core = navFor(u, null, 0, api.features || {}, ws, DEMO_VIEW).map((n) => html`<li class="nav-item"><a class="nav-link ${n.cls} ${n.id === cur || (n.id === 'orders' && route.page === 'orders' && !tasksView) || (n.id === 'open-tasks' && route.page === 'orders' && tasksView) ? 'active' : ''}" href="${n.href}"${hrTip(n)}${n.beta ? raw(' data-beta-nav') : ''}>${lbl(n.id, n.label)}${n.beta ? betaTag(n.id) : ''}</a></li>`);
  const t = route.params.tab;
  const mineNav = typeof location !== 'undefined' && /(?:\?|&)mine=1(?:&|$)/.test(location.hash || '');
  // FF-101a: buyer / listing agents (and a TC acting as them) get My Tasks only — no general Tasks tab.
  const fileAgent = !!deal && (deal.myRoles || [deal.myRole]).some((r) => isAgent(r));
  const showClosingMeta = true;   // the file button shows the closing date and each side's scheduling choice
  const link = (tab, label, cls, beta) => html`<li class="nav-item"><a class="nav-link ${cls} ${t === tab && !(tab === 'accounting' && route.params.v === 'payoffs') && !(tab === 'tasks' && (mineNav || fileAgent)) ? 'active' : ''}" href="#/deals/${dealId}/${tab === 'overview' ? '' : tab}"${tip(label, beta)}${beta ? raw(' data-beta-nav') : ''}>${lbl(tab, label)}${beta ? betaTag(tab) : ''}${tab === 'closing' ? closingNavMeta(deal, showClosingMeta) : ''}${tab === 'inbox' && deal && deal.unread ? html`<span class="nav-badge">${deal.unread}</span>` : cnt(tab)}</a></li>`;
  const myTasksLink = deal ? html`<li class="nav-item"><a class="nav-link task ${t === 'tasks' && (mineNav || fileAgent) ? 'active' : ''}" href="#/deals/${dealId}/tasks?mine=1" data-nav-my-tasks${tip('My Tasks')}>${lbl('tasks', 'My Tasks')}</a></li>` : '';
  // BUYER (Nov 4 call): plain tab names; no Contacts tab (the Overview lists the closing team) and no Agreements tab (they are to-dos now)
  const pureBuyer = deal && ['Client-Buyer', 'Client-Seller'].some((c) => (deal.myRoles || [deal.myRole]).includes(c)) && !(deal.myRoles || [deal.myRole]).some((r) => /Agent$/.test(r));   // seller mirror (Nov 4): a pure seller gets the same plain tabs
  const tasksNav = pureBuyer ? html`${link('tasks', 'To-do list', 'task')}${myTasksLink}` : fileAgent ? myTasksLink : html`${link('tasks', 'Tasks', 'task')}${myTasksLink}`;
  const acctOn = !!deal && !!((api.features || {}).accounting && acctCanRead(u) && modOn('accounting'));
  const fundingOn = !!deal && !!((api.features || {}).funding && fwpCanRead(u) && modOn('funding'));
  const fileQuery = new URLSearchParams((typeof location !== 'undefined' ? location.hash : '').split('?')[1] || '');
  const fileHead = html`${link('overview', 'File Overview', 'orders')}${tasksNav}${link('inbox', deal && isClient(deal.myRole) ? 'Messages' : 'Inbox', 'inbox')}${canUseGmail(u) && api.listDealEmails && api.mode === 'supabase' ? link('email', 'Email', 'inbox') : ''}${link('documents', 'Documents', 'documents')}`;
  const legacyFile = html`${link('closing', 'Scheduling Details', 'task')}${link('contacts', 'Contacts', 'contact-us')}${link('agreements', 'Agreements', 'documents')}${link('activity', 'Activity', 'activity')}${fundingOn && !acctOn ? link('funding', 'Funding', 'documents', modBeta('funding')) : ''}${(api.features || {}).wires && fwpCanRead(u) && modOn('wires') ? link('wires', 'Wires', 'documents', modBeta('wires')) : ''}${(api.features || {}).policy && fwpCanRead(u) && modOn('policy') ? link('policy', 'Final Policy', 'documents', modBeta('policy')) : ''}${(api.features || {}).title && titleCanRead(u) && modOn('title') ? html`<li class="nav-item"><a class="nav-link title-nav ${t === 'title' ? 'active' : ''}" href="#/deals/${dealId}/title" data-nav-title${tip('Title', modBeta('title'))}${modBeta('title') ? raw(' data-beta-nav') : ''}>${lbl('title', 'Title')}${modBeta('title') ? betaTag('title') : ''}</a></li>` : ''}`;
  const orderNav = acctOn ? staffDealNav({
    dealId, tab: t, view: route.params.v || '', section: fileQuery.get('s') || '', focus: fileQuery.get('focus') || '',
    link, lbl, tip, betaTag,
    titleOn: !!((api.features || {}).title && titleCanRead(u) && modOn('title')),
    policyOn: !!((api.features || {}).policy && fwpCanRead(u) && modOn('policy')),
    wiresOn: !!((api.features || {}).wires && fwpCanRead(u) && modOn('wires')),
    fundingOn, payoffsReach: canReachPayoffs(u), payoffsOn: modOn('payoffs'),
    salesProrations: u.role === 'Sales Person' && !u.isAdmin,   // FF-122b: read-only CLA tools > Prorations for Sales Person only
    postClosingOn: modOn('post-closing'), recordingOn: modOn('e-recording'),
    acctBeta: modBeta('accounting'), titleBeta: modBeta('title'), payoffsBeta: modBeta('payoffs'),
    fundingBeta: modBeta('funding'), wiresBeta: modBeta('wires'), policyBeta: modBeta('policy'),
  }) : '';
  const dealNav = deal && pureBuyer ? html`<li class="nav-sep">This file</li>${link('overview', 'Overview', 'orders')}${tasksNav}${link('inbox', 'Messages', 'inbox')}${link('documents', 'Documents', 'documents')}${link('closing', 'Closing appointment', 'task')}${link('activity', 'Activity', 'activity')}`
    : deal ? html`<li class="nav-sep">This file</li>${fileHead}${(api.features || {}).accounting && acctCanRead(u) && modOn('accounting') ? orderNav : legacyFile}` : '';   // FF-103: Accounting readers get the rearranged file menu. Everyone else keeps the shorter menu.
  // MF-170 (Matt, Dec 16 2026, confirmed "every page in a file, every role"): on a phone, Tasks, the file's messages (Inbox / Messages) and Documents
  // sit at the top of every file page, next to This File, instead of only inside the This File drawer. Same links and names as the file menu.
  // Buyers, sellers, agents who are also a buyer or seller, and Transaction Coordinators use the light shell, whose pill tabs are already at the top.
  // MF-171 (Matt, Dec 16 2026; confirmed "yes, keep the bell"): on a phone the file's unread messages count shows on the top Inbox / Messages button,
  // the same count as the Inbox badge in the This File menu. The This File menu badge and the top bell stay as they are.
  // Follow-up (Dec 22 2026): on hosted data the file has no deal.unread, so the This File menu's Inbox entry shows the empty
  // count slot (cnt('inbox')) that rememberCounts() fills from counts.inbox after the page paints, and again after a conversation
  // is read. The top button showed only deal.unread, so on TEST it never showed a number. When deal.unread is missing or 0 the top
  // button now carries the same count slot, and rememberCounts() fills every inbox slot from the one counts read it already does.
  const quickUnread = deal && Number(deal.unread) > 0 ? Number(deal.unread) : 0;
  const quickLateCount = !!deal && !quickUnread;   // no deal.unread: the number arrives with the menu's count slot
  const quickBtn = (key, href, label, on, badge = 0, lateCount = false) => html`<a class="ghost this-file-quick-btn${on ? ' on' : ''}" href="${href}" data-mf170-quick="${key}"${on ? raw(' aria-current="page"') : ''}>${label}${badge ? html`<span class="nav-badge this-file-quick-badge" data-mf171-inbox-badge aria-label="${badge} new message(s)">${badge}</span>` : lateCount ? html`<span class="nav-badge this-file-quick-badge" data-mf171-inbox-badge data-tab-count="inbox" hidden></span>` : ''}</a>`;
  const quickTasks = fileAgent
    ? quickBtn('tasks', `#/deals/${dealId}/tasks?mine=1`, 'My Tasks', t === 'tasks')
    : quickBtn('tasks', `#/deals/${dealId}/tasks`, pureBuyer ? 'To-do list' : 'Tasks', t === 'tasks' && !mineNav);
  const thisFileQuick = dealNav ? html`<li class="this-file-quick" data-mf170-quick-nav aria-label="Tasks, messages and documents for this file">${quickTasks}${quickBtn('inbox', `#/deals/${dealId}/inbox`, deal && isClient(deal.myRole) ? 'Messages' : 'Inbox', t === 'inbox', quickUnread, quickLateCount)}${quickBtn('documents', `#/deals/${dealId}/documents`, 'Documents', t === 'documents')}</li>` : '';
  const thisFileNav = dealNav ? html`<li class="this-file-tool"><button type="button" class="ghost this-file-toggle" data-this-file-toggle aria-expanded="false" aria-controls="this-file-nav">This File</button></li>${thisFileQuick}<li class="this-file-nav" id="this-file-nav" data-this-file-nav tabindex="-1"><div class="this-file-nav-head"><span>This File</span><button type="button" class="ghost this-file-nav-close" data-this-file-close aria-label="Close This File menu">Close</button></div><ul class="nav nav-pills">${dealNav}</ul></li>` : '';   // JC-MOBILE-1 (John, Nov 23 2026 3:34 PM ET): on a phone the file menu starts behind This File
  // Inside a file the portal menu starts closed for every role. The file name and file tabs stay. The button only shows or hides that menu.
  const fileNav = !!deal;
  const contact = isStaff(u.role) || hrOnly(u) ? '' : html`<li class="nav-item"><a class="nav-link contact-us ${route.page === 'contact-us' ? 'active' : ''}" href="#/contact-us"${tip('Contact Us')}>${lbl('contact-us', 'Contact Us')}</a></li>`;
  // John, Nov 4: the clients' "Your agent" card (buyer -> buyer's agent, seller -> listing agent); empty for staff and agents
  const agents = withContactPhone(agentsLoaded, deal);
  const agentCard = yourAgentHtml(agents);
  const sidebarHead = deal ? html`<a class="logo-home-link" href="#/deals/${deal.id}"><div class="order-heading-left"><span>${deal.fileNumber}</span></div><div class="map-div"><img class="map-pin" src="assets/img/map-icon-new.png" alt=""><p>${deal.street}<br>${deal.city}, ${deal.state}, ${deal.zip}</p></div></a>` : '';
  // John, Nov 4 call: order search in the sidebar (not in the CRM-only workspace or the neutral Home); inside an order non-admins get order-only items
  // Francis Nov 9: HR-only logins (and anyone in the HR workspace) get flat HR links — no More fold and no order search that always comes back empty.
  const sideSearchOn = !deal && ws !== null && ws !== 'crm' && ws !== 'hr' && !hrOnly(u); if (deal) noteRecent(u, deal.id);
  // MF-179 (Matt Landsberg, Dec 22 2026, Gmail 1a29eaf7466c95e0; tracker row 709): on a phone, a buyer or seller file showed the older pill tabs
  // (Overview, To-do list, My Tasks, Messages, ...), while the same login on a file where it is the agent showed the latest top row
  // (This File, My Tasks, Inbox, Documents) from MF-170. Matt's test login is the Listing Agent on MD-26-97677 and the seller on MD-26-97814.
  // Buyers and sellers now get the same top row on a phone, on every page in the file: This File opens their own file pages in the same drawer,
  // next to it To-do list, Messages (with the unread count) and Documents. On a computer the pill tabs stay as they are.
  const clientFileTop = view.clientPage && pureBuyer && dealNav ? html`<div class="main-nav client-file-top" data-mf179-client-top><ul class="nav nav-pills">${thisFileNav}</ul></div><div class="this-file-backdrop" data-this-file-backdrop hidden></div>` : '';
  // CLIENT SHELL (John, Nov 4): the buyer / seller File Overview AND every file tab (To-do list, Messages, Documents, Closing appointment, Activity; the seller's
  // tabs too) use a light shell: white top bar with the CLA logo and a baby-blue rule, pill tabs in the page, no sidebar. Tab pages keep the "Your agent" card.
  if (view.tcPage || view.clientPage) return html`<div class="co-shell" data-client-shell${view.tcPage ? ' data-tc-shell' : ''}>
  <div class="co-top"><a href="#${homeFor(u)}" class="co-logo"><img src="assets/img/login-logo-new.png" alt="CLA Title &amp; Escrow"></a>
    <div class="co-topr"><button type="button" class="ghost" data-file-nav-toggle aria-expanded="false" aria-controls="global-nav">Show portal menu</button><a class="co-home" href="#${homeFor(u)}" data-co-home>${dashLabel(u)}</a>
      <div class="notif-wrap"><button class="bell" data-bell title="${bellNum(unread)} unread notification(s)" aria-label="Notifications"><img src="assets/img/bell_new.png" alt=""><span class="notification-num">${bellNum(unread)}</span></button>
        <div class="notif-dd" hidden><div class="notif-head"><strong>Notifications</strong><button class="linkish" data-readall>Mark all read</button></div><ul class="notif-list"><li class="muted">Loading&hellip;</li></ul></div></div>
      ${voiceMenuOn() ? voiceMenuHtml(voiceDeal(deal)) : ''}${VIEW_AS ? viewAsHtml(u) : ''}<div class="user-menu"><button class="user-btn" data-usermenu>Signed in as <b>${u.firstName} ${u.lastName}</b> ${headerShowsAgentNameOnly(u, deal) ? '' : html`<span class="role-tag" data-role-tag>${deal ? `${deal.myRoleLabel || deal.myRole} on this file` : fileRolesLabel(u.fileLabels || u.fileRoles)}</span>`} &#9662;</button>
        <ul class="user-dd" hidden><li><a href="#/profile">Profile Setting</a></li>${roleSwitchMenu(u)}<li><a href="#/contact-us">Contact Us</a></li>${demoMenu(u)}${sessionStorage.getItem(LOCK_KEY) ? html`<li class="muted" data-locked-note>${VIEW_AS && VIEW_AS.viewing ? `Viewing as this person from ${VIEW_AS.owner.firstName} ${VIEW_AS.owner.lastName}'s admin link` : 'Test link: signed in as this person only'}</li>` : raw('<li><a href="#" data-signout>Logout</a></li>')}</ul></div></div></div>
  <div class="co-wrap"><div id="global-nav" data-global-nav hidden><ul class="nav nav-pills">${core}</ul></div>${clientFileTop}<p class="welcome-title co-sr" data-site-name="CLA Portal Live Test">Welcome ${u.firstName} ${u.lastName} to CLA Portal Live Test</p>${demoBanner()}${gmailAlertBanner(gmailProblem, route)}${view.clientPage && view.clientPage.tab && agentCard ? html`<div class="with-agent co-with-agent" data-with-agent><div id="view">${view.body}</div>${agentCard}</div>` : html`<div id="view">${view.body}</div>`}</div>
  <div class="footer-bar"><span><img src="assets/img/logo-icon.png" alt="" class="foot-logo"> Copyright 2026 C.L.A Title &amp; Escrow | All Rights Reserved.</span><span>Security / Privacy Policy</span></div></div>`;
  const topButtons = runsOrders(u) && (ws === 'portal' || ws === 'everything') ? html`<a class="green-btn" href="#/orders/new">Place Order</a>` : '';
  return html`
  <div class="topbar-main"><div class="topbar-inner">
    <a class="brand" href="#${homeFor(u)}"><img src="assets/img/logo-white.png" alt="CLA Title &amp; Escrow"></a><div class="topbar-tools">${usesWorkspaces(u) ? wsMenu(u, ws, api) : hrOnly(u) ? html`<div class="ws-wrap" data-ws-wrap><span class="ws-btn ws-static"><span class="ws-k">Workspace</span> <strong data-ws-current="hr">HR</strong></span></div>` : ''}${botsMenu(u)}${voiceMenuOn() ? voiceMenuHtml(voiceDeal(deal)) : ''}</div>
    <div class="topbar-right">${crmSearchOn(u, api) && (ws === 'crm' || ws === 'everything') ? raw(HEADER_SEARCH) : ''}${topButtons}
      <div class="notif-wrap"><button class="bell" data-bell title="${bellNum(unread)} unread notification(s)" aria-label="Notifications"><img src="assets/img/bell_new.png" alt=""><span class="notification-num">${bellNum(unread)}</span></button>
        <div class="notif-dd" hidden><div class="notif-head"><strong>Notifications</strong><button class="linkish" data-readall>Mark all read</button></div><ul class="notif-list"><li class="muted">Loading&hellip;</li></ul></div></div>
      ${VIEW_AS ? viewAsHtml(u) : ''}<div class="user-menu"><button class="user-btn" data-usermenu>${u.firstName} ${u.lastName} ${headerShowsAgentNameOnly(u, deal) ? '' : html`<span class="role-tag" data-role-tag>${isOutside(u.role) ? (deal ? `${deal.myRoleLabel || deal.myRole} on this file` : fileRolesLabel(u.fileLabels || u.fileRoles)) : roleLabel(u)}</span>`} &#9662;</button>
        <ul class="user-dd" hidden><li><a href="#/profile">Profile Setting</a></li>${roleSwitchMenu(u)}${demoMenu(u)}${sessionStorage.getItem(LOCK_KEY) ? html`<li class="muted" data-locked-note>${VIEW_AS && VIEW_AS.viewing ? `Viewing as this person from ${VIEW_AS.owner.firstName} ${VIEW_AS.owner.lastName}'s admin link` : 'Test link: signed in as this person only'}</li>` : raw('<li><a href="#" data-signout>Logout</a></li>')}</ul></div>
    </div></div></div>
  <div class="wrapper-main">
    <div class="left-bar">${deal ? orderPin() : sideSearchOn ? mainPin() : ''}<div class="logo">${sidebarHead}</div>${fileNav ? html`<button type="button" class="ghost file-nav-toggle" data-file-nav-toggle aria-expanded="false" aria-controls="global-nav">Show portal menu</button>` : ''}<div class="main-nav"><ul class="nav nav-pills"${fileNav ? raw(' data-order-only-nav') : ''}>${fileNav ? html`<li class="nav-global-wrap" id="global-nav" data-global-nav hidden><ul class="nav nav-pills">${core}${contact}</ul></li>${thisFileNav}` : sideSearchOn && !isStaff(u.role) ? moreWrap(u, html`${core}${contact}`) : html`${core}${contact}`}</ul></div>${fileNav ? html`<div class="this-file-backdrop" data-this-file-backdrop hidden></div>` : ''}</div>
    <div class="right-bar">
      <h1 class="welcome-title" data-site-name="CLA Portal Live Test">Welcome ${u.firstName} ${u.lastName} to CLA Portal Live Test</h1>
      ${deal && isOutside(u.role) && route.page === 'deal' && (route.params.tab || 'overview') !== 'overview' ? html`<a class="file-home-btn" data-file-home href="#/deals/${deal.id}">&lsaquo; File overview</a>` : ''}
      ${view.crumbs ? html`<ol class="breadcrumb"><li><a href="#${homeFor(u)}"><img src="assets/img/bread-home.png" alt="">Home</a></li>${view.crumbs.map(([label, href], i) => html`<li class="${i === view.crumbs.length - 1 ? 'active' : ''}">${href ? html`<a href="${href}">${label}</a>` : label}</li>`)}</ol>` : ''}
      ${demoBanner()}${gmailAlertBanner(gmailProblem, route)}${openTasksBanner(openTasksSummary, route, deal, u)}
      ${deal && !view.noOrderHeader ? orderHeader(deal, u) : ''}${sideSearchOn && route.page === 'dashboard' ? homeSearch() : ''}
      ${betaBanner(route)}
      ${agentCard ? (deal ? html`<div class="with-agent" data-with-agent><div id="view">${view.body}</div>${agentCard}</div>` : html`<div class="with-agent agent-home" data-with-agent data-agent-home data-agent-inline><div id="view">${view.body}</div>${agentCard}</div>`) : html`<div id="view">${view.body}</div>`}
    </div>
    <div class="footer-bar"><span><img src="assets/img/logo-icon.png" alt="" class="foot-logo"> Copyright 2026 C.L.A Title &amp; Escrow | All Rights Reserved.</span><span>Security / Privacy Policy</span></div>
  </div>`;
}

// WORKSPACE DROPDOWN (John, Nov 4): top bar, next to the logo. Admin / Super admin only.
// HR is offered only to people hrVisible() allows (Super admins while Beta; HR managers / employees when Live). A non-admin with HR gets two choices:
// their usual portal (the full menu they always had, id 'everything', labelled 'Portal') and HR.
const wsChoices = (u, api) => (!u.isAdmin ? [{ ...wsById('everything'), label: 'Portal', desc: 'Your usual portal: orders, tasks, documents' + ((api.features || {}).crm && canUseCrm(u) && modOn('crm') ? ', CRM' : '') }, ...(hrVisible(u) ? [wsById('hr')] : [])]
  : WORKSPACES.filter((w) => (w.id !== 'crm' || ((api.features || {}).crm && canUseCrm(u) && modOn('crm'))) && (w.id !== 'hr' || hrVisible(u))));   // no CRM option when the CRM is off
const wsBetaTag = (id) => (id === 'hr' && modBeta('hr') ? html` <span class="beta-badge" data-ws-beta="hr" title="${BETA_LABEL}">Beta</span>` : '');
function botsMenu(u) {
  if (!isFeedbackPilot(u, { demoActive: !!(typeof DEMO_VIEW !== 'undefined' && DEMO_VIEW && DEMO_VIEW.active), viewingAs: !!(typeof VIEW_AS !== 'undefined' && VIEW_AS && VIEW_AS.viewing) })) return '';
  const bots = botRegistry().filter((b) => b.configured);
  return html`<div class="bots-wrap" data-bots-wrap><button type="button" class="ws-btn" data-bots-btn aria-haspopup="menu" aria-expanded="false" aria-label="Bots"><span class="ws-k">Bots</span> <strong data-bots-current>Choose…</strong> &#9662;</button>
    <div class="ws-dd bots-dd" data-bots-dd hidden role="menu">${bots.map((b) => html`<button type="button" class="ws-opt" data-bot-open="${b.id}" role="menuitem"><span class="ws-opt-l">${b.label}</span><small>${b.detail}</small></button>`)}<button type="button" class="ws-opt" data-bots-hide role="menuitem"><span class="ws-opt-l">Hide</span><small>Close the open panel. Open it again from this menu.</small></button></div></div>`;
}
function wireBots() {
  const btn = $('[data-bots-btn]'); const dd = $('[data-bots-dd]'); if (!btn || !dd) return;
  btn.addEventListener('click', (e) => { e.stopPropagation(); dd.hidden = !dd.hidden; btn.setAttribute('aria-expanded', dd.hidden ? 'false' : 'true'); });
  document.addEventListener('click', () => { dd.hidden = true; btn.setAttribute('aria-expanded', 'false'); }, { once: true });
  $$('[data-bot-open]', dd).forEach((el) => el.addEventListener('click', () => { dd.hidden = true; openStaffFeedbackPanel(); }));
  const hide = $('[data-bots-hide]', dd); if (hide) hide.addEventListener('click', () => { dd.hidden = true; hideStaffFeedbackPanel(); });
}
function wsMenu(u, ws, api) {
  const w = wsChoices(u, api).find((x) => x.id === ws) || wsById(ws); const last = lastWs(u);
  return html`<div class="ws-wrap" data-ws-wrap><button class="ws-btn" data-ws-btn aria-haspopup="true" aria-label="Choose a workspace"><span class="ws-k">Workspace</span> <strong data-ws-current="${ws || 'none'}">${w ? w.label : 'Choose…'}</strong> &#9662;</button>
    <div class="ws-dd" data-ws-dd hidden role="menu">${wsChoices(u, api).map((x) => html`<button class="ws-opt ${x.id === ws ? 'on' : ''}" data-ws-pick="${x.id}" role="menuitem"><span class="ws-opt-l">${x.id === ws ? raw('&#10003; ') : ''}${x.label}${wsBetaTag(x.id)}${x.id === last && x.id !== ws ? html` <span class="ws-chip">Last used</span>` : ''}</span><small>${x.desc}</small></button>`)}</div></div>`;
}
// the neutral Home after sign-in: a welcome and the choices, NO CRM or portal data (nothing is even loaded)
function neutralHome(u, api) {
  const last = wsChoices(u, api).find((x) => x.id === lastWs(u)) || null;
  return { title: 'Home', crumbs: [['Home']], body: html`<div class="ws-home" data-ws-home><div class="ws-home-head"><h2 class="page-title">Welcome, ${u.firstName}</h2>
    <p class="muted">Pick a workspace to get started. You can switch any time from the <strong>Workspace</strong> menu at the top.</p>
    ${last ? html`<p><button class="m-btn" data-ws-pick="${last.id}" data-ws-continue>${last.label}</button> <span class="muted small">last used</span></p>` : ''}</div>
    <div class="ws-prompts">${wsChoices(u, api).map((x) => html`<button class="ws-prompt" data-ws-pick="${x.id}"><strong>${x.label}${wsBetaTag(x.id)}</strong><span>${x.desc}</span><em>Open ${x.label} &rarr;</em></button>`)}</div></div>` };
}
// MODULE SWITCHES: an Admin testing a module that is not Live sees this above the page (regular users never reach the page)
function betaBanner(route) {
  const id = routeModule(route); if (!id || !modBeta(id)) return '';
  const m = moduleById(id);
  return html`<div class="beta-banner" data-beta-banner="${id}" role="note"><span class="beta-badge">${BETA_LABEL}</span> <span>${id === 'hr' ? html`<span data-hr-beta-text><strong>HR</strong> isn't live yet, so only Super admins can see it. Turn it live on the <a href="#/modules">Modules</a> page.</span>` : html`<strong>${m.label}</strong> is not Live yet: only ${m.superOnly ? 'Super admins' : 'Admins and Super admins'} can see it.
    Turn it Live on the <a href="#/modules">Modules</a> page.`}</span></div>`;
}

// MF-054 / FF-074: closing date, time and days sit at the bottom of the left-nav button (staff).
// MF-056: the button is Scheduling Details, and each side's chosen date, time and place sit under that.
function closingNavMeta(deal, show) {
  if (!show || !deal) return '';
  const date = fmtDate(deal.closingDate) || 'Not set';
  const stored = String(deal.closingTime || '').trim();
  const fromClock = /^\d{2}:\d{2}/.test(stored) ? stored.slice(0, 5) : '';
  const fromSched = String((deal.scheduledClosing && deal.scheduledClosing.at) || '').match(/T(\d{2}:\d{2})/);
  const time = fromClock || (fromSched ? fromSched[1] : '');
  let days = '';
  if (deal.closingDate) {
    const toGo = Math.round((Date.parse(deal.closingDate + 'T12:00:00') - Date.parse(localDate() + 'T12:00:00')) / 864e5);
    days = toGo < 0 ? '' : (toGo === 0 ? 'today' : `${toGo} day${toGo === 1 ? '' : 's'}`);
  }
  const lines = scheduleNavLines(deal);
  return html`<span class="nav-closing-meta" data-nav-closing><span data-nav-closing-date>${date}</span>${time ? html` <span data-nav-closing-time>${time}</span>` : ''}${days ? html` <span class="muted" data-nav-closing-days>${days}</span>` : ''}${lines.map((line) => html`<br><span data-nav-schedule>${line}</span>`)}</span>`;
}
// REDESIGN (John, Nov 3): the persistent order header on every tab of a file: Order #, progress badge, address, then type / dates / status.
// Same data-order-header / data-progress-badge / .order-no hooks as before (the badge text is exactly the phase name).
function fileCardPeople(deal, user) {
  const d = deal || {};
  // MF-139 (Matt, Dec 11 2026 item 1; John Dec 12: keep the Sales Person): Source shows only on CLA staff logins, never to agents, buyers or sellers.
  const showSource = !!user && !user.accountRole && user.role !== 'Outside user';
  const processor = String(d.processorName || '').trim() || (d.processorId ? 'assigned' : 'not set');
  const sales = (d.salesPersonName && String(d.salesPersonName).trim())
    || ((d.salesPeople || []).map((s) => s && s.name).filter(Boolean).join(', '))
    || 'not set';
  const source = String(d.sourceOfBusinessLabel || '').trim() || 'not set';
  return html`<span data-oh-processor>Processor <strong>${processor}</strong></span><span data-oh-sales>Sales Person <strong>${sales}</strong></span>${showSource ? html`<span data-oh-source>Source <strong>${source}</strong></span>` : ''}`;
}
function orderHeader(deal, user) {
  const ph = phaseOf(deal).badge;
  const price = deal.transactionType === 'Refinance' || deal.purchasePrice == null || deal.purchasePrice === '' ? '' : fmtMoney(deal.purchasePrice);
  const canEdit = fileDateCanEdit(user, { demoLocked: !!(DEMO_VIEW && DEMO_VIEW.active) });
  return html`<div class="order-header" data-order-header>
    <div class="oh-top"><span class="order-no" data-op-order-no data-file-order>Order # ${deal.fileNumber}</span><span class="pill ${ph === 'Closed' ? '' : 'ok'}" data-progress-badge>${ph}</span>${deal.status ? html`<span class="pill${deal.status !== 'Open' ? ' warn' : ''}" data-oh-status data-file-status>${deal.status}</span>` : ''}<span class="oh-people" data-oh-people>${fileCardPeople(deal, user)}</span></div>
    <strong class="oh-address" data-op-address data-file-address>${deal.street}, ${deal.city}, ${deal.state} ${deal.zip}</strong>
    <div class="oh-meta"><span>${deal.transactionType || 'Purchase'}${price ? html` &middot; Purchase <strong data-oh-purchase>${price}</strong>` : ''}${deal.fileTitle ? html` &middot; <strong data-oh-parties>${deal.fileTitle}</strong>` : ''}</span>${deal.openDate ? html`<span>Opened <strong>${fmtDate(deal.openDate)}</strong></span>` : ''}${deal.county ? html`<span>${deal.county} County</span>` : ''}</div>
    ${fileDatesHtml(deal, { canEdit, showDisbursement: showsDisbursementDate(user, deal) })}</div>`;
}

let mattJokeAsked = false;   // JOKE (John, Dec 10 2026): one download per page load
let rendering = 0; let VIEW_AS = null; let DEMO_VIEW = null; let PORTAL_MODE = 'mock'; let demoTimer = null; let VOICE_OK = false; let voiceCheckedFor = '';
let shellDeal = null; let layoutToken = 0;
function voiceMenuOn() { return VOICE_OK && PORTAL_MODE === 'supabase' && !(DEMO_VIEW && DEMO_VIEW.active); }
function voiceDeal(deal) { return deal ? { ...deal, phase: phaseOf(deal).badge } : null; }   // header fields only; voice-file.js picks the allowed ones
function openTasksBanner(summary, route, deal, user) {
  if (!summary || hideBannerOnThisPage(summary, { hash: location.hash || '', dealId: (deal && deal.id) || (route && route.page === 'deal' && route.params.id) || '' })) return '';
  const copy = openTasksBannerCopy(summary, { dealId: (deal && deal.id) || '', user });
  if (!copy) return '';
  return html`<div class="notice warn" data-open-tasks-banner role="status"><span>${copy.message} <a href="${copy.href}" data-open-tasks-complete>${copy.action}</a></span> <button type="button" class="linkish" data-open-tasks-dismiss>Dismiss</button></div>`;
}

function demoBanner() {
  if (!DEMO_VIEW || !DEMO_VIEW.active) return '';
  const who = DEMO_VIEW.targetName || 'a demo user'; const role = DEMO_VIEW.portalRole || DEMO_VIEW.role || '';
  return html`<div class="dev-banner view-as-banner" data-view-as-banner role="status">Viewing as <strong>${who}</strong>${role ? html` (${role})` : ''}. Demo files only. Changes are turned off. <a href="#" data-view-as-stop>Back to my account</a></div>`;
}
function demoMenu(u) {
  return PORTAL_MODE === 'supabase' && u && u.role === 'Super admin' && u.isAdmin && !(DEMO_VIEW && DEMO_VIEW.active)
    ? html`<li><a href="#/demo" data-demo-mode>Demo mode</a></li>` : '';
}
function showRouteLoading(root) {
  if (!root) return;
  root.setAttribute('aria-busy', 'true');
  root.setAttribute('data-route-loading', '1');
  root.removeAttribute('data-content-ready');
  const note = document.createElement('p');
  note.className = 'dev-banner';
  note.setAttribute('data-loading-note', '');
  note.setAttribute('role', 'status');
  note.textContent = 'Loading this page.';
  const view = root.querySelector('#view');
  const host = view || root;
  host.textContent = '';
  host.appendChild(note);
  if (view) { view.setAttribute('aria-busy', 'true'); markOpenFileTab(root); }
}
function showRouteLoadError(root) {
  if (!root) return;
  root.removeAttribute('aria-busy');
  root.removeAttribute('data-route-loading');
  root.removeAttribute('data-content-ready');
  const view = root.querySelector('#view');
  const host = view || root;
  if (view) view.removeAttribute('aria-busy');
  host.textContent = '';
  const note = document.createElement('div');
  note.className = 'dev-banner';
  note.setAttribute('data-route-load-error', '');
  note.setAttribute('role', 'alert');
  note.style.display = 'block';
  note.style.whiteSpace = 'normal';
  const msg = document.createElement('p');
  msg.style.margin = '0 0 8px';
  msg.textContent = "This page didn't load. Check your connection and try again.";
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'm-btn';
  btn.setAttribute('data-route-reload', '');
  btn.textContent = 'Reload';
  btn.addEventListener('click', () => location.reload());
  note.appendChild(msg);
  note.appendChild(btn);
  host.appendChild(note);
}
function markOpenFileTab(root) {
  const route = parse();
  if (!route || route.page !== 'deal' || !route.params || !route.params.id) return;
  const tab = route.params.tab || 'overview';
  const id = route.params.id;
  const q = new URLSearchParams((location.hash || '').split('?')[1] || '');
  const view = q.get('v') || '';
  const sec = q.get('s') || '';
  const focus = q.get('focus') || '';
  const mine = q.get('mine') === '1';
  const books = { ledger: 1, receipts: 1, disbursements: 1, balances: 1, balancing: 1 };
  root.querySelectorAll('a.nav-link').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (href.indexOf('#/deals/' + id) !== 0) return;
    const hq = new URLSearchParams((href.split('?')[1] || '').split('#')[0]);
    const path = href.split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean);
    const linkTab = path[2] || 'overview';
    if (linkTab !== tab) { a.classList.remove('active'); return; }
    if (a.hasAttribute('data-nav-accounting')) { a.classList.toggle('active', !!books[view]); return; }
    if (linkTab === 'tasks') { a.classList.toggle('active', (hq.get('mine') === '1') === mine); return; }
    if (hq.has('focus') || a.hasAttribute('data-nav-earnest')) { a.classList.toggle('active', (hq.get('focus') || '') === focus && (hq.get('v') || '') === view); return; }
    if (hq.has('s')) { a.classList.toggle('active', (hq.get('v') || '') === view && (hq.get('s') || '') === (sec || (view === 'charges' ? 'A' : ''))); return; }
    if (hq.has('v')) { a.classList.toggle('active', (hq.get('v') || '') === view && !sec && !focus); return; }
    if (tab === 'accounting' || tab === 'title' || tab === 'funding' || tab === 'wires' || tab === 'policy') { a.classList.toggle('active', !view); return; }
    a.classList.add('active');
  });
}
function nextPaint() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}
// Round four: run `fn` after the browser has painted the page that is on screen now (two frames, then an idle moment).
function afterPaint(fn) {
  const idle = () => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => fn(), { timeout: 1500 }) : setTimeout(fn, 250));
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(idle));
  else setTimeout(idle, 0);
}
// Round seven: run `fn` two frames after the page is on screen (no idle wait).
function afterFrames(fn) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => fn()));
  else setTimeout(fn, 0);
}
// countsSeq: only the newest count read writes the badges, so a slower read started before a thread was marked read cannot put the old number back.
let countsSeq = 0;
function rememberCounts(api, dealId, userId, token, { light = false } = {}) {
  // Round five: on one task page the badges use the counts-only read (no people / entities / sales / source reads, no second copy of the file header).
  const read = (light && api.readTabCounts) || api.readOverview || api.getOrderOverview;
  if (!read || !dealId || !userId) return;
  const seq = ++countsSeq;
  Promise.resolve().then(() => read.call(api, dealId)).then(async (overview) => {
    if (token !== rendering || seq !== countsSeq) return;
    const root = $('#app');
    if (!root || root.getAttribute('data-route-user') !== userId || root.getAttribute('data-route-deal') !== dealId) return;
    const counts = (overview && overview.counts) || {};
    ['tasks', 'inbox', 'documents', 'activity'].forEach((tab) => {
      // MF-171 follow-up: every slot for the tab, so the phone's top Inbox button gets the same number as the This File menu's Inbox entry.
      root.querySelectorAll('[data-tab-count="' + tab + '"]').forEach((slot) => {
        const n = counts[tab];
        if (n == null || (tab === 'inbox' && !(Number(n) > 0))) { slot.hidden = true; slot.textContent = ''; return; }
        slot.hidden = false;
        slot.textContent = String(n);
      });
    });
    const routeNow = parse();
    const onEmail = routeNow.page === 'deal' && routeNow.params && routeNow.params.id === dealId && routeNow.params.tab === 'email';
    let emailN = counts.email;
    if (onEmail && api.fileEmailUnreadCount) {
      try { emailN = await api.fileEmailUnreadCount(dealId); } catch (e) { emailN = 0; }
    }
    if (token !== rendering) return;
    const still = $('#app');
    if (!still || still.getAttribute('data-route-user') !== userId || still.getAttribute('data-route-deal') !== dealId) return;
    const emailSlot = still.querySelector('[data-tab-count="email"]');
    if (emailSlot) {
      if (!(Number(emailN) > 0)) { emailSlot.hidden = true; emailSlot.textContent = ''; }
      else { emailSlot.hidden = false; emailSlot.textContent = String(emailN); }
    }
  }).catch(() => {});
}
// FF-070 (Janine, Nov 12): opening a conversation marks it read; recount the file's tab badges straight away (fresh reads, not the ones from before the mark).
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('cla:thread-read', (e) => {
  const dealId = e && e.detail && e.detail.dealId; const root = $('#app');
  if (!dealId || !root || root.getAttribute('data-route-deal') !== dealId) return;
  getAdapter().then((api) => { if (typeof api.dropFileReads === 'function') api.dropFileReads(); rememberCounts(api, dealId, root.getAttribute('data-route-user'), rendering);
    // MF-155 (Matt, Dec 14 2026; confirmed "both"): opening the conversation cleared its bell notifications; repaint the bell number now
    const who = root.getAttribute('data-route-user'); const w = typeof api.writeSerial === 'function' ? api.writeSerial() : null;
    if (who && typeof api.notificationCount === 'function') api.notificationCount().then((n) => { const now = $('#app'); if (!now || now.getAttribute('data-route-user') !== who) return; bellKnown = keepBellCount(who, n, w); paintNotificationBadge(document, n); }).catch(() => {});
  }).catch(() => {});
});
let bellKnown = keepBellCount('', 0, null); let liveCountW = null;   // the last bell count drawn for this person (tab speed: later pages draw with it, then repaint)
let pageUnmount = null;
// Boot speed (Dec 3 2026): a tab switch reuses the person confirmed for this tab and checks again in the background. When that
// check finds a sign-out or another person, or a changed role or profile, the page is drawn again with the full check.
let identityWatched = null;
function watchIdentity(api) {
  if (identityWatched === api || !api || typeof api.watchIdentity !== 'function') return;
  identityWatched = api;
  api.watchIdentity((reason) => {
    if (reason === 'profile' && typeof window.claDirty === 'function' && window.claDirty()) return;   // keep what is being typed; the next page has the new profile
    render();
  });
}
export async function render() {
  const my = ++rendering;
  if (pageUnmount) { const stop = pageUnmount; pageUnmount = null; try { stop(); } catch (e) { /* the previous page already left */ } }
  applyTheme(); const root = $('#app'); showRouteLoading(root); await nextPaint(); if (my !== rendering) return;
  try {
  const api = await getAdapter(); const route = parse(); closeModal();
  PORTAL_MODE = api.mode || 'mock';
  const authAt = api.authGeneration ? api.authGeneration() : null;
  const replaced = () => my !== rendering;
  const personMoved = () => authAt != null && api.authGeneration && api.authGeneration() !== authAt;
  const keepCurrent = () => {
    if (replaced()) return false;
    if (personMoved()) { render(); return false; }
    return true;
  };
  const fileHint = route.page === 'deal' ? { dealId: route.params.id, tab: route.params.tab || 'overview', sub: route.params.sub || '', gated: !!routeModule(route) } : null;
  const navHint = fileHint || (route.page === 'orders/new' ? { warm: 'place-order' } : null);   // Speed (Dec 8 2026): Place Order's people directory starts with the route
  const tabFlight = fileHint && !fileHint.gated ? prefetchDealTab(fileHint.tab, route.params.sub) : null;
  if (tabFlight) tabFlight.catch(() => {});
  watchIdentity(api);
  // Boot speed (Dec 3 2026): fetch this route's page script while the sign-in check runs, instead of after it. Only the script is
  // fetched; it renders nothing, and the same checks below still decide whether it is shown. A flagged-off page is never fetched.
  const pageFlag = FLAGGED[route.page];
  const earlyPage = pages[route.page] && route.page !== 'login' && !(pageFlag && !(api.features || {})[pageFlag]) ? pages[route.page]() : null;
  if (earlyPage) earlyPage.catch(() => {});   // the same load is awaited below (one try, one error), never started twice
  let navStart = null;
  let u = null;
  if (api.beginNavigation) {
    navStart = api.beginNavigation(navHint);
    const started = await navStart;
    if (my !== rendering) return;
    u = started && started.user || null;
    DEMO_VIEW = started ? await started.demo : null;
    if (my !== rendering) return;
  } else {
    u = await api.getSession();
    if (my !== rendering) return;
    DEMO_VIEW = (u && api.demoViewStatus) ? await api.demoViewStatus().then((d) => d || null).catch(() => null) : null;
    if (my !== rendering) return;
  }
  if (u && DEMO_VIEW && DEMO_VIEW.active) {
    if (api.beginNavigation) { const again = await api.beginNavigation(navHint); if (my !== rendering) return; u = again && again.user || null; navStart = Promise.resolve(again); }
    else { u = await api.getSession(); if (my !== rendering) return; }
  }
  // TWO-STEP LOGIN (MFA-1, John Dec 14 2026): a sign-in that owes its Google Authenticator code (or must set it up, once an admin requires it
  // for staff) sees only this screen. The database refuses the same people anyway; this screen is how they get through.
  // Password reset (Grok's rule 27 review, Dec 15): the reset link lands on the public login page, but someone with two-step login on
  // must enter the code first. Supabase refuses a new password until the sign-in is at the code level (aal2).
  const resetting = api.mode === 'supabase' && (() => { try { return sessionStorage.getItem('cla-portal-recovery') === '1'; } catch (e) { return false; } })();
  if (api.twoStepGate && (!PUBLIC.has(route.page) || (resetting && route.page === 'login'))) {
    let gate = null; try { gate = await api.twoStepGate(); } catch (e) { gate = null; }
    if (my !== rendering) return;
    if (gate) {
      const tsp = await import('./pages/two-step.js?v=202612151830'); if (my !== rendering) return;
      syncFeedback(null); stopVoiceNow(); stopNotificationLive();
      root.innerHTML = toText(tsp.gateHtml(gate));
      tsp.mountGate(root, api, gate, { done: () => { location.reload(); }, signOut: async () => { try { sessionStorage.removeItem('cla-portal-recovery'); } catch (e) { /* ignore */ } await api.signOut(); location.hash = '#/login'; location.reload(); } });
      return;
    }
  }
  // LOCKED LOGIN LINK (John, Nov 4): ?as=<token> signs in as that one fake user and locks this tab to them (data/locked-links.js)
  const asTok = new URLSearchParams(location.search).get('as');
  if (api.mode === 'supabase') {
    try { sessionStorage.removeItem(LOCK_KEY); localStorage.removeItem('cla-portal-new:data:v30'); } catch (e) { /* supabase mode never keeps a mock session or fixture */ }
    if (asTok != null) history.replaceState(null, '', location.pathname + location.hash);
  }
  if (u && u.unprovisioned && api.mode === 'supabase') {
    syncFeedback(null); stopVoiceNow(); stopNotificationLive();
    root.innerHTML = toText(html`<div class="login-page" data-unprovisioned><div class="login-card"><h2 data-site-name="CLA Portal Live Test">CLA Portal Live Test</h2><p class="dev-banner" data-test-environment>TEST ENVIRONMENT</p><p>This login is not provisioned. An administrator assigns the role. Registration is closed, and this screen does not create an account.</p><p><a href="#" data-signout>Sign out</a></p></div></div>`);
    const out = root.querySelector('[data-signout]'); if (out) out.addEventListener('click', async (e) => { e.preventDefault(); await api.signOut(); location.hash = '#/login'; location.reload(); });
    return;
  }
  if (asTok != null && api.mode !== 'supabase') { const lk = lockForToken(asTok); let okLink = false;
    if (lk) { try { await api.pickPerson(lk.user); sessionStorage.setItem(LOCK_KEY, JSON.stringify(lk)); okLink = true; } catch (e) { okLink = false; } }
    if (!okLink) { sessionStorage.removeItem(LOCK_KEY); try { await api.signOut(); } catch (e) { /* none */ } syncFeedback(null); stopVoiceNow(); stopNotificationLive(); root.innerHTML = toText(html`<div class="box-title" data-bad-link><h2>This test link is not valid</h2></div><p>Ask for a new link.</p>`); return; }
    let land = safeLanding(new URLSearchParams(location.search).get('file')); if (land) { try { await api.getDeal(land); } catch (e) { land = null; } }   // landing only, never wider access
    const qs = new URLSearchParams(location.search); const sec = qs.get('section') ? sectionHash(qs.get('section'), qs.get('file')) : null;   // section links pick the first page only
    if (typeof clearSessionWs === 'function') clearSessionWs();
    if (replaced()) return;
    history.replaceState(null, '', location.pathname + (sec || (land ? `#/deals/${land}` : (location.hash || '#/dashboard')))); return render(); }   // re-render on the landing route (replaceState fires no hashchange)
  const lock = api.mode === 'supabase' ? null : readLock(sessionStorage); VIEW_AS = null;
  // VIEW AS (Super admin locked link only, John Nov 4): the owner of the link decides; a stored viewAs on anyone else's lock is dropped
  if (lock && api.mode !== 'supabase') { let people = []; try { people = await api.listDevUsers(); } catch (e) { people = []; }
    const owner = people.find((x) => x.id === lock.user);
    if (lock.viewAs && !canViewAs(owner)) { delete lock.viewAs; sessionStorage.setItem(LOCK_KEY, JSON.stringify(lock)); }
    if (canViewAs(owner)) VIEW_AS = { owner, people, viewing: lock.viewAs || null }; }
  const lockedId = lock ? effectiveLockUser(lock, VIEW_AS ? VIEW_AS.owner : null) : null;
  if (lockedId && (!u || u.id !== lockedId)) { try { await api.pickPerson(lockedId); } catch (e) { /* removed user */ } u = await api.getSession();
    if (my !== rendering) return;
    if (!u || u.id !== lockedId) { root.innerHTML = toText(html`<div class="box-title" data-bad-link><h2>This test link is no longer valid</h2></div>`); return; } }
  if (replaced()) return;
  if (u) u = applyActing(u);   // MF-114: a login that is an agent on some files and a buyer or seller on others sees one type at a time (screen only)
  if (!u && !PUBLIC.has(route.page)) { syncFeedback(null); stopVoiceNow(); stopNotificationLive(); if (route.page === 'deal') { try { sessionStorage.setItem(RETURN_KEY, location.hash); } catch (e) { /* the next signed-in render stays on home */ } } location.hash = '#/login'; return; }   // invite deep link: back to the order after sign-in
  const recovery = api.mode === 'supabase' && sessionStorage.getItem('cla-portal-recovery') === '1';
  if (recovery && route.page !== 'login') { location.hash = '#/login'; return; }
  if (u && route.page === 'login' && !recovery) { const back = savedFileReturn(); const dest = back || (await agentAfterLoginHash(api, u, '')) || ('#' + homeFor(u)); location.hash = dest; return; }
  if (u && hrOnly(u) && route.page === 'dashboard') { location.hash = '#/hr'; return; }   // HR-only login: HR is home
  if (u && isClientOnlyUser(u) && route.page === 'dashboard') { location.replace('#/orders'); return; }   // live40 (John, Nov 5): clients land on Open Orders, no My files page   // HR-only login: HR is home
  if (route.page === 'templates') { const moved = legacyTemplatesHash(location.hash); if (moved) { location.replace(moved); return; } }   // old Task Templates links, including ?tab=switches and ?tab=admin
  if (my !== rendering) return;
  const stamp = u ? { id: u.id, role: u.role || '', demo: !!u.isDemo } : null;
  const modP = navStart
    ? navStart.then((s) => (s && s.mods) || ((u && api.getModuleAccess) ? api.getModuleAccess().then((m) => m || {}).catch(() => ({})) : {}))
    : ((u && api.getModuleAccess) ? api.getModuleAccess().then((m) => m || {}).catch(() => ({})) : Promise.resolve({}));
  const hrP = navStart ? navStart.then((s) => (s && s.hr) || {}).catch(() => ({})) : Promise.resolve(null);
  let voiceP = Promise.resolve();
  // Reload speed (Dec 3 2026): this check (an edge function, two round trips) no longer holds the page reads. It only decides the
  // voice menu in the shell, so the shell still waits for it (layoutReady below). A new person starts with no menu until their own answer.
  if (api.mode === 'supabase' && canRequestVoice(u) && !(DEMO_VIEW && DEMO_VIEW.active) && api.requestVoicePass) {
    if (voiceCheckedFor !== u.id) { const vid = u.id; voiceCheckedFor = vid; VOICE_OK = false; voiceP = api.requestVoicePass('check').then((chk) => { if (voiceCheckedFor === vid) VOICE_OK = !!(chk.ok && chk.data && chk.data.allowed === true); }).catch(() => { if (voiceCheckedFor === vid) VOICE_OK = false; }); }
  } else { VOICE_OK = false; if (!u) voiceCheckedFor = ''; }
  const earlyMod = u ? routeModule(route) : null;
  const earlyFile = !!(u && route.page === 'deal' && !earlyMod && routeAllowed(u, route, { locked: !!lockedId, demo: DEMO_VIEW }));
  const unreadW = typeof api.writeSerial === 'function' ? api.writeSerial() : null;
  const unreadP = u && api.notificationCount ? api.notificationCount().catch(() => 0) : Promise.resolve(0);
  // Tab speed (Dec 3 2026): an outside user's "your agent" card is read with the bell count, not after the page has drawn.
  const agentsP = u && isOutside(u.role) && api.listMyAgents ? api.listMyAgents(route.page === 'deal' && route.params.id ? { dealId: route.params.id } : {}).catch(() => []) : undefined;
  // Boot speed: the Gmail banner check (cached 2 min) starts with the bell count; the shell below reuses the same answer.
  if (u && api.mode === 'supabase' && !PUBLIC.has(route.page) && route.page !== 'profile' && gmailAlertApplies(u, { outside: isOutside(u.role), demo: !!(DEMO_VIEW && DEMO_VIEW.active) })) loadGmailProblem(api, u).catch(() => null);
  if (earlyFile) {
    const id = route.params.id; const tab = route.params.tab || 'overview';
    // Francis, Nov 9: Contacts needs participants; shell would paint an empty Contacts tab.
    const staffShell = tab !== 'overview' && tab !== 'contacts' && api.readFileShell && u.role !== 'Outside user';
    if (staffShell) {
      // Speed (Dec 8 2026, round four): one task page (tasks/<id>) reads only that task; the whole task list is for the Tasks tab.
      // Round five: the file header IS read by that page (deal.js, one shared read), so it starts here with the route, not after the page's script files have loaded.
      const oneTask = tab === 'tasks' && !!route.params.sub;
      api.readFileShell(id).catch(() => null);
      if (tab === 'tasks' && !oneTask && api.listTasks) api.listTasks(id).catch(() => null);
      // Documents speed: the Documents tab reads one page at a time; warm the first page, not every row.
      if (tab === 'documents' && api.listDocumentsPage) api.listDocumentsPage(id, { userId: u.id, limit: 100 }).catch(() => null);
      else if (tab === 'documents' && api.listDocuments) api.listDocuments(id).catch(() => null);
    } else if (tab === 'tasks' && route.params.sub && api.readFileShell) {
      // Round four: an outside user on one task page gets the file header (shell), as staff does. The full file read (people, entities, sales,
      // source, contact types) was read here and again by the page, and the task page only needs the header and the task's own parties.
      api.readFileShell(id).catch(() => null);
    } else if (api.readDeal) {
      api.readDeal(id).catch(() => null);
      if (tab === 'overview' && api.readOverview) api.readOverview(id).catch(() => null);
    }
  }
  // Dashboard reload speed (Dec 4 2026): the Admin overview's reads (counts, teams, newest user changes, open files) start now, with the page script,
  // not after the module-switch and HR checks. Only for an Admin's own portal view of the dashboard (the same cases the page below draws). The adapter
  // shares them with the page for this navigation only, keyed to the signed-in person and View-as state; any change of either reads again.
  if (u && route.page === 'dashboard' && u.isAdmin && api.readAdminOverview && api.readAdminDashboard && !hrOnly(u) && !isClientOnlyUser(u)) {
    const dashWs = currentWs(u);
    // A saved HR workspace may send this person to HR once the role answer arrives. Starting the overview now would be a read the page never draws.
    let hrPick = false;
    try { hrPick = sessionStorage.getItem('cla-portal-new:ws:' + u.id) === 'hr' || (typeof window !== 'undefined' && window.CLA_WS_DEFAULT === 'hr'); } catch (e) { hrPick = false; }
    if (!hrPick && (dashWs === 'everything' || dashWs === 'portal') && routeAllowed(u, route, { locked: !!lockedId, demo: DEMO_VIEW })) { api.readAdminOverview().catch(() => {}); api.readAdminDashboard().catch(() => {}); }
  }
  const mods = await modP;
  if (replaced()) return;
  if (u && api.getModuleAccess && authAt == null) {
    let now = null;
    try { now = await api.getSession(); } catch (e) { now = null; }
    if (!keepCurrent()) return;
    if (!now || now.id !== stamp.id || (now.role || '') !== stamp.role || !!now.isDemo !== stamp.demo) return render();
  }
  if (!keepCurrent()) return;
  setModuleMap(mods);   // module switches for the person now signed in, after view-as and the locked link
  const tasksAllowed = !!(u && route.page === 'tasks' && modOn('tasks') && routeAllowed(u, route, { locked: !!lockedId, demo: DEMO_VIEW }) && api.listAllTasks);
  if (tasksAllowed) api.listAllTasks({ fileStatus: 'All' }).catch(() => {});
  if (u && u.isAdmin && route.page === 'task-grid' && modOn('task-grid') && routeAllowed(u, route, { locked: !!lockedId, demo: DEMO_VIEW }) && api.getTaskGrid) {
    const asked = new URLSearchParams((location.hash.split('?')[1]) || '').get('s');
    const fs = ['Open', 'On Hold', 'Closed', 'All'].includes(asked) ? asked : 'Open';
    api.getTaskGrid({ fileStatus: fs }).catch(() => {});
  }
  if (u && u.isAdmin && route.page === 'tasks' && modOn('task-grid') && pages['task-grid']) pages['task-grid']().catch(() => {});
  // HR role fields (hrRole, hrEmployeeId, hrHasReports) are for the shell, and for an HR page or an HR workspace pick.
  // The page's own read starts while that answer is still in flight, unless the redirect or the permission check needs it.
  // A cold load, a reload, and an expired held sign-in all take this path. A still-valid held sign-in already has the fields, so the wait is instant.
  let hrMerged = false;
  const applyHr = async () => {
    if (hrMerged) return;
    hrMerged = true;
    const extra = await hrP;
    if (extra && u) u = { ...u, ...extra };
  };
  const wsStored = () => { if (!u || !u.id) return ''; try { return sessionStorage.getItem('cla-portal-new:ws:' + u.id) || ''; } catch (e) { return ''; } };
  const defaultWs = typeof window !== 'undefined' ? window.CLA_WS_DEFAULT : '';
  const hrDecides = !!(u && (route.page === 'hr' || wsStored() === 'hr' || defaultWs === 'hr' || (u.isAdmin && route.page === 'dashboard' && !wsStored() && !defaultWs)));
  if (hrDecides) { await applyHr(); if (replaced()) return; }
  if (!keepCurrent()) return;
  const layoutReady = (person, ...rest) => applyHr().then(() => voiceP).then(() => layout((person && u && person.id === u.id) ? u : person, ...rest));   // the shell waits for the HR role fields and the voice menu; the page read does not
  const voiceBlocked = route.page === 'voice-demo' && !voiceRouteOk(u, { locked: !!lockedId, demo: DEMO_VIEW, mode: api.mode });
  const settle = () => {
    if (my !== rendering) return;
    root.removeAttribute('aria-busy');
    root.removeAttribute('data-route-loading');
    root.removeAttribute('data-content-ready');
    const tab = route.page === 'deal' ? (route.params.tab || 'overview') : '';
    const view = root.querySelector('#view') || root;
    const failed = !!(view.querySelector('.err-text, [data-route-refused]'));
    const genNow = api.authGeneration ? api.authGeneration() : null;
    const samePerson = !!u && !!u.id && (authAt == null || genNow === authAt);
    const text = view.textContent || '';
    const drew = tab === 'tasks' ? text.includes('All Tasks') : tab === 'documents' ? text.includes('Documents & Files') : false;
    const allTasksReady = route.page === 'tasks' && view.querySelector('[data-all-tasks-ready]');
    const gridReady = route.page === 'task-grid' && view.querySelector('[data-task-grid-ready]');
    if (!failed && samePerson && allTasksReady) root.setAttribute('data-content-ready', 'all-tasks');
    else if (!failed && samePerson && gridReady) root.setAttribute('data-content-ready', 'task-grid');
    else if (!failed && samePerson && drew && (tab === 'tasks' || tab === 'documents')) root.setAttribute('data-content-ready', tab);
    if (u && u.id) root.setAttribute('data-route-user', u.id); else root.removeAttribute('data-route-user');
    root.classList.toggle('outside-compact', !!(u && isOutside(u.role)));   // MF-165: agents (and other outside users) get the shorter phone header
    if (u && route.page === 'deal') {
      root.setAttribute('data-route-deal', route.params.id);
      // Round four: on one task page the file-wide tab counts (overview: tasks, documents, threads, emails, the full file) wait until the task form
      // has been painted, so they no longer compete with the form's own reads.
      if ((route.params.tab || '') === 'tasks' && route.params.sub) { const did = route.params.id, uid = u.id; afterPaint(() => { if (my === rendering) rememberCounts(api, did, uid, my, { light: true }); }); }
      else rememberCounts(api, route.params.id, u.id, my);
    } else root.removeAttribute('data-route-deal');
    // round seven: the script files are asked for two frames after the page paints (the address list only; nothing runs), so a click soon after a reload finds them on the way;
    // the page's code itself is loaded at the idle moment as before.
    // round nine: a task's form code (about 11 files, two import levels deep) is asked for flat once a file page has painted (addresses only; nothing runs),
    // so the first task open does not wait on two import levels after its reads (which now start together) have answered
    if (u && route.page === 'deal' && !(route.params.tab === 'tasks' && route.params.sub)) afterFrames(() => { try { if (window.claPreload) window.claPreload('deal/task'); } catch (e) { /* the task page loads its own files */ } });
    if (u && runsOrders(u) && route.page !== 'orders/new') { placeOrderCtx = { api, user: u }; warmLayoutSoon(); }
    if (u && runsOrders(u) && !placeOrderModules && route.page !== 'orders/new') { afterFrames(() => { try { if (window.claPreload) window.claPreload('orders/new'); } catch (e) { /* the idle load below asks again */ } }); afterPaint(warmPlaceOrderModules); }   // round five: Place Order's script files, once, after this page has painted
    // JOKE (John, Dec 10 2026): a one-time cartoon broken-screen joke for Matt Landsberg, TEST and local dev only. Everyone else pays only
    // these string compares; the joke file is downloaded only when the signed-in person is Matt and this browser has not seen it.
    if (u && u.id && ['test' + 'portal.clatitle.com', 'localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {   // host is split ('test' + 'portal…') so the existing scheduling pin (app.js must not name the TEST host) holds
      const jokeId = String(u.authId || u.id); const jokeEmail = String((u.authId ? u.authEmail : u.email) || '').trim().toLowerCase();
      if (jokeId === 'd02722a1-582b-42c0-b3d1-28d25adb758d' || jokeEmail === 'mlandsberg@clatitle.com') {
        let jokeSeen = 'unavailable'; try { jokeSeen = localStorage.getItem('cla-portal:matt-joke-broken-screen:' + jokeId); } catch (e) { /* blocked storage: skip */ }
        if (!jokeSeen && !mattJokeAsked) { mattJokeAsked = true; import('./matt-joke-screen.js?v=202612291500').then((m) => m.showMattJokeOverlay({ user: u })).catch(() => { /* a joke never breaks the page */ }); }
      }
    }
  };
  if (voiceBlocked || !routeAllowed(u, route, { locked: !!lockedId, demo: DEMO_VIEW })) {   // not part of this user's portal: refused for menu AND typed URLs
    if (!u) { location.hash = '#/login'; return; }
    const setup = route.page === 'templates' || route.page === 'admin/templates' || route.page === 'admin/email-templates' || route.page === 'task-grid' || route.page === 'task-builder';
    const refused = setup ? 'You are not authorized to open this page.' : route.page === 'crm' ? 'The CRM is for CLA staff only.' : route.page === 'hr' ? 'HR is not available for your account. You are still in your own portal.' : 'That section is not available for your account. You are still in your own portal.';
    const refusedShell = await layoutReady(u, { body: html`<div class="box-title" data-route-refused><h2>${setup ? 'Not authorized' : 'Not available'}</h2></div><p data-refused-msg>${refused}</p>` }, route, hrOnly(u) ? 'hr' : 'everything');
    if (my !== rendering) return; root.innerHTML = toText(refusedShell); wireChrome(u); settle(); return; }
  let ws = u ? currentWs(u) : 'everything';
  if (u && usesWorkspaces(u)) { const rw = routeWs(route);   // deep link: auto-switch to that link's workspace
    if (rw === 'hr') { if (ws !== 'hr' && hrVisible(u)) { setWs(u, 'hr'); ws = 'hr'; } }   // HR is not part of Everything: an HR link always opens HR
    else if (rw && ws !== 'everything' && ws !== rw) { const t = u.isAdmin ? rw : 'everything'; setWs(u, t); ws = t; }   // a non-admin leaving HR goes back to their usual portal
    if (route.page === 'dashboard' && ws && ws !== 'portal' && ws !== 'everything') { location.hash = '#' + wsById(ws).home; return; }
    if (route.page === 'dashboard' && ws === null) { const v = neutralHome(u, api); if (my !== rendering) return; const homeShell = await layoutReady(u, v, route, ws); if (my !== rendering) return; root.innerHTML = toText(homeShell); wireChrome(u); document.title = 'Home | CLA Portal Live Test'; settle(); return; } }
  const modId = u ? routeModule(route) : null;
  const loader = (FLAGGED[route.page] && !(api.features || {})[FLAGGED[route.page]]) || (route.page === 'deal' && route.params.tab === 'accounting' && !(api.features || {}).accounting) || (modId && !modOn(modId)) ? null : pages[route.page];   // a module that is not Live (beta): Page not found for everyone but Admins   // Accounting tab: Page not found when the flag is off
  if (!loader) { const missingShell = await layoutReady(u, { body: html`<div class="box-title"><h2>Page not found</h2></div><p>That page does not exist.</p>` }, route, ws); if (my !== rendering) return; root.innerHTML = toText(missingShell); wireChrome(u); settle(); return; }
  const mod = await (earlyPage && loader === pages[route.page] ? earlyPage : loader()); let view;
  try { view = await mod.render({ api, user: u, params: route.params, refresh: render, go }); }
  catch (e) {
    if (!keepCurrent()) return;
    view = { crumbs: [['Not available']], body: html`<div class="box-title"><h2>Not available</h2></div><p class="err-text">${e.message}</p><p><a class="back-btn" href="#${homeFor(u)}">Back</a></p>` };
    // MF-188: a file link opened under an account that is not on the file. Say who is signed in and offer to switch; access is unchanged.
    if (u && route.page === 'deal' && e && (e.fileUnavailable || e.message === 'This file is not available for the account you are signed in with.' || (api.mode !== 'supabase' && e.message === 'Order not found.'))) view = fileUnavailableView(u);
  }
  if (!keepCurrent()) return;
  // A used invite (and an email that already has a login) leaves for Sign in before this screen is drawn.
  if (view && view.redirect) {
    const path = String(view.redirect);
    if (location.hash !== '#' + path) go(path);
    return;
  }
  if (PUBLIC.has(route.page)) { stopVoiceNow(); if (!u) stopNotificationLive(); root.innerHTML = toText(view.body); syncFeedback(u); }
  else { let shell; try { shell = await layoutReady(u, view, route, ws, { unread: unreadP, unreadW, agents: agentsP }); } catch (e) { if (replaced()) return; if (personMoved()) return render(); if (/sign in/i.test(e.message || '')) { stopVoiceNow(); location.hash = '#/login'; return; } throw e; }   // session ended mid-render
    if (!keepCurrent()) return;
    root.innerHTML = toText(shell); wireChrome(u); mountFileDates(root, { api, deal: shellDeal, refresh: render }); }
  settle();
  document.title = (view.title ? view.title + ' | ' : '') + 'CLA Portal Live Test';
  if (view.mount) view.mount($('#view') || root, { api, user: u, refresh: render, go });
  if (my !== rendering) { if (view.unmount) view.unmount(); return; }
  pageUnmount = view.unmount || null;
  } catch {
    if (my !== rendering) return;
    showRouteLoadError(root);
  }
}
// Nov 3 (b), Zoho video 7: CRM global search in the header (CLA staff with the CRM only; the module loads only then)
const HEADER_SEARCH = `<div class="crm-global-search" data-global-search-wrap style="position:relative;display:inline-block;margin-right:10px"><input type="search" data-global-search placeholder="Search CRM (name, email, phone)" aria-label="Search the CRM" autocomplete="off" maxlength="100"><div data-global-search-dd hidden style="position:absolute;right:0;top:100%;z-index:50;background:#fff;color:#222;min-width:420px;max-height:70vh;overflow:auto;border:1px solid #ccc;padding:6px;text-align:left"></div></div><span data-crm-create-slot></span>`;
const crmSearchOn = (u, api) => !!(u && (api.features || {}).crm && canUseCrm(u) && modOn('crm'));
// VIEW AS dropdown (Super admin locked link only): every active fake user; picking the owner goes back to them
function viewAsHtml(u) {
  const o = VIEW_AS.owner; const label = (x) => `${x.firstName} ${x.lastName} \u2014 ${isOutside(x.role) ? accountTypeLabel(x) : x.role}`;
  return html`<label class="view-as" data-view-as-wrap title="Super admin only: view the portal as another fake user"><span class="small">View as</span>
    <select data-view-as aria-label="View as"><option value="${o.id}"${u.id === o.id ? ' selected' : ''}>${o.firstName} ${o.lastName} (you, Super admin)</option>${VIEW_AS.people.filter((x) => x.id !== o.id).map((x) => html`<option value="${x.id}"${u.id === x.id ? ' selected' : ''}>${label(x)}</option>`)}</select></label>`;
}
function wireViewAs() {
  const sel = $('[data-view-as]'); if (!sel || !VIEW_AS) return;
  sel.addEventListener('change', async () => { stopVoiceNow(); const lock = readLock(sessionStorage); if (!lock || !VIEW_AS) return; const id = sel.value;
    if (id === lock.user) delete lock.viewAs; else lock.viewAs = id;
    sessionStorage.setItem(LOCK_KEY, JSON.stringify(lock)); const api = await getAdapter(); await api.pickPerson(id); clearSessionWs();
    if (location.hash === '#/dashboard') render(); else location.hash = '#/dashboard'; });
}
function wireFileNav() {
  const btn = $('[data-file-nav-toggle]'); const box = $('[data-global-nav]'); if (!btn || !box) return;
  const apply = (open) => { box.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.textContent = open ? 'Hide portal menu' : 'Show portal menu'; };
  apply(false);
  btn.addEventListener('click', (e) => { e.preventDefault(); apply(box.hidden); });
  wireFileFolds();
}
function wireThisFileNav() {
  const btn = $('[data-this-file-toggle]'); const panel = $('[data-this-file-nav]'); const back = $('[data-this-file-backdrop]'); const closeBtn = $('[data-this-file-close]');
  if (!btn || !panel) return;
  const setOpen = (open) => {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.classList.toggle('is-open', open);
    if (back) back.hidden = !open;
    document.body.classList.toggle('this-file-nav-open', open);
    if (open) { if (closeBtn) closeBtn.focus(); else panel.focus(); }
    else btn.focus();
  };
  setOpen(false);
  btn.addEventListener('click', (e) => { e.preventDefault(); setOpen(btn.getAttribute('aria-expanded') !== 'true'); });
  if (closeBtn) closeBtn.addEventListener('click', (e) => { e.preventDefault(); setOpen(false); });
  if (back) back.addEventListener('click', () => setOpen(false));
  panel.addEventListener('click', (e) => { if (e.target.closest('a.nav-link')) setOpen(false); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } });
}
function syncFeedback(person) {
  syncStaffFeedbackWidget({ user: person || null, demoActive: !!(DEMO_VIEW && DEMO_VIEW.active), viewingAs: !!(VIEW_AS && VIEW_AS.viewing), getApi: getAdapter });
}
// MF-114 (Matt, Dec 9 2026): one login that is an agent on some files and a buyer or seller on others switches user type here
function roleSwitchMenu(u) {
  const kinds = (u && u.actingKinds) || []; if (kinds.length < 2) return '';
  return html`<li class="role-switch" data-role-switch><span class="small muted">View the portal as</span>${kinds.map((k) => html`<button type="button" class="${k === u.actingAs ? 'active' : ''}" data-acting="${k}"${k === u.actingAs ? raw(' aria-current="true"') : ''}>${ACTING_LABEL[k]}</button>`)}</li>`;
}
function wireRoleSwitch(u) {
  document.querySelectorAll('[data-acting]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); const k = b.getAttribute('data-acting');
    if (!u || k === u.actingAs) return; writeActing(u, k); const dest = '#' + homeFor(applyActing(u)); if (location.hash === dest) render(); else location.hash = dest; }));
}
function wireChrome(u) {
  wireRoleSwitch(u);
  const dismissBanner = $('[data-open-tasks-dismiss]');
  if (dismissBanner) dismissBanner.addEventListener('click', () => { dismissOpenTasksBanner(u); const bar = $('[data-open-tasks-banner]'); if (bar) bar.remove(); });
  syncFeedback(u);
  wireBots();
  prepareVoiceShell({ userId: u && u.id, dealId: shellDeal && shellDeal.id });   // another file, person or role stops the microphone
  getAdapter().then((api) => mountVoiceChrome($('#app'), { api, deal: voiceMenuOn() ? voiceDeal(shellDeal) : null, enabled: voiceMenuOn() }));
  wireFileNav(); wireThisFileNav(); wireViewAs(); startHeartbeat(u); startNotificationLive(u);
  getAdapter().then((api) => { if (DEMO_VIEW && DEMO_VIEW.active) stopActivityTracker(); else startActivityTracker(u, api); }).catch(() => {});   // MF-135: Processors / Preprocessors only, one record a minute at most
  const stop = $('[data-view-as-stop]');
  if (stop) stop.addEventListener('click', async (e) => { e.preventDefault(); stopVoiceNow(); const api = await getAdapter(); if (api.stopDemoView) { try { await api.stopDemoView(); } catch (err) { toast(err.message); return; } } clearOpenTasksState(); if (demoTimer) clearTimeout(demoTimer); location.hash = '#/dashboard'; render(); });
  if (demoTimer) clearTimeout(demoTimer);
  if (DEMO_VIEW && DEMO_VIEW.active && DEMO_VIEW.expiresAt) { const ms = new Date(DEMO_VIEW.expiresAt).getTime() - Date.now(); demoTimer = setTimeout(() => render(), Math.min(Math.max(ms + 250, 1000), 30 * 60 * 1000)); }
  getAdapter().then((api) => { if (crmSearchOn(u, api) && $('[data-global-search]')) {
    importWithRetry(() => import('./pages/crm-search.js?v=202612171215')).then((m) => m.wireHeaderSearch(api)).catch(() => {});
    importWithRetry(() => import('./pages/crm-janine.js?v=202612171215')).then((m) => m.mountHeaderCreate(u)).catch(() => {});
  } });
  const btn = $('[data-usermenu]'); const dd = $('.user-dd');
  if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); dd.hidden = !dd.hidden; });
  document.addEventListener('click', () => { if (dd) dd.hidden = true; }, { once: true });
  wireBell(); wireWs(u); getAdapter().then((api) => wireSideSearch(api, u, go));
  const so = $('[data-signout]'); if (so) so.addEventListener('click', async (e) => { e.preventDefault(); stopVoiceNow(); stopNotificationLive(); const api = await getAdapter(); clearSessionWs(); stopHeartbeat(); if (api.hrSessionEnd) { try { await api.hrSessionEnd('logout'); } catch (er) { /* best effort */ } } clearOpenTasksState(); await api.signOut(); location.hash = '#/login'; });
  const rs = $('[data-reset]'); if (rs) rs.addEventListener('click', async (e) => { e.preventDefault(); if (!confirm('Reset all demo data back to the 4 fake deals?')) return; const api = await getAdapter(); await api.resetDemoData(); toast('Demo data reset'); render(); });
}
function wireWs(u) {
  const b = $('[data-ws-btn]'); const dd = $('[data-ws-dd]');
  if (b && dd) { b.addEventListener('click', (e) => { e.stopPropagation(); dd.hidden = !dd.hidden; }); document.addEventListener('click', () => { dd.hidden = true; }, { once: true }); }
  $$('[data-ws-pick]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); const id = el.dataset.wsPick; setWs(u, id); go(wsById(id).home); }));
}
// FF-115: keep the bell badge and the notifications list current without a full page reload.
let notifLive = null;
let notifLiveUser = '';
// FF-135 (Francis, Dec 18 2026): older in-portal message notifications were saved with '#/deals/<file>/messages/<conversation>',
// and the file has no 'messages' tab (Messages is 'inbox'), so that link showed "That page does not exist." Open the conversation instead.
function notifHref(link) {
  const to = link || '#/dashboard';
  return typeof to === 'string' ? to.replace(/^(#\/deals\/[^/?#]+)\/messages\//, '$1/inbox/') : to;
}
function fillNotifList(dd, list) {
  if (!dd) return;
  const box = $('.notif-list', dd); if (!box) return;
  box.innerHTML = toText(list.length ? list.map((n) => html`<li class="${n.readAt ? '' : 'unread'}"><a href="${notifHref(n.link)}" data-nid="${n.id}">${n.fileNumber ? html`<strong data-notif-file>${n.fileNumber}</strong> <span class="muted small" data-notif-address>${n.address}</span><br>` : ''}${n.title}<br><span class="muted small">${new Date(n.createdAt).toLocaleString('en-US')}</span></a></li>`) : html`<li class="muted">No notifications.</li>`);
  // FF-064 / FF-065: close the menu and open the item (draw again when it is the page already showing)
  $$('[data-nid]', dd).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault();
    openNotification({ href: a.getAttribute('href'), dd, getHash: () => location.hash, setHash: (h) => { location.hash = h; }, rerender: () => render(),
      markRead: () => getAdapter().then((api2) => api2.markNotificationRead(a.dataset.nid)) }); }));
}
function stopNotificationLive() {
  if (notifLive) notifLive.stop();
  notifLive = null;
  notifLiveUser = '';
}
function startNotificationLive(u) {
  if (!u || !u.id) { stopNotificationLive(); return; }
  if (notifLive && notifLiveUser === u.id) return;
  stopNotificationLive();
  notifLiveUser = u.id;
  notifLive = createNotificationLive({
    subscribe: (onEvent) => getAdapter().then((api) => api.subscribeNotifications ? api.subscribeNotifications(onEvent) : null),
    getCount: () => getAdapter().then((api) => { const w = typeof api.writeSerial === 'function' ? api.writeSerial() : null; return api.notificationCount().then((c) => { liveCountW = w; return c; }); }),
    listNotifications: () => getAdapter().then((api) => api.listNotifications({ limit: 12 })),
    listOpen: () => { const dd = $('.notif-dd'); return !!(dd && !dd.hidden); },
    apply: ({ count, list }) => {
      paintNotificationBadge(document, count);
      if (notifLiveUser) bellKnown = keepBellCount(notifLiveUser, count, liveCountW);
      if (list) fillNotifList($('.notif-dd'), list);
    },
  });
  notifLive.start();
}
function wireBell() {
  const b = $('[data-bell]'); const dd = $('.notif-dd'); if (!b) return;
  const fill = async () => { const api = await getAdapter(); const list = await api.listNotifications({ limit: 12 }); fillNotifList(dd, list); };
  b.addEventListener('click', async (e) => { e.stopPropagation(); dd.hidden = !dd.hidden; if (!dd.hidden) await fill(); });
  dd.addEventListener('click', (e) => e.stopPropagation());
  $('[data-readall]', dd).addEventListener('click', async () => { const api = await getAdapter(); await api.markAllNotificationsRead(); render(); });
  document.addEventListener('click', () => { dd.hidden = true; }, { once: true });
}
// UNSAVED CHANGES (Francis, Nov 3: "are you sure you want to leave... continue editing"): a page that sets window.claDirty() = true is asked before leaving
let lastHash = location.hash; let bounce = false; let fromPop = false;
window.addEventListener('popstate', () => { fromPop = true; });
window.addEventListener('hashchange', () => { if (bounce) { bounce = false; fromPop = false; return; }
  const popped = fromPop; fromPop = false;
  const here = (location.hash || '').split('?')[0];
  if (popped && /^#\/crm\/(templates\/.+|signature)$/.test((lastHash || '').split('?')[0]) && (here === '#/crm' || here === '#/crm/home')) {
    let dest = '#/crm/templates'; try { dest = sessionStorage.getItem('cla-crm-templates-list') || dest; } catch (e) { /* private mode */ }
    if (!dest.startsWith('#/crm/templates')) dest = '#/crm/templates';
    history.replaceState(null, '', location.pathname + location.search + dest); lastHash = dest; render(); return; }
  if (typeof window.claDirty === 'function' && window.claDirty() && !confirm('You have unsaved changes. Leave this page? Press Cancel to continue editing.')) { bounce = true; location.hash = lastHash; return; }
  window.claDirty = null; lastHash = location.hash; render(); });
window.addEventListener('beforeunload', (e) => { if (typeof window.claDirty === 'function' && window.claDirty()) { e.preventDefault(); e.returnValue = ''; } });
// PORTAL TIME LOG (John, Nov 4 HR review): a heartbeat every 60 s while the tab is visible; 15 min without one ends the session (adapter / SQL).
// Only people linked to an HR employee record are recorded; the time log is read by HR managers, Super admins and the reporting manager.
let hbTimer = null; let hbUser = null;
async function beat() { if (document.visibilityState !== 'visible') return; try { const api = await getAdapter(); if (api.hrSessionHeartbeat) await api.hrSessionHeartbeat(); } catch (e) { /* best effort */ } }
function startHeartbeat(u) { if (!u || !u.hrEmployeeId) { stopHeartbeat(); return; } if (hbTimer && hbUser === u.id) return; stopHeartbeat(); hbUser = u.id; beat(); hbTimer = setInterval(beat, HR_HEARTBEAT_MS); }
function stopHeartbeat() { if (hbTimer) clearInterval(hbTimer); hbTimer = null; hbUser = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && hbTimer) beat(); });
window.claHrHeartbeat = { start: startHeartbeat, stop: stopHeartbeat, beat };
// BOOT-RETRY-1: every static import above loaded, so the startup-failure reload in index.html stops here and forgets its count.
try { window.__CLA_BOOTED = true; sessionStorage.removeItem('cla_boot_retry'); } catch (e) { /* private mode */ }
render();
guardPageFromFileDrops();   // MF-173
