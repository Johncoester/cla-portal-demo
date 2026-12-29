/* [SUPABASE] Skeleton of the real adapter. NOT connected to any project and NOT tested against one.
 * Implemented: sign-in/out/session and a few reads/writes to show the pattern (RLS in supabase/migrations does the access control).
 * Everything else throws "not implemented yet" and is the next piece of work (see docs/PLAN.md). Method names match mock-adapter.js. */
import { buildTaskGrid, groupOfRole, GRID_ROLES } from './task-board.js?v=202612180215';
import { localDate, fileRoleLabel, moneyAmount, viewOnly } from './constants.js?v=202612080470';
import { maskOtherSide } from './own-side-only.js?v=202612151530';
import { textToHtml } from './gmail-email.js?v=202611191000';
import { agentTcAlreadyMessage, isAgentTcRole, selfTcOnOrderProblem } from './agent-tc.js?v=202612080470';
import { cleanFileNumber, FILE_NUMBER_TAKEN } from './file-number.js?v=202611222500';
import { officeDate } from './office-date.js?v=202611102100';
import { clientActivityFrom } from './client-activity.js?v=202611102100';
import { assertRecipients, messageText } from './portal-message.js?v=202612121610';
import { planDocumentBatch } from './document-batch.js?v=202612080470';
import { cleanAgentNote } from './agent-task-note.js?v=202612222000';
import { featureFlags } from './features.js?v=202611070139';
import { accountingSupabase } from './supabase-accounting.js?v=202612161610';
import { ACCOUNTING_OFF, ACCOUNTING_STAFF_ONLY, ACCOUNTING_READ_ONLY } from './accounting.js?v=202612161610';
import { taxRatesSupabase } from './supabase-tax-rates.js?v=202612080470';
import { payoffsSupabase } from './supabase-payoffs.js?v=202612171610';
import { esignSupabase } from './supabase-esign.js?v=202612141900';
import { twoStepSupabase } from './supabase-two-step.js?v=202612151830';
import { agentFeesSupabase } from './supabase-agent-fees.js?v=202611247900';
import { titleSupabase } from './supabase-title.js?v=202612080470';
import { tcOnlySupabase } from './supabase-tc-only.js?v=202611300545';
import { policySupabase } from './supabase-policy.js?v=202611112100';
import { fundingSupabase } from './supabase-funding.js?v=202612161610';
import { postClosingSupabase } from './supabase-postclosing.js?v=202611111900';
import { wiresSupabase } from './supabase-wires.js?v=202611111800';
import { modulesSupabase } from './supabase-modules.js?v=202612080470';
import { roleAccessSupabase } from './supabase-role-access.js?v=202612032300';   // John, Nov 9: Admin > Role access
import { taskSwitchesSupabase } from './supabase-task-switches.js?v=202612222000';
import { callItemsSupabase } from './supabase-callitems.js?v=202612161610';
import { automationPart } from './automation.js?v=202612080470';
import { runsOrders as runsOrdersCI, STAFF_ACCOUNT_ROLES } from './constants.js?v=202612080470';
import { AGENT_ROLES } from './templates.js?v=202612222000';
import { crmSupabase } from './supabase-crm.js?v=202612291500';
import { hrSupabase } from './supabase-hr.js?v=202612080470';
import { feedbackNov4Supabase } from './supabase-feedback-nov4.js?v=202612171215';
import { officesSupabase } from './supabase-offices.js?v=202612080470';
import { taskBuilderSupabase } from './supabase-task-builder.js?v=202611310000';   // John, Nov 13: Admin > Task Builder (TB-1)
import { closingLocationSupabase } from './supabase-closing-location.js?v=202612080470';
import { tcSupabase } from './supabase-tc.js?v=202612290700';
import { emailSendersSupabase } from './supabase-email-senders.js?v=202612080470';
import { gmailSupabase } from './supabase-gmail.js?v=202612222000';
import { nov5Supabase } from './supabase-nov5.js?v=202612171215';
import { orderOverviewSupabase, profileReadAllowed } from './supabase-order-overview.js?v=202612180215';
import { agentInviteSupabase } from './supabase-agent-invite.js?v=202612121630';
import { activityTimeSupabase } from './activity-time-part.js?v=202612111500';   // MF-135
import { staffSupabase } from './supabase-staff.js?v=202612171715';
import { staffFeedbackSupabase } from './supabase-staff-feedback.js?v=202611312900';
import { subscribeNotificationsChannel } from './notif-live.js?v=202612041430';
import { withoutHiddenProfiles, PROCESSOR_PICK_ROLES, tidyPersonName } from './place-order.js?v=202612080470';
import { CLOSER_STAFF_ROLES } from './closer.js?v=202612080470';
import { coordinatorRoster, duplicateOrders } from './order-duplicates.js?v=202612151300';
import { processorFields, missingProcessorIds, nameOfProfile } from './processor-assign.js?v=202611091600';
import { propertyAddressOf } from './nov5-rules.js?v=202612171215';
import { HOSTED_TASK_COLUMNS, fetchHostedTask, fetchHostedTaskRows, mapHostedTaskList, viewerOnFile, readHostedTaskParts, dealContactsRead, dropDealContacts } from './task-actions.js?v=202612222000';
import { fetchDashboard, indexDashboardExtras, decorateDashboardDeals, shapeDashboardTask, DASHBOARD_TASK_COLUMNS, ADMIN_DASHBOARD_OPTS } from './dashboard-load.js?v=202612161610';
import { fetchAdminOverview } from './admin-overview.js?v=202612080470';
import { partyTaskCopiesStillOpen, PARTY_TASK_ROLES } from './party-task-completion.js?v=202612180215';
import { readHostedAgentTask, submitHostedAgentTask, hostedAgentTaskView } from './agent-task-host.js?v=202611091050';
import { contactInsertRow, contactTypeSaveError } from './contact-insert.js?v=202612080470';
import { existingContactByEmail, isUniqueEmailError, normContactEmail } from './contact-reuse.js?v=202611249950';
import { assertContactSaved, contactSaveMiss, duplicatePartyMessage, sameParty } from './contact-save.js?v=202611101130';
import { lenderExtras, lenderColumnsTouched, lenderColumnWrite, lossPayeeSuggestions, cleanLenderRole, brokerageContact, brokerageContactError, brokerageWrite, brokerageColumnMiss } from './lender-file.js?v=202612080470';
import { fileTitleOf } from './party-name.js?v=202611102000';
import { parcelInput } from './parcels.js?v=202612080470';
import { emdTotalOf } from './emd-split.js?v=202612161610';
import { earnestDealPatch, earnestTouched } from './earnest-commission.js?v=202611246500';
import { claRepresentationCode, claRepresentationLabel } from './cla-representation.js?v=202611090950';
import { withMyAcknowledgements } from './agreement-link.js?v=202611091030';
import { filterListedDocuments, shapeListedDocument } from './document-list.js?v=202611091030';
import { nameDocSenders, sendersToLookUp, applyEmailSenders } from './doc-senders.js?v=202612151600';
import { claTeamProfiles, docIdsFor } from './cla-team.js?v=202612151430';
import { readThreadPeople, roleText, withThreadPeople, withFileInbox } from './portal-threads.js?v=202612022000';
import { ensureShareInvite, waitingParticipant } from './share-invite.js?v=202611249900';
import { activityFilters, actorList, applyActivityFilters, hasActivityFilter, matchesActivity, withActors } from './activity-filter.js?v=202611162000';
import { resetRedirect } from './reset-redirect.js?v=202611161900';
import { authEventAction, carriedReads, gatherReads, identitySlot, mapLimit, navigationReads, profileFlight, speculativeReads } from './read-batch.js?v=202612150810';
import { DEAL_READ_COLS, withScheduleFields, fileRow } from './deal-columns.js?v=202612290700';
const NOTIFICATION_COUNT_CAP = 100;   // the bell count reads at most this many unread rows; 100 shows as "99+"
const SB = 'https://esm.sh/@supabase/supabase-js@2.45.4';   // pinned. Used only after John confirms the login switch on CLA Portal Live Test.
const todo = (n) => async () => { throw new Error('Supabase adapter: ' + n + ' is not implemented yet.'); };
// These stay reachable with no user session. Everything else under /rest/v1/ is skipped after sign-out,
// because the publishable key is not a JWT and PostgREST answers 401.
const PUBLIC_REST = /\/rest\/v1\/rpc\/(portal_invite_lookup|agent_invite_lookup|hr_invite_lookup|scheduling_get|scheduling_respond)(?:\?|$)/;
export function shouldQuietRest(url, signedOut) {
  const u = String(url || '');
  if (!signedOut || !u.includes('/rest/v1/') || PUBLIC_REST.test(u)) return false;
  return true;
}
export function quietRestResponse(url) {
  const rpc = String(url || '').includes('/rest/v1/rpc/');
  return new Response(rpc ? 'null' : '[]', { status: 200, headers: { 'content-type': 'application/json' } });
}

export async function createSupabaseAdapter(cfg) {
  if (!cfg || !cfg.url || !cfg.anonKey) throw new Error('Supabase mode needs a project URL and a publishable key. There is no mock fallback.');
  if (typeof localStorage !== 'undefined') { try { localStorage.removeItem('cla-portal-new:data:v30'); } catch (e) { /* a browser that blocks storage still must not load fixtures */ } }
  const { createClient } = await import(SB);
  let signedOut = false;
  let notifUnsub = null;
  const sb = createClient(cfg.url, cfg.anonKey, {
    global: {
      fetch(input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (shouldQuietRest(url, signedOut)) return Promise.resolve(quietRestResponse(url));
        return fetch(input, init);
      },
    },
  });
  const ident = identitySlot();
  const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const camel = (o) => Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o;
  // per-file roles (migration 10) + self-representation (migration 11): my role(s) on each order I can see. role = primary (agent first),
  // roles = all I hold there, label = 'Buyer + Buyer's Agent' for an agent buying for themselves. Outside users get the roles/labels across files.
  const loadFileRoles = async () => new Map((ok(await sb.rpc('my_file_roles_full')) || []).map((r) => [r.deal_id, r]));
  const fileRoles = () => sessionCache('roles', loadFileRoles);
  // TC-PROFILE-1: 'Transaction Coordinator' is the label (never a role) for an outside coordinator on a file through their agent
  const ORDER = ['Buyer Agent', 'Listing Agent', "Buyer + Buyer's Agent", 'Seller + Listing Agent', 'Client-Buyer', 'Client-Seller', 'Transaction Coordinator'];
  const sorted = (xs) => [...new Set(xs)].filter((r) => ORDER.includes(r)).sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  // staff only (RPC returns nothing to outside users): "Agent is a party" badge = a client who is also their side's agent on the order
  const loadParties = async () => { const m = new Map(); (ok(await sb.rpc('agent_parties')) || []).forEach((r) => { if (!m.has(r.deal_id)) m.set(r.deal_id, []); m.get(r.deal_id).push({ contactId: r.contact_id, name: r.name, label: r.label }); }); return m; };
  const parties = () => sessionCache('parties', loadParties);
  // task_board / task_grid rows -> the same shape the mock's listAllTasks returns (task + its file)
  const boardRows = (rows) => camel(rows || []).map((t) => ({ ...t, ownerId: t.ownerProfileId, ownerName: t.ownerName || '', personName: t.ownerName || '', group: groupOfRole(t.assignedRole),
    deal: { id: t.dealId, fileNumber: t.fileNumber, street: t.street, city: t.city, state: t.state, zip: t.zip, address: `${t.street}, ${t.city}, ${t.state} ${t.zip}`, closingDate: t.closingDate, status: t.dealStatus } }));
  // migration 19: deal_sales_list() = the salespeople on each order the caller can open (names via the RPC; profiles RLS hides staff from outside users)
  const titles = async (dealId) => new Map((ok(await sb.rpc('deal_file_titles', dealId ? { p_deal: dealId } : {})) || []).map((r) => [r.deal_id, r.file_title || '']));
  const salesMap = async (dealId) => { const m = new Map(); (ok(await sb.rpc('deal_sales_list', dealId ? { p_deal: dealId } : {})) || []).forEach((r) => {
    if (!m.has(r.deal_id)) m.set(r.deal_id, []); m.get(r.deal_id).push({ id: r.sales_id, name: r.name, role: r.role, addedAt: r.added_at }); }); return m; };
  const salesFields = (xs = []) => ({ salesPeople: xs, salesPersonIds: xs.map((x) => x.id), salesPersonName: xs.map((x) => x.name).join(', ') });
  // John, Nov 9: real Processor names on hosted orders (deals rows only carry processor_id). One small staff-name read, shared for 5 minutes
  // and run alongside the other list reads; a Processor whose role later changed is looked up once by id. A failed read just leaves names blank.
  let procNames = null; let procNamesAt = 0;
  const processorNames = () => {
    if (!procNames || Date.now() - procNamesAt > 300000) {
      procNamesAt = Date.now();
      procNames = Promise.resolve().then(async () => {
        if (!(await profileReadAllowed(sb))) return { data: [], error: null };
        return sb.from('profiles').select('id, first_name, last_name').in('role', PROCESSOR_PICK_ROLES);
      }).then((r) => { if (r.error) { procNames = null; return new Map(); } return new Map((r.data || []).map((p) => [p.id, nameOfProfile(p)])); }, () => { procNames = null; return new Map(); });
    }
    return procNames;
  };
  const withProcessorNames = async (deals, names) => {
    const miss = missingProcessorIds(deals, names);
    if (miss.length && await profileReadAllowed(sb)) { try { const r = await sb.from('profiles').select('id, first_name, last_name').in('id', miss); (r.data || []).forEach((p) => names.set(p.id, nameOfProfile(p))); } catch (e) { /* names stay blank */ } }
    return names;
  };
  // Round seven: contact_types(ids) asked for the type of EVERY contact on each reload (24 kB, about 350 ms on TEST). The answers are now kept in this tab (sessionStorage,
  // so a reload finds them) for the same signed-in person and View-as state: used as they are for 2 minutes, then used while a fresh read runs in the background, and not
  // used after 12 hours. A contact the kept list has never seen is asked for by itself. Any write through this adapter, a sign-out and a person change drop them.
  const TYPES_KEY = 'cla-contact-types:v1'; const TYPES_FRESH_MS = 2 * 60 * 1000; const TYPES_KEEP_MS = 12 * 60 * 60 * 1000;
  const typesStore = () => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return null; } };
  function dropContactTypes() { try { const st = typesStore(); if (st) st.removeItem(TYPES_KEY); } catch (e) { /* nothing was kept */ } }
  const typesOwner = () => { const who = nav.userId() || pendingAuthId || ''; return who ? ownerOf(who) : ''; };
  const typesLoad = (owner) => {
    try { const st = typesStore(); const o = st && owner ? JSON.parse(st.getItem(TYPES_KEY) || 'null') : null;
      return o && o.owner === owner && o.map && typeof o.map === 'object' && Number.isFinite(o.at) && Date.now() - o.at < TYPES_KEEP_MS ? o : null; } catch (e) { return null; }
  };
  const typesSave = (owner, map, at) => { try { const st = typesStore(); if (st && owner) st.setItem(TYPES_KEY, JSON.stringify({ owner, at, map })); } catch (e) { /* storage full or blocked: the next read asks again */ } };
  const typesFetch = async (ids) => new Map(ids.length ? (ok(await sb.rpc('contact_types', { p_ids: [...new Set(ids)] })) || []).map((r) => [r.contact_id, r.contact_type]) : []);
  let typesRefreshing = false;
  const types = async (ids) => {
    const want = [...new Set(ids)];
    if (!want.length) return new Map();
    const owner = typesOwner(); const kept = typesLoad(owner); const wroteAt = writes;
    if (!kept) { const m = await typesFetch(want); if (owner && wroteAt === writes && owner === typesOwner()) { const map = {}; want.forEach((id) => { map[id] = m.get(id) || ''; }); typesSave(owner, map, Date.now()); } return m; }
    const missing = want.filter((id) => !(id in kept.map));
    if (missing.length) { const m = await typesFetch(missing); missing.forEach((id) => { kept.map[id] = m.get(id) || ''; }); if (wroteAt === writes && owner === typesOwner()) typesSave(owner, kept.map, kept.at); }
    if (Date.now() - kept.at > TYPES_FRESH_MS && !typesRefreshing) {
      typesRefreshing = true;
      typesFetch(want).then((m) => { if (wroteAt === writes && owner === typesOwner()) { const map = { ...kept.map }; want.forEach((id) => { map[id] = m.get(id) || ''; }); typesSave(owner, map, Date.now()); } }).catch(() => {}).finally(() => { typesRefreshing = false; });
    }
    const out = new Map(); want.forEach((id) => { if (kept.map[id]) out.set(id, kept.map[id]); }); return out;
  };
  const withRole = (d, r, pm) => ({ ...d, myRole: r && r.role, myRoles: (r && r.roles) || [], myRoleLabel: r && r.label, selfRep: !!(r && r.self_rep), agentParties: pm.get(d.id) || [] });
  const profile = profileFlight();
  const nav = navigationReads();
  let fileGen = 0;
  const shareReads = nav.share.bind(nav);
  const storedKey = (key) => {
    const k = String(key);
    if (k.includes('#')) return k;
    if (k.startsWith('deal:') || k.startsWith('shell:') || k.startsWith('overview:') || k.startsWith('counts:')) return k + '#' + fileGen;
    return k;
  };
  nav.share = (id, key, fn) => shareReads(id, storedKey(key), fn);
  const dropFileReads = () => { fileGen += 1; sessionBox.clear(); dropWarm(); };
  // VIEW-AS IN THE CARRY OWNER (rule 27 on PR 523, Dec 3 2026): the reads kept across tabs and the per-session lists belong to the signed-in
  // person AND the View-as state they were read under (viewed person, role, session). Any change of that state, seen in this tab's demo
  // status, the server-side expiry time, or a start/stop in another tab (storage event), drops them all. While View-as is on, nothing is
  // kept across tabs at all: every tab reads again as the viewed person.
  const VIEW_AS_SIGNAL = 'cla-portal-view-as';
  let viewAsKey = ''; let viewAsEnds = 0; let viewAsGen = 0; let navViewAsGen = 0;   // a navigation that saw a View-as change keeps nothing
  const viewAsKeyOf = (d) => (d && d.active ? ['as', d.targetId || d.target_id || '?', d.portalRole || d.portal_role || '', d.expiresAt || d.expires_at || ''].join(':') : '');
  let writes = 0;                          // bumped by the write wrapper; the Gmail list share key includes it
  let dropEmailListFlight = () => {};      // filled in after Gmail is attached; also dropped on View-as and sign-out
  let dropRoleAccessState = () => {};
  const setViewAs = (key, ends, reason) => {
    if (key === viewAsKey) { viewAsEnds = ends; return false; }
    viewAsKey = key; viewAsEnds = ends; viewAsGen += 1;
    carry.clear(); dropFileReads();
    dropEmailListFlight(); dropRoleAccessState();
    if (reason) identityMoved(reason);
    return true;
  };
  const noteDemo = (d) => { const ends = d && d.active && (d.expiresAt || d.expires_at) ? new Date(d.expiresAt || d.expires_at).getTime() || 0 : 0; setViewAs(viewAsKeyOf(d), ends, ''); return d; };
  const viewAsNow = () => { if (viewAsKey && viewAsEnds && Date.now() >= viewAsEnds) setViewAs('', 0, ''); return viewAsKey; };   // the session ran out
  const ownerOf = (id) => (id ? id + (viewAsNow() ? '|' + viewAsKey : '') : '');
  const signalViewAs = () => { try { if (typeof localStorage !== 'undefined') localStorage.setItem(VIEW_AS_SIGNAL, String(Date.now())); } catch (e) { /* another tab notices on its next demo status read */ } };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (e) => { if (e && e.key === VIEW_AS_SIGNAL) { dropHeld(); setViewAs('other-tab:' + (e.newValue || ''), 0, 'demo'); } });   // unknown until the next demo status read
  }
  const early = speculativeReads();
  // speed (Nov 9): one order's reads carried across navigations for 30s, so a tab switch inside the same order reuses them.
  // Same person only. Any write (wrapper at the end), a real sign-out, or another person drops them. Keys carry storedKey's
  // generation, so dropFileReads() also retires carried order reads.
  const carry = carriedReads({ ttlMs: 30000 });
  const CARRY_KEY = /^(deal|shell|taskrows|docs|overview|agreements|listDealFolders|listSignatureRequests|listEntityDocRequests):/;
  let openingNav = false;
  let navSerial = 0;
  let openNavId = 0;
  let authUserFlight = null;
  let authUserFlightOwner = 0;
  let lastGoodUser = null;
  let lastHeld = null;
  const navStops = new Map();
  const AUTH_TRIES = 2;
  const AUTH_BACKOFF_MS = 200;
  const authStatus = (error) => Number(error && (error.status || error.statusCode) || 0);
  const authMessage = (error) => String(error && error.message || error || '');
  // A dropped connection is not a sign-out. 401/403 is. SIGNED_OUT is handled in onAuthStateChange.
  const authRejected = (error) => { const status = authStatus(error); return status === 401 || status === 403; };
  // "No session" (another tab signed out, the stored session was cleared) is a sign-out, not a dropped connection: never answer it
  // with the last known person. AuthSessionMissingError arrives as a 400 with no SIGNED_OUT event in this tab.
  const sessionMissing = (error) => !!error && (error.name === 'AuthSessionMissingError' || /auth session missing|session missing/i.test(authMessage(error)));
  // True when this browser still has a stored session (or when the client cannot say, as in older fakes).
  async function storedSessionExists() {
    if (typeof sb.auth.getSession !== 'function') return true;
    try { const got = await sb.auth.getSession(); return !!(got && got.data && got.data.session); } catch (e) { return true; }
  }
  const transientAuthFailure = (error) => {
    if (!error || authRejected(error)) return false;
    const status = authStatus(error);
    if (status >= 500) return true;
    return /failed to fetch|network|timeout|load failed|econnreset|authretryablefetcherror/i.test(authMessage(error));
  };
  // Boot speed (Dec 3 2026): getUser() with no argument holds the client's auth lock for the whole server round trip, so every
  // data call (my_profile first) waited behind it. getUser(token) asks the server about this tab's own current token, which is the
  // same check, without the lock. getSession() only reads (and, if due, refreshes) the stored session. No token: the old call.
  // A rejected token goes through the old call once more, so the client still clears its own stored session.
  async function checkUser() {
    let token = '';
    if (typeof sb.auth.getSession === 'function') {
      try { const got = await sb.auth.getSession(); token = got && got.data && got.data.session && got.data.session.access_token || ''; } catch (e) { token = ''; }
    }
    if (!token) return sb.auth.getUser();
    const res = await sb.auth.getUser(token);
    if (res && res.error && authRejected(res.error)) return sb.auth.getUser();
    return res;
  }
  async function localSessionId() {
    if (typeof sb.auth.getSession !== 'function') return '';
    try { const got = await sb.auth.getSession(); return got && got.data && got.data.session && got.data.session.user && got.data.session.user.id || ''; } catch (e) { return ''; }
  }
  async function readAuthUser() {
    let lastError = null;
    // A dropped connection or a 5xx keeps the last known person, but only while a stored session still exists.
    const keepCached = async () => ((await storedSessionExists()) ? { data: { user: lastGoodUser }, signedOut: false, cached: true } : { data: { user: null }, signedOut: true });
    for (let attempt = 0; attempt < AUTH_TRIES; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, AUTH_BACKOFF_MS));
      let res;
      try { res = await checkUser(); }
      catch (error) {
        lastError = error;
        if (authRejected(error) || sessionMissing(error)) return { data: { user: null }, signedOut: true };
        if (transientAuthFailure(error) && attempt + 1 < AUTH_TRIES) continue;
        if (transientAuthFailure(error) && lastGoodUser) return await keepCached();
        throw error;
      }
      const user = res && res.data && res.data.user || null;
      const error = res && res.error || null;
      if (user && user.id) return { data: { user }, signedOut: false };
      if (authRejected(error) || sessionMissing(error)) return { data: { user: null }, signedOut: true };
      if (error && transientAuthFailure(error)) {
        lastError = error;
        if (attempt + 1 < AUTH_TRIES) continue;
        if (lastGoodUser) return await keepCached();
        throw error;
      }
      if (lastGoodUser) return await keepCached();
      return { data: { user: null }, signedOut: true };
    }
    if (lastError && transientAuthFailure(lastError) && lastGoodUser) return await keepCached();
    if (lastError) throw lastError;
    return { data: { user: null }, signedOut: true };
  }
  function fetchAuthUser() {
    const owner = openNavId;
    if (owner && authUserFlight && authUserFlightOwner === owner) return authUserFlight;
    const flight = readAuthUser();
    if (!owner) { flight.catch(() => {}); return flight; }
    authUserFlight = flight;
    authUserFlightOwner = owner;
    flight.catch(() => { if (authUserFlight === flight) { authUserFlight = null; authUserFlightOwner = 0; } });
    return flight;
  }
  let sessionUser = '';
  const sessionBox = new Map();
  function clearSessionCache() { sessionBox.clear(); sessionUser = ''; }
  // Survives tab changes. A new sign-in, or a write that bumps fileGen, reads again.
  function sessionCache(key, load) {
    const id = ownerOf(nav.userId() || pendingAuthId || authIdOf(ident.current()) || '');
    if (!id || viewAsKey) return Promise.resolve().then(load);   // View-as: read again on every page
    if (id !== sessionUser) { sessionBox.clear(); sessionUser = id; }
    const full = id + '#' + fileGen + ':' + key;
    let hit = sessionBox.get(full);
    if (!hit) {
      hit = Promise.resolve().then(load);
      sessionBox.set(full, hit);
      hit.catch(() => { if (sessionBox.get(full) === hit) sessionBox.delete(full); });
    }
    return hit;
  }
  // SESSION IDENTITY (boot speed, Dec 3 2026): the person, HR extras, demo status and module switches from the last full sign-in
  // check, kept in memory for this tab only (never stored). A tab switch for the same signed-in id shows the page at once and checks
  // getUser in the background; a different person or a sign-out there drops it and redraws. Sign-out, another id, USER_UPDATED,
  // a repeat SIGNED_IN, a session with no token, updateMyProfile and the identity writes below drop it. RLS stays the real gate.
  let heldNav = null;
  const HELD_MS = 10 * 60 * 1000;   // after this, the next navigation does the full check again
  const HELD_REFRESH_MS = 30000;    // the profile, HR, demo and module reads are redone in the background at most this often
  const identityWatchers = new Set();
  const identityMoved = (reason) => { identityWatchers.forEach((fn) => { try { fn(reason); } catch (e) { /* a watcher's own problem */ } }); };
  function dropHeld() { heldNav = null; }
  // The id this navigation's sign-in check confirmed (set only after getUser answered, or from the held person above), or ''.
  // For reads that only need to know whose unread counts to show; they no longer ask getUser again and wait on its lock.
  const confirmedId = () => (!signedOut && nav.userId()) || '';
  function heldFor(id) {
    const h = heldNav;
    if (!h || !id || signedOut || authIdOf(h.person) !== id || h.gen !== ident.generation() || Date.now() - h.at > HELD_MS) return null;
    if (h.demo && h.demo.active) return null;   // a Super admin's demo view always takes the full check
    return h;
  }
  function keepHeld(person, ticket, reads) {
    heldNav = null;
    const settled = (p) => Promise.resolve(p).then((v) => ({ v }), () => null);
    Promise.all([settled(reads.hr), settled(reads.demo), settled(reads.mods)]).then(([hr, demo, mods]) => {
      if (!hr || !demo || !mods || ident.generation() !== ticket || lastHeld !== person || signedOut) return;
      heldNav = { person, gen: ticket, at: Date.now(), freshAt: Date.now(), hr: hr.v, demo: demo.v, mods: mods.v || {} };
    });
  }
  const heldShape = (h) => JSON.stringify([h.person, h.hr, h.demo && { active: !!h.demo.active }, h.mods]);
  async function recheckHeld(h, hrExtras, force = false, later = null) {
    const gen = ident.generation();
    let auth = null;
    try { auth = await readAuthUser(); } catch (e) { return; }   // a dropped connection is not a sign-out; the next navigation asks again
    if (gen !== ident.generation() || heldNav !== h) return;
    const user = auth && auth.data && auth.data.user;
    if (auth && auth.signedOut) { dropAuth(); identityMoved('signed-out'); return; }
    if (!user || auth.cached) return;
    if (user.id !== authIdOf(h.person)) { dropAuth(); identityMoved('person'); return; }
    h.at = Date.now();
    if (!force && !heldRecheckForced && Date.now() - h.freshAt < HELD_REFRESH_MS) return;
    // 0790: a held navigation asks for its background getUser straight away, but the heavier profile, HR, demo and module reads wait until the
    // navigation has handed the held person back (later), so they do not start ahead of the page's own reads.
    if (later && !force) {
      let release = () => {};
      const forcedNow = new Promise((resolve) => { release = resolve; });
      heldRecheckRelease = release;
      await Promise.race([later, forcedNow]);
      heldRecheckRelease = null;
      if (gen !== ident.generation() || heldNav !== h) return;
    }
    if (!force && !heldRecheckForced && Date.now() - h.freshAt < HELD_REFRESH_MS) return;
    heldRecheckForced = false;
    heldRecheckInReads = true;
    h.freshAt = Date.now();
    try {
      const [raw, hr, demo, mods] = await Promise.all([Promise.resolve().then(() => sb.rpc('my_profile')), hrExtras(), Promise.resolve().then(() => sb.rpc('demo_view_status')).then((r) => camel(ok(r)) || { active: false }), a.getModuleAccess ? a.getModuleAccess() : {}]);
      if (gen !== ident.generation() || heldNav !== h) return;
      noteDemo(demo);
      const p = raw && raw.data ? camel(raw.data) : null;
      const same = p && p.id === h.person.id && ['role', 'isAdmin', 'status', 'isDemo', 'firstName', 'lastName', 'email', 'phone'].every((k) => (p[k] ?? null) === (h.person[k] ?? null))
        && heldShape({ person: null, hr, demo, mods: mods || {} }) === heldShape({ person: null, hr: h.hr, demo: h.demo, mods: h.mods });
      if (!same) { dropHeld(); identityMoved('profile'); }
    } catch (e) { /* keep; the next navigation tries again */ }
  }
  function dropAuth() {
    dropHeld(); dropContactTypes();
    dropEmailListFlight(); dropRoleAccessState();
    ident.invalidate();
    clearSessionCache();
    procNames = null;
    authUserFlight = null;
    authUserFlightOwner = 0;
    lastGoodUser = null;
    lastHeld = null;
    profile.clear();
    nav.clear();
    early.clear();
    carry.clear();
  }
  const realHeld = () => !!(lastHeld && lastHeld.id && !lastHeld.authId);
  function remember(person) {
    if (!person || !person.id) return person;
    // A demo person is never the fallback person: after the view ends, a late answer must not hand the target back.
    lastHeld = person.authId ? null : person;
    lastGoodUser = { id: authIdOf(person), email: (person.authId ? person.authEmail : person.email) || '' };
    return person;
  }
  function confirmedSignOut() {
    dropHeld(); dropContactTypes();
    clearSessionCache();
    lastGoodUser = null;
    lastHeld = null;
    profile.clear();
    nav.clear();
    early.clear();
    carry.clear();
    ident.forget();
  }
  // DEMO MODE (Dec 3 2026): while a Super admin views a seeded demo user, my_profile answers for that person (the server's
  // effective_uid), so the profile id is the demo target, not the signed-in id. That profile is accepted only when this auth user's
  // own demo_view_status is active, names this auth user as the actor and this profile as the target. Anything else is rejected as
  // before. The person shown (name, role, permissions) is the target; authId keeps every sign-in, navigation, carry and session key
  // on the signed-in id. The server still blocks every write while the view is on.
  const authIdOf = (p) => (p && (p.authId || p.id)) || '';
  const demoStatusRead = () => Promise.resolve().then(() => sb.rpc('demo_view_status')).then((r) => camel(ok(r)) || { active: false });
  function demoNamesTarget(d, actorId, targetId) {
    return !!d && d.active === true && !!actorId && !!targetId && String(d.actorId || '') === actorId && String(d.targetId || '') === targetId;
  }
  async function asSessionPerson(user, loaded, demoRead = null) {
    if (!user || !user.id || !loaded || !loaded.id) return null;
    if (loaded.id === user.id) return loaded;
    let d = null;
    try { d = await (demoRead ? demoRead() : (nav.userId() === user.id ? nav.share(user.id, 'demo', demoStatusRead) : demoStatusRead()).then(noteDemo)); } catch (e) { return null; }
    if (!demoNamesTarget(d, user.id, loaded.id)) return null;
    return { ...loaded, authId: user.id, authEmail: user.email || '', demoViewActive: true };
  }
  let pendingAuthId = '';
  let lastAuthToken = ''; let lastAuthTokenId = '';
  // 0790: the HR extras read for the forced background recheck below. hrSessionExtras is set up further down, after this listener is registered.
  let heldHrExtras = null;
  // One recheck in flight at a time, whether a held navigation or a repeat same-token SIGNED_IN asked for it.
  // A forced ask (the visibility repeat) while one runs upgrades that one: it stops waiting and redoes the profile, HR, demo and module reads.
  // Only if that one has already started those reads does it get one more forced recheck after it.
  let heldRecheckRunning = false; let heldRecheckForcedAgain = false; let heldRecheckForced = false; let heldRecheckInReads = false;
  let heldRecheckRelease = null;
  function startHeldRecheck(h, hrExtras, force, later = null) {
    if (!h || !hrExtras || signedOut) return;
    if (heldRecheckRunning) {
      if (force) {
        if (heldRecheckInReads) heldRecheckForcedAgain = true;
        else { heldRecheckForced = true; if (heldRecheckRelease) heldRecheckRelease(); }
      }
      return;
    }
    heldRecheckRunning = true;
    heldRecheckForced = force;
    recheckHeld(h, hrExtras, force, later).catch(() => {}).finally(() => {
      heldRecheckRunning = false; heldRecheckInReads = false;
      if (heldRecheckForcedAgain) { heldRecheckForcedAgain = false; startHeldRecheck(heldNav, heldHrExtras, true); }
    });
  }
  function recheckHeldNow() { startHeldRecheck(heldNav, heldHrExtras, true); }
  // 0790: a repeat SIGNED_IN with the same user and token (the tab became visible again) keeps the held person, but the background recheck of the
  // profile, HR extras, demo status and module switches starts straight away instead of waiting for the 30 s window. If any of them changed, the
  // kept person is dropped and the page redraws (identityMoved 'profile'), as the 30 s recheck does. One forced recheck at a time.
  sb.auth.onAuthStateChange((event, session) => {
    const token = session && session.access_token || '';
    if (token) signedOut = false;
    else if (event === 'SIGNED_OUT') signedOut = true;
    if (!token && event !== 'INITIAL_SESSION') dropHeld();   // a refresh that failed, or any event without a session
    const nextId = session && session.user && session.user.id || '';
    const held = ident.current();
    // Round seven: the browser's auth client says SIGNED_IN again with the SAME access token whenever the tab becomes visible again (switching tabs, a window coming
    // forward). That is not a new sign-in, but it threw away the signed-in person, so the next page, hover or click asked for the whole startup (profile, HR role,
    // demo status, module switches) and the people list again. The same person with the same token is now kept; a new token, another person, a sign-out and
    // USER_UPDATED still drop exactly as before.
    const repeatToken = event === 'SIGNED_IN' && !!token && !!nextId && token === lastAuthToken && nextId === lastAuthTokenId;
    if (token && nextId) { lastAuthToken = token; lastAuthTokenId = nextId; } else if (event === 'SIGNED_OUT') { lastAuthToken = ''; lastAuthTokenId = ''; }
    const action = authEventAction(repeatToken ? 'SIGNED_IN_SAME_TOKEN' : event, nextId, authIdOf(held), nav.userId(), pendingAuthId);
    if (event === 'SIGNED_OUT') pendingAuthId = '';
    else if (nextId) pendingAuthId = nextId;
    if (action === 'drop') dropAuth();
    else if (repeatToken) recheckHeldNow();
    // 0790: a page load that finds no stored session is signed out: nothing kept for contact types from an earlier person in this tab.
    if (event === 'INITIAL_SESSION' && !session) dropContactTypes();
    if (event === 'PASSWORD_RECOVERY') { try { sessionStorage.setItem('cla-portal-recovery', '1'); } catch (e) { /* the reset screen also checks the flag */ } if (!/recovery/.test(location.hash)) location.hash = '#/login'; }
  });
  // SPEED (Dec 8 2026, round three): reads started a moment early, then handed over once. Each is kept for a few seconds (the people list for 90 s),
  // only for the same signed-in person in the same state (sign-in generation, View-as, write count), is given to ONE caller and then forgotten,
  // and is dropped on any write, sign-out or View-as change. A read that fails or is stale is simply asked again by the caller, as before.
  const WARM_TTL_MS = 8000;
  const PEOPLE_TTL_MS = 90000;
  let warmed = new Map();
  const warmScope = () => { const who = nav.userId() || pendingAuthId || ''; return who ? [ident.generation(), who, viewAsKey, writes].join('|') : ''; };
  function dropWarm() { warmed = new Map(); dropDealContacts(); }
  const warmPut = (key, fn, ttl = WARM_TTL_MS) => {
    const scope = warmScope(); if (!scope) return null;
    const hit = warmed.get(key); if (hit && hit.scope === scope && Date.now() - hit.at < hit.ttl) return hit;
    const p = Promise.resolve().then(fn); p.catch(() => {});
    const entry = { scope, at: Date.now(), ttl, p }; warmed.set(key, entry); return entry;
  };
  const warmTake = (key) => { const e = warmed.get(key); warmed.delete(key); return e && e.scope === warmScope() && Date.now() - e.at < e.ttl ? e.p : null; };
  // Speed (Dec 8 2026, round four): the Place Order people list is NOT handed over once. It is kept for 90 s for the same person, View-as state and write count, and every
  // caller (Orders page idle start, Place Order button hover, the route, Place Order itself, a second render) shares that one read. A save, sign-out or View-as change drops it.
  const warmPeek = (key) => { const e = warmed.get(key); return e && e.scope && e.scope === warmScope() && Date.now() - e.at < e.ttl ? e.p : null; };
  const rawReads = {};   // the real Agent fees / agent note / wire default reads, filled in at the end of this file
  // A task of this kind will ask for these reads right after it opens; they start as soon as the task row says so, not after the page has drawn.
  const primeTaskExtras = (h) => {
    if (!h || !h.id) return;
    const agentTask = AGENT_ROLES.includes(h.assignedRole);
    if (!agentTask || h.status === 'cancelled') return;
    if (h.templateCode === 'commissions' && h.dealId && rawReads.fees) warmPut('fees:' + h.dealId, () => rawReads.fees(h.dealId));
    if (rawReads.note) warmPut('note:' + h.id, () => rawReads.note(h.id));
    const cur = ident.current();
    if (h.templateCode === 'commissions' && cur && cur.role === 'Outside user' && rawReads.wire) warmPut('wire', () => rawReads.wire());
  };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // Round nine: the file's task list, when it is already held for this person (came from the Tasks tab), is handed to the task read as a hint (nothing is read for it).
  const heldTaskRows = (dealId) => { const who = nav.userId() || pendingAuthId || ''; if (!who || !dealId || viewAsKey || viewAsGen !== navViewAsGen) return null; try { return carry.get(ownerOf(who), storedKey('taskrows:' + dealId)) || null; } catch (e) { return null; } };
  const warmTaskRead = (taskId, dealId = '') => { if (UUID.test(String(taskId || ''))) warmPut('task:' + taskId, () => readHostedTaskParts(sb, taskId, { scope: warmScope(), onHead: primeTaskExtras, hint: heldTaskRows(dealId) })); };
  // The staff logins: Place Order asks for the same profiles five ways (directory, sales, processors, preprocessors, closers). They are one
  // read, shared only by the callers that ask while it is in flight; each caller keeps its own filter and falls back to its own query if it fails.
  const STAFF_PROFILE_COLS = 'id, first_name, last_name, email, phone, role, status, is_demo';
  let staffFlight = null;
  const staffProfilesRead = () => Promise.resolve().then(() => sb.from('profiles').select(STAFF_PROFILE_COLS).in('role', STAFF_ACCOUNT_ROLES).eq('status', 'active').order('first_name'));
  const sharedStaffProfiles = () => {
    // Round five: when this person is known, the staff read is kept for 90 s like the people list (same person, View-as state and write count), so Place Order
    // reuses the one the early start made instead of asking again when its own lists open. A failed or error answer is not kept.
    const kept = warmPut('staff-profiles', staffProfilesRead, PEOPLE_TTL_MS);
    if (kept) {
      const forget = () => { if (warmed.get('staff-profiles') === kept) warmed.delete('staff-profiles'); };
      kept.p.then((res) => { if (!res || res.error) forget(); }, forget);
      return kept.p;
    }
    if (staffFlight) return staffFlight;
    const p = staffProfilesRead();
    staffFlight = p; const done = () => { if (staffFlight === p) staffFlight = null; }; p.then(done, done);
    return p;
  };
  const sharedStaffRows = async (keep) => { try { const res = await sharedStaffProfiles(); return res && !res.error && Array.isArray(res.data) ? { data: res.data.filter(keep), error: null } : null; } catch (e) { return null; } };
  const fileRead = (key, fn) => {
    const who = nav.userId() || pendingAuthId || '';
    const k = storedKey(key);
    if (!CARRY_KEY.test(k)) return early.read(who, k, fn, nav);
    const owner = ownerOf(who);
    if (viewAsKey || viewAsGen !== navViewAsGen) return early.read(who, k, fn, nav);   // View-as, or this page started under another View-as state: nothing kept
    const held = carry.get(owner, k);
    if (held) return early.read(who, k, () => held, nav);
    const read = early.read(who, k, fn, nav);
    carry.keep(owner, k, read);
    return read;
  };
  const meFrom = (who) => profile.load(who, async () => {
      const raw = ok(await sb.rpc('my_profile'));   // profiles row only; user_metadata is never a role
      if (!raw) return { id: who.id, email: who.email || '', firstName: '', lastName: '', role: '', status: 'unprovisioned', unprovisioned: true, isAdmin: false };
      const p = camel(raw);
      const rs = p.role === 'Outside user' ? [...(await fileRoles()).values()] : [];
      p.fileRoles = sorted(rs.flatMap((r) => r.roles || [])); p.fileLabels = sorted(rs.map((r) => r.label));
      return p;
    });
  const me = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const ticket = ident.generation();
      const navAt = openNavId;
      const cached = ident.current();
      if (cached && cached.id && nav.userId() === authIdOf(cached)) return cached;
      const auth = await fetchAuthUser();
      const user = auth && auth.data && auth.data.user;
      if (ticket !== ident.generation() || openNavId !== navAt) continue;
      if (auth && auth.signedOut) { if (ticket === ident.generation() && openNavId === navAt) confirmedSignOut(); return null; }
      if (!user) {
        if (realHeld()) return lastHeld;
        return null;
      }
      if (nav.userId() !== user.id) {
        if (ticket !== ident.generation() || openNavId !== navAt) continue;
        profile.begin();
        ident.forget();
        if (!openingNav && !early.adopt(nav, user.id, ticket, ident.generation())) continue;
      }
      const raw = await meFrom(user);
      if (ticket !== ident.generation() || openNavId !== navAt) continue;
      const loaded = await asSessionPerson(user, raw);
      if (ticket !== ident.generation() || openNavId !== navAt || !loaded || authIdOf(loaded) !== user.id) continue;
      const kept = ident.hold(loaded, ticket);
      if (kept) return remember(kept);
      return kept;
    }
    return realHeld() ? lastHeld : null;
  };
  function attachScheduled(d) {
    if (!d || (!d.scheduledAt && !d.scheduledLocation)) return d;
    const at = d.scheduledAt ? String(d.scheduledAt).replace(' ', 'T').slice(0, 16) : '';
    d.scheduledClosing = { at, location: d.scheduledLocation || '', officeId: d.scheduledOfficeId || null, officeName: '', note: d.scheduledNote || '', confirmedByRole: d.scheduledByRole || '', confirmedAt: d.scheduledConfirmedAt || null };
    return d;
  }
  async function fetchDeal(id) {
    const got = await gatherReads({
      roles: fileRoles,
      parties: parties,
      // MF-156b: the scheduling columns come from deal_schedule_fields (own side only for a buyer or seller), read alongside the row
      row: async () => { const box = { id }; const [r] = await Promise.all([sb.from('deals').select(DEAL_READ_COLS).eq('id', id).single(), withScheduleFields(sb, camel, box)]); const { id: _sid, ...sched } = box; return { ...camel(fileRow(r, ok)), ...sched }; },
      contacts: async () => ok(await sb.rpc('deal_contacts', { p_deal: id })) || [],
      sales: () => salesMap(id),
      titles: () => titles(id),
      entities: async () => ok(await sb.rpc('deal_entities', { p_deal: id })) || [],
      source: async () => ok(await sb.rpc('deal_source', { p_deal: id })) || [],
      procs: () => processorNames(),
    });
    const d = got.row;
    // John, Nov 9: the file's Transaction Coordinator (deals.tc_user_id) is looked up with the same one-shot by-id name read
    const nm = await withProcessorNames([d, { processorId: d.tcUserId || null }, { processorId: d.preprocessorUserId || null }], new Map(got.procs));
    Object.assign(d, processorFields(d, nm)); d.tcUserId = d.tcUserId || null; d.tcName = d.tcUserId ? (nm.get(d.tcUserId) || '') : '';
    d.preprocessorUserId = d.preprocessorUserId || null; d.preprocessorName = d.preprocessorUserId ? (nm.get(d.preprocessorUserId) || '') : '';
    d.participants = got.contacts.map((r) => ({ id: r.participant_id, dealId: r.deal_id, contactId: r.contact_id, role: r.role,
      contact: { id: r.contact_id, profileId: r.profile_id, firstName: r.first_name, lastName: r.last_name, company: r.company, email: r.email, phone: r.phone, contactHidden: r.contact_hidden } }));
    const ct = await types(d.participants.map((p) => p.contactId)); d.participants.forEach((p) => { p.contact.contactType = ct.get(p.contactId) || null; });
    Object.assign(d, salesFields(got.sales.get(id))); d.county = d.county || ''; d.fileTitle = got.titles.get(id) || '';
    const ents = new Map(got.entities.map((r) => [r.participant_id, { name: r.name, type: r.entity_type || '', repName: r.rep_name || '', repTitle: r.rep_title || '', repPhone: r.rep_phone || '', repEmail: r.rep_email || '' }]));
    d.participants.forEach((p) => { p.entity = ents.get(p.id) || null; });
    d.fileTitle = fileTitleOf(d.participants) || d.fileTitle || '';
    const src = got.source[0]; d.sourceOfBusiness = src ? src.value : ''; d.sourceOfBusinessLabel = src ? src.label : '';
    attachScheduled(d);
    // Who CLA represents (deals.cla_representation, migration 20261109150000): shown to CLA staff only; null = not recorded
    if (ident.current() && ident.current().role === 'Outside user') { d.claRepresentation = null; d.claRepresentationLabel = ''; d.closerName = ''; d.closerProfileId = null; } else { d.claRepresentation = d.claRepresentation || null; d.claRepresentationLabel = claRepresentationLabel(d.claRepresentation); d.closerName = d.closerName || ''; d.closerProfileId = d.closerProfileId || null; }
    return maskOtherSide(withRole(d, got.roles.get(d.id), got.parties));   // MF-156: a buyer or seller gets only their own side's scheduling
  }
  // MF-152 flake (Dec 17 2026): the file header read often STARTS while the sign-in check of this navigation is still running. A navigation that
  // does the full check (first page after sign-in, or after any save, which drops the held person) forgets the remembered person first, so
  // ident.current() is null until the profile is back. The header then skipped the person's role on the file (myRole null: "null on this file"),
  // and that header is kept for 30 s, so the task page did not know a buyer or seller was a client and MF-152 sent them to the task list.
  // When nobody is remembered yet, wait for the same profile read the sign-in check uses (shared, no extra request) instead of guessing.
  async function shellViewer() {
    const cur = ident.current();
    if (cur) return cur;
    const id = nav.userId() || pendingAuthId || (lastHeld && authIdOf(lastHeld)) || '';
    if (!id) return null;
    try {
      const raw = await meFrom({ id });
      if (!raw) return null;
      return raw.id === id ? raw : await asSessionPerson({ id }, raw);
    } catch (e) { return null; }
  }
  async function fetchFileShell(id) {
    // Nov 11 (e2e-roles): the pinned staff file header shows the buyer / seller title. The shell used to leave it blank, so the
    // header lost the names on every tab but Overview and Contacts. One deal_file_titles read runs alongside; a failed read leaves it blank.
    const box = { id };   // MF-156b: scheduling columns via deal_schedule_fields, read alongside
    const [raw, names, tt] = await Promise.all([sb.from('deals').select(DEAL_READ_COLS).eq('id', id).single(), processorNames(), titles(id).catch(() => new Map()), withScheduleFields(sb, camel, box)]);
    const { id: _sid, ...sched } = box; const row = { ...camel(fileRow(raw, ok)), ...sched };
    const nm = await withProcessorNames([row, { processorId: row.tcUserId || null }, { processorId: row.preprocessorUserId || null }], new Map(names));
    Object.assign(row, processorFields(row, nm)); row.tcUserId = row.tcUserId || null; row.tcName = row.tcUserId ? (nm.get(row.tcUserId) || '') : '';
    row.preprocessorUserId = row.preprocessorUserId || null; row.preprocessorName = row.preprocessorUserId ? (nm.get(row.preprocessorUserId) || '') : '';
    row.address = `${row.street}, ${row.city}, ${row.state} ${row.zip}`;
    attachScheduled(row);
    row.participants = [];
    row.salesPeople = [];
    row.salesPersonIds = [];
    row.county = row.county || '';
    row.fileTitle = tt.get(row.id) || '';
    row.sourceOfBusiness = '';
    row.sourceOfBusinessLabel = '';
    const who = await shellViewer();
    if (who && who.role === 'Outside user') {
      row.closerName = ''; row.closerProfileId = null;
      const roles = await fileRoles();
      return maskOtherSide(withRole(row, roles.get(row.id), new Map()));   // MF-156
    }
    row.closerName = row.closerName || ''; row.closerProfileId = row.closerProfileId || null;
    return withRole(row, null, new Map());
  }
  // Nov 13: newest first in the query itself. The API returns at most 1,000 rows, and an unordered read of a file with more
  // than that (the walkthrough's test file has about 1,300 uploads) left out the newest documents, so a fresh upload never appeared.
  // Documents speed (Dec 3 2026): only the columns a document list row uses (no title-package or policy columns), so the read sends less.
  const DOC_LIST_COLS = 'id,deal_id,name,description,mime_type,size_bytes,storage_path,visibility,uploaded_by,created_at,folder_id,doc_type,wire_instructions,shared_with_client,shared_with_client_by,shared_with_client_at,shared_with_seller,shared_with_seller_by,shared_with_seller_at,email_attachment_key';
  const rawDocs = async (id) => camel(ok(await sb.from('documents').select(DOC_LIST_COLS).eq('deal_id', id).order('created_at', { ascending: false })));
  // Documents speed: a count is a count query (RLS decides which rows count, same as the list), not every row read and counted here.
  // The API returns at most 1,000 rows, so counting the rows of a big file was also wrong. null = the server sent no count (use the rows).
  const DOC_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const docFolderFilter = (q, folderId) => (folderId === '' ? q.is('folder_id', null) : (folderId ? q.eq('folder_id', folderId) : q));
  const docCount = async (dealId, folderId) => {
    const r = await docFolderFilter(sb.from('documents').select('id', { count: 'exact', head: true }).eq('deal_id', dealId), folderId);
    if (r && r.error) throw new Error(r.error.message);
    return r && typeof r.count === 'number' ? r.count : null;
  };
  // One page of a file's documents, newest first (id breaks ties so pages never overlap), with the total for the same filter.
  // from: 'sent' = uploaded by this person, 'received' = by anyone else or not recorded (the page's Sent / Received tabs).
  const docPage = async (dealId, { folderId, from, who, offset, limit }) => {
    let q = docFolderFilter(sb.from('documents').select(DOC_LIST_COLS, { count: 'exact' }).eq('deal_id', dealId), folderId);
    if (from === 'sent') q = q.eq('uploaded_by', who);
    else if (from === 'received') q = q.or('uploaded_by.is.null,uploaded_by.neq.' + who);
    const r = await q.order('created_at', { ascending: false }).order('id', { ascending: true }).range(offset, offset + limit - 1);
    const rows = camel(ok(r)) || [];
    return { rows, total: typeof r.count === 'number' ? r.count : null };
  };
  const a = {
    mode: 'supabase',
    // ---- auth (real logins; the dev picker and ?as= links are mock-only and ignored in this mode) ----
    async listDevUsers() { return []; },
    async listDemoPersonas() { return camel(ok(await sb.rpc('list_demo_personas')) || []); },
    async startDemoView(userId) { const r = camel(ok(await sb.rpc('start_demo_view', { p_target: userId }))); setViewAs('started', 0, ''); signalViewAs(); return r; },
    async stopDemoView() { const r = camel(ok(await sb.rpc('stop_demo_view'))); setViewAs('stopped', 0, ''); signalViewAs(); return r; },
    async demoViewStatus() { return noteDemo(await fileRead('demo', async () => camel(ok(await sb.rpc('demo_view_status')) || { active: false }))); },
    async requestVoicePass(action) {
      const res = await sb.functions.invoke('voice-token', { body: { action: action === 'mint' ? 'mint' : 'check' } });
      if (res.error) {
        let message = 'Voice is not available on this sign-in.';
        let status = 0;
        try { const body = await res.error.context.json(); if (body && typeof body.error === 'string' && body.error.length < 200 && !/xai-|bearer|api[_-]?key/i.test(body.error)) message = body.error; status = res.error.context.status || 0; } catch (e) { /* keep the generic line */ }
        return { ok: false, status, message };
      }
      return { ok: true, status: 200, data: res.data || {} };
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); return me(); },
    // FF-073b (Janine, Nov 12): the reset link opens the portal the person is using (testportal.clatitle.com on TEST), not the old GitHub address.
    async requestPasswordReset(email) { const { error } = await sb.auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo: resetRedirect() }); if (error) throw new Error(error.message); return { ok: true }; },
    async updatePassword(password) { const { data, error } = await sb.auth.updateUser({ password: String(password || '') }); if (error) throw new Error(/insufficient_aal|AAL2/i.test(`${error.code || ''} ${error.message || ''}`) ? 'Enter your Google Authenticator code first, then choose a new password. Reload this page to see the code screen.' : error.message); return data; },
    async provisionPortalUser(input) { return ok(await sb.rpc('provision_portal_user', { p_user: input.userId, p_role: input.role, p_first: input.firstName, p_last: input.lastName || '' })); },
    async submitPortalFeedback(body, page) { return ok(await sb.rpc('submit_portal_feedback', { p_body: body, p_page: page || '' })); },
    async listPortalFeedback() { return ok(await sb.rpc('list_portal_feedback')) || []; },
    async updateMyProfile(patch = {}) {
      if (patch.role != null || patch.isAdmin != null || patch.status != null) throw new Error('Role and access are assigned by an administrator.');
      const row = {};
      if (patch.firstName != null) row.first_name = String(patch.firstName); if (patch.lastName != null) row.last_name = String(patch.lastName); if (patch.phone != null) row.phone = String(patch.phone);
      const auth = await readAuthUser(); const user = auth && auth.data && auth.data.user; if (auth && auth.signedOut || !user) throw new Error('Please sign in.');
      if (Object.keys(row).length) ok(await sb.from('profiles').update(row).eq('id', user.id));
      dropHeld(); profile.begin(); ident.forget(); return me();
    },
    async getSession() {
      const ticket = ident.generation();
      const navAt = openNavId;
      const auth = await fetchAuthUser();
      const user = auth && auth.data && auth.data.user;
      if (ticket !== ident.generation() || openNavId !== navAt) return null;
      if (auth && auth.signedOut) { confirmedSignOut(); return null; }
      if (!user) return realHeld() ? lastHeld : null;
      const cached = ident.current();
      if (cached && authIdOf(cached) === user.id && nav.userId() === user.id) return cached;
      if (ticket !== ident.generation() || openNavId !== navAt) return null;
      profile.begin();
      if (!openingNav && !early.adopt(nav, user.id, ticket, ident.generation())) return null;
      const raw = await meFrom(user);
      const loaded = ticket === ident.generation() && openNavId === navAt ? await asSessionPerson(user, raw) : null;
      if (ticket !== ident.generation() || openNavId !== navAt || !loaded || authIdOf(loaded) !== user.id) return realHeld() && lastHeld.id === (user && user.id) ? lastHeld : null;
      const kept = ident.hold(loaded, ticket);
      if (kept) return remember(kept);
      return realHeld() && lastHeld.id === user.id ? lastHeld : null;
    },
    authGeneration() { return ident.generation(); },
    async signOut() { signedOut = true; dropHeld(); if (notifUnsub) { try { notifUnsub(); } catch (e) { /* ignore */ } notifUnsub = null; } dropAuth(); await sb.auth.signOut(); },
    async resetDemoData() {},
    async getMyProfile() { return me(); },
    // John, Nov 2 (migration 23): file titles from deal_file_titles(p_deal) = the buyers' / sellers' last names the caller may see, in the order added
    // ---- examples of the pattern ----
    // status tabs (Open / Closed / On Hold / Cancelled / All): filter server-side, same contract as the mock (status missing or 'All' = every order)
    // Matt, Nov 2: + partyNames (search by name) and overdueTasks (filter) from deal_list_extras() (migration 16; RLS-scoped like the rest)
    async listDeals({ status } = {}) {
      let q = sb.from('deals').select(DEAL_READ_COLS); if (status && status !== 'All') q = q.eq('status', status);
      const got = await gatherReads({
        roles: fileRoles,
        parties: parties,
        extras: async () => ok(await sb.rpc('deal_list_extras')) || [],
        sales: () => salesMap(),
        titles: () => titles(),
        procs: () => processorNames(),
        // MF-156b: then the scheduling columns for those files from deal_schedule_fields (chunks of 1000)
        rows: async () => withScheduleFields(sb, camel, camel(ok(await q.order('open_date', { ascending: false }).order('file_number', { ascending: false }))) || []),
      });
      const ex = new Map(got.extras.map((r) => [r.deal_id, r]));
      const pn = await withProcessorNames(got.rows, new Map(got.procs));
      return got.rows.map((d) => maskOtherSide({ ...withRole(d, got.roles.get(d.id), got.parties),
        address: `${d.street}, ${d.city}, ${d.state} ${d.zip}`, displayName: propertyAddressOf(d), county: d.county || '', fileTitle: got.titles.get(d.id) || '', partyNames: (ex.get(d.id) || {}).party_names || [], overdueTasks: (ex.get(d.id) || {}).overdue_tasks || 0, ...salesFields(got.sales.get(d.id)), ...processorFields(d, pn) }));
    },
    async loadDashboard(opts = {}) {
      const raw = await fetchDashboard(sb, opts);
      const extra = indexDashboardExtras(raw);
      let taskRows = (raw.taskRows || []).map(shapeDashboardTask);
      let u = ident.current() || await me();
      if ((!u || !u.id) && realHeld()) u = lastHeld;
      const staff = !!(u && (u.isAdmin || runsOrdersCI(u)));
      // The open-task page does not include a buyer or seller who already finished. Their copy is
      // still part of the party task until everyone on that side has finished (MF-057).
      if (staff && (opts.taskStatus || 'open') === 'open' && taskRows.length) {
        const ids = [...new Set(taskRows.map((t) => t.dealId).filter(Boolean))].slice(0, 100);
        if (ids.length) {
          try {
            const doneRead = await sb.from('tasks').select(DASHBOARD_TASK_COLUMNS).in('deal_id', ids).eq('status', 'done').in('assigned_role', PARTY_TASK_ROLES).limit(200);
            if (doneRead && !doneRead.error && Array.isArray(doneRead.data)) taskRows = taskRows.concat(partyTaskCopiesStillOpen(taskRows, doneRead.data.map(shapeDashboardTask)));
          } catch (e) { /* the file count still comes from dashboard_file_task_counts */ }
        }
      }
      if (!staff && taskRows.length) {
        const ids = [...new Set(taskRows.map((t) => t.dealId).filter(Boolean))];
        const onFile = new Map(await Promise.all(ids.map(async (id) => [id, await viewerOnFile(sb, id, u)])));
        taskRows = taskRows.map((t) => {
          const f = onFile.get(t.dealId) || { participantIds: [], roles: [] };
          const shaped = mapHostedTaskList([{ ...t, deal_id: t.dealId }], u, [], { myParticipantIds: f.participantIds, fileRoles: f.roles })[0];
          return { ...shaped, deal: t.deal, dealId: t.dealId };
        });
      } else if (u) {
        taskRows = taskRows.map((t) => ({ ...mapHostedTaskList([t], u, [], {})[0], deal: t.deal, dealId: t.dealId }));
      }
      const today = new Date().toISOString().slice(0, 10);
      taskRows.forEach((t) => { t.overdue = !!(t.dueDate && t.dueDate < today && ['todo', 'in_progress', 'blocked'].includes(t.status)); });
      const openRows = decorateDashboardDeals(raw.openRows, extra, taskRows);
      const otherRows = decorateDashboardDeals(raw.otherRows, extra, taskRows);
      return { openRows, openTotal: raw.openTotal, otherRows, otherTotal: raw.otherTotal, closedTotal: raw.closedTotal, tasks: taskRows, taskTotal: raw.taskTotal, limit: opts.openLimit };
    },
    // participants come from deal_contacts() (migration 13): the other side's agent/client keep their names but phone/email are blank for outside users
    async getDeal(id) { return fetchDeal(id); },
    async readDeal(id) { return fileRead('deal:' + id, () => fetchDeal(id)); },
    async readFileShell(id) { return fileRead('shell:' + id, () => fetchFileShell(id)); },
    // John, Nov 2 (migration 19): several salespeople per order; the Processor and Admins add/remove them (RPCs check the role + file access)
    // MF-065: every active staff login with the Preprocessor role (same demo scope and email column as listProcessors).
    async listPreprocessors() {
      const u = await me();
      const shape = (res) => (camel(ok(res)) || []).filter((p) => !!p.isDemo === !!(u && u.isDemo)).map((p) => { const n = tidyPersonName(p); return { id: p.id, firstName: n.firstName, lastName: n.lastName, name: n.name, email: p.email || '', role: p.role, status: p.status }; });
      const shared = await sharedStaffRows((p) => p.role === 'Preprocessor');   // the one staff read Place Order shares (null = ask on our own, as before)
      if (shared) return shape(shared);
      const res = await sb.from('profiles').select('id, first_name, last_name, email, role, status, is_demo').eq('role', 'Preprocessor').eq('status', 'active').order('first_name');
      if (!res.error) return shape(res);
      return shape(await sb.from('profiles').select('id, first_name, last_name, role, status, is_demo').eq('role', 'Preprocessor').eq('status', 'active').order('first_name'));
    },
    async listActiveStaff() {
      const u = await me();
      const closerRoles = new Set(CLOSER_STAFF_ROLES);
      const shared = await sharedStaffRows((p) => closerRoles.has(p.role));
      const byName = (a1, b1) => String(a1.last_name || '').localeCompare(String(b1.last_name || '')) || String(a1.first_name || '').localeCompare(String(b1.first_name || ''));
      const rows = camel(shared ? [...shared.data].sort(byName) : ok(await sb.from('profiles').select('id, first_name, last_name, role, status, is_demo').in('role', CLOSER_STAFF_ROLES).eq('status', 'active').order('last_name').order('first_name'))) || [];
      return rows.filter((p) => !!p.isDemo === !!(u && u.isDemo)).map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, role: p.role, status: 'active' }));
    },
    async listProcessors() {
      const u = await me();
      const shape = (res) => (camel(ok(res)) || []).filter((p) => !!p.isDemo === !!(u && u.isDemo)).map((p) => { const n = tidyPersonName(p); return { ...p, firstName: n.firstName, lastName: n.lastName, name: n.name }; });
      const narrow = () => sb.from('profiles').select('id, first_name, last_name, role, status, is_demo').in('role', PROCESSOR_PICK_ROLES).eq('status', 'active').order('first_name');
      const ownWide = () => sb.from('profiles').select('id, first_name, last_name, email, role, status, is_demo').in('role', PROCESSOR_PICK_ROLES).eq('status', 'active').order('first_name');
      const wide = () => sharedStaffRows(() => true).then((shared) => shared || ownWide());   // the one staff read Place Order shares, else our own as before
      let timer;
      const raced = await new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 2000);
        Promise.resolve(wide()).then((res) => resolve(res), () => resolve(null));
      });
      if (timer) clearTimeout(timer);
      if (raced && !raced.error) return shape(raced);
      return shape(await narrow());
    },
    // John, Nov 2 (migration 20): Place Order. Open Date (backdating OK, never future), any US state, EMD amount / due date; the DB re-checks all of it.
    async createDeal(input) {
      // Refinance (John, Nov 3): no purchase price / EMD; migration 32 (private.deal_refi_guard) refuses them, and sellers / realtors / a TC on the file
      const refi = input.transactionType === 'Refinance';
      if (!String(input.county || '').trim()) { const { autoCounty } = await import('./county-auto.js?v=202612080470'); input = { ...input, county: (await autoCounty(input)).county }; }   // live40: county from the ZIP when left blank (no schema change)
      const { data: { user } } = await sb.auth.getUser();
      const row = { street: input.street, city: input.city, state: String(input.state || '').toUpperCase(), zip: input.zip || '', county: String(input.county || '').trim(), transaction_type: input.transactionType || 'Purchase',
        open_date: input.openDate || officeDate(), closing_date: input.closingDate || null, ...(input.disbursementDate ? { disbursement_date: input.disbursementDate } : {}), purchase_price: refi ? null : moneyAmount(input.purchasePrice), loan_amount: moneyAmount(input.loanAmount),
        emd_amount: refi ? null : moneyAmount(input.emdAmount), ...(!refi && input.emdAdditionalAmount !== undefined && input.emdAdditionalAmount !== '' && input.emdAdditionalAmount !== null ? { emd_additional_amount: moneyAmount(input.emdAdditionalAmount) } : {}), emd_due_date: refi ? null : input.emdDueDate || null, notes: input.notes || '', processor_id: input.processorId || null, preprocessor_user_id: input.preprocessorUserId || null, created_by: user.id,
        lender_name: input.lenderName || '', lender_contact: input.lenderContact || '', lender_phone: input.lenderPhone || '', lender_email: String(input.lenderEmail || '').trim().toLowerCase(), loss_payee_name: input.lossPayeeName || '',
        primary_residence: refi || String(input.state || '').toUpperCase() !== 'MD' ? '' : String(input.primaryResidence || ''), first_time_buyer: refi || String(input.state || '').toUpperCase() !== 'MD' ? '' : String(input.firstTimeBuyer || '') };   // Maryland purchases only (John, Nov 6)
      if (input.tcUserId) row.tc_user_id = input.tcUserId;   // John, Nov 9: blank = the database auto-assigns (a TC who opens it, else the agents' team TC)
      if (String(input.closerName || '').trim() || input.closerProfileId) { row.closer_name = String(input.closerName || ''); row.closer_profile_id = input.closerProfileId || null; }
      if (input.closingTime) row.closing_time = String(input.closingTime);
      if (input.claRepresentation !== undefined) row.cla_representation = claRepresentationCode(input.claRepresentation);   // Both / Buyer only / Seller only; absent = not recorded
      const wrote = lenderColumnWrite(input); if (wrote) { row.lender_address = wrote.lenderAddress; row.cpl_address = wrote.cplAddress; row.cpl_same_as_lender = wrote.cplSameAsLender; row.mortgage_broker_name = wrote.mortgageBrokerName; }
      const broker = brokerageContact(input);
      const brokerAny = !!(broker.mortgageBrokerContact || String(input.mortgageBrokerPhone || '').trim() || broker.mortgageBrokerEmail || broker.mortgageBrokerAddress);
      if (brokerAny) {
        const brokerErr = brokerageContactError(input);
        if (brokerErr) throw new Error(brokerErr);
        row.mortgage_broker_contact = broker.mortgageBrokerContact; row.mortgage_broker_phone = broker.mortgageBrokerPhone; row.mortgage_broker_email = broker.mortgageBrokerEmail; row.mortgage_broker_address = broker.mortgageBrokerAddress;
      }
      if (input.parcelId !== undefined || input.parcelIds !== undefined) { const parcels = parcelInput(input); row.parcel_id = parcels.parcelId || ''; row.parcel_ids = parcels.parcelIds; }
      const earnest = earnestDealPatch(input, { refinance: refi }); if (Object.keys(earnest.financial).length) row.financial = earnest.financial;
      let d; try { d = camel(ok(await sb.from('deals').insert(row).select(DEAL_READ_COLS).single())); } catch (e) { throw brokerageColumnMiss(e); }
      await withScheduleFields(sb, camel, d);   // MF-156b
      if (String(input.sourceOfBusiness || '').trim()) ok(await sb.rpc('set_deal_source', { p_deal: d.id, p_source: input.sourceOfBusiness }));   // migration 31 (staff-only table)
      const ids = [].concat(input.salesIds || []).filter(Boolean); if (ids.length) ok(await sb.rpc('set_deal_sales_people', { p_deal: d.id, p_sales: ids }));
      return { ...d, address: `${d.street}, ${d.city}, ${d.state} ${d.zip}` }; },
    async updateDeal(id, patch) {
      const map = { street: 'street', city: 'city', state: 'state', zip: 'zip', county: 'county', openDate: 'open_date', closingDate: 'closing_date', disbursementDate: 'disbursement_date', purchasePrice: 'purchase_price', loanAmount: 'loan_amount',
        emdAmount: 'emd_amount', emdAdditionalAmount: 'emd_additional_amount', emdDueDate: 'emd_due_date', lenderName: 'lender_name', lenderContact: 'lender_contact', lenderEmail: 'lender_email', lenderPhone: 'lender_phone', lossPayeeName: 'loss_payee_name', notes: 'notes', processorId: 'processor_id', preprocessorUserId: 'preprocessor_user_id', tcUserId: 'tc_user_id', primaryResidence: 'primary_residence', firstTimeBuyer: 'first_time_buyer', closerName: 'closer_name', closerProfileId: 'closer_profile_id', closingTime: 'closing_time',
        buyerSignStatus: 'buyer_sign_status', sellerSignStatus: 'seller_sign_status', buyerSignedOn: 'buyer_signed_on', sellerSignedOn: 'seller_signed_on', buyerPlaceKind: 'buyer_place_kind', sellerPlaceKind: 'seller_place_kind', buyerOfficeId: 'buyer_office_id', sellerOfficeId: 'seller_office_id', buyerSigningDate: 'buyer_signing_date', sellerSigningDate: 'seller_signing_date', buyerSigningTime: 'buyer_signing_time', sellerSigningTime: 'seller_signing_time', buyerManualStreet: 'buyer_manual_street', buyerManualCity: 'buyer_manual_city', buyerManualState: 'buyer_manual_state', buyerManualZip: 'buyer_manual_zip', sellerManualStreet: 'seller_manual_street', sellerManualCity: 'seller_manual_city', sellerManualState: 'seller_manual_state', sellerManualZip: 'seller_manual_zip', closingManualStreet: 'closing_manual_street', closingManualCity: 'closing_manual_city', closingManualState: 'closing_manual_state', closingManualZip: 'closing_manual_zip' };
      const money = new Set(['purchase_price', 'loan_amount', 'emd_amount', 'emd_additional_amount']); const dates = new Set(['open_date', 'closing_date', 'disbursement_date', 'emd_due_date']); const row = {};
      for (const [k, col] of Object.entries(map)) if (patch[k] !== undefined) { const v = patch[k];
        row[col] = money.has(col) ? moneyAmount(v) : dates.has(col) || col === 'processor_id' || col === 'preprocessor_user_id' || col === 'tc_user_id' || col === 'closer_profile_id' ? (v || null) : v; }
      if (row.open_date === null) delete row.open_date;
      if (row.closing_time != null) { const t = String(row.closing_time).trim(); if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error('Enter a time as HH:MM, or clear it.'); row.closing_time = t; }
      if (patch.claRepresentation !== undefined) row.cla_representation = claRepresentationCode(patch.claRepresentation);   // '' = not recorded (null)
      if (patch.parcelId !== undefined || patch.parcelIds !== undefined) { const parcels = parcelInput(patch); row.parcel_id = parcels.parcelId || ''; row.parcel_ids = parcels.parcelIds; }
      if (earnestTouched(patch)) {   // the deposit already paid to the seller stays unless this save changes it, and can never be more than the deposit
        const cur = ok(await sb.from('deals').select('emd_amount,emd_additional_amount,financial').eq('id', id).maybeSingle()) || {}; const kept = cur.financial && typeof cur.financial === 'object' ? cur.financial : {};
        const earnest = earnestDealPatch({ emdToSeller: kept.emdToSeller, ...patch }, { refinance: false, emdAmount: emdTotalOf(patch.emdAmount !== undefined ? moneyAmount(patch.emdAmount) : cur.emd_amount, patch.emdAdditionalAmount !== undefined ? moneyAmount(patch.emdAdditionalAmount) : cur.emd_additional_amount) }); row.financial = earnest.financial; }
      if (lenderColumnsTouched(patch)) { const x = lenderExtras(patch);
        if (patch.lenderAddress !== undefined) row.lender_address = x.lenderAddress;
        if (patch.cplAddress !== undefined || patch.cplSameAsLender !== undefined) row.cpl_address = x.cplAddress;
        if (patch.cplSameAsLender !== undefined) row.cpl_same_as_lender = x.cplSameAsLender;
        if (patch.mortgageBrokerName !== undefined) row.mortgage_broker_name = x.mortgageBrokerName; }
      const brokerWrote = brokerageWrite({}, patch);
      if (brokerWrote && brokerWrote.error) throw new Error(brokerWrote.error);
      if (brokerWrote && brokerWrote.values) {
        const v = brokerWrote.values;
        if (v.mortgageBrokerName !== undefined) row.mortgage_broker_name = v.mortgageBrokerName;
        if (v.mortgageBrokerContact !== undefined) row.mortgage_broker_contact = v.mortgageBrokerContact;
        if (v.mortgageBrokerPhone !== undefined) row.mortgage_broker_phone = v.mortgageBrokerPhone;
        if (v.mortgageBrokerEmail !== undefined) row.mortgage_broker_email = v.mortgageBrokerEmail;
        if (v.mortgageBrokerAddress !== undefined) row.mortgage_broker_address = v.mortgageBrokerAddress;
      }
      if (patch.state !== undefined && String(patch.state || '').toUpperCase() !== 'MD') { row.primary_residence = ''; row.first_time_buyer = ''; }
      if (patch.lenderHistory !== undefined) row.lender_history = Array.isArray(patch.lenderHistory) ? patch.lenderHistory.slice(0, 20) : [];
      if (Object.keys(row).length) { try { ok(await sb.from('deals').update(row).eq('id', id)); } catch (e) { throw brokerageColumnMiss(e); } }
      if (patch.sourceOfBusiness !== undefined) ok(await sb.rpc('set_deal_source', { p_deal: id, p_source: patch.sourceOfBusiness || '' }));
      if (patch.salesIds !== undefined) ok(await sb.rpc('set_deal_sales_people', { p_deal: id, p_sales: [].concat(patch.salesIds || []) }));
      return a.getDeal(id); },
    // FF-050: staff who can already edit the file may change its number. New files still get a number from the database. The activity note is written by the database trigger.
    async updateFileNumber(id, fileNumber) {
      const cleaned = cleanFileNumber(fileNumber); if (!cleaned.ok) throw new Error(cleaned.error);
      let saved;
      try { saved = ok(await sb.from('deals').update({ file_number: cleaned.value }).eq('id', id).select('id, file_number').maybeSingle()); }
      catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/already on another file|Enter a file number|up to 40 characters|these marks only/i.test(msg)) throw new Error(msg);
        if (/duplicate key|unique constraint|23505/i.test(msg)) throw new Error(FILE_NUMBER_TAKEN);
        throw new Error('The file number was not saved. Check the number and try again.');
      }
      if (!saved || !saved.id) throw new Error('Order not found.');
      dropFileReads();
      return a.getDeal(id); },
    // contacts: unique email (contacts_email_uq). An existing email is reused (CONTACT-REUSE-1); no login or invite is sent.
    async findContactByEmail(email) {
      const want = normContactEmail(email);
      if (!want) return null;
      let rows = [];
      try { rows = camel(ok(await sb.from('contacts').select('*').eq('email', want))) || []; }
      catch (e) { rows = []; }
      let hit = existingContactByEmail(rows, want);
      if (hit) return hit;
      try { rows = camel(ok(await sb.rpc('contact_directory', { p_search: want }))) || []; }
      catch (e) { rows = []; }
      return existingContactByEmail(rows, want);
    },
    async createContact(input) {
      const row = contactInsertRow(input);
      const email = normContactEmail(row.email);
      if (email) {
        const existing = await a.findContactByEmail(email);
        if (existing) return existing;
      }
      try { return camel(ok(await sb.from('contacts').insert(row).select().single())); }
      catch (e) {
        const mapped = contactTypeSaveError(e); if (mapped) throw mapped;
        if (email && isUniqueEmailError(e)) {
          const existing = await a.findContactByEmail(email);
          if (existing) return existing;
        }
        throw e;
      }
    },
    async updateContact(id, patch) {
      if (!id) throw new Error('This contact was not saved. Nothing was changed.');
      const row = {};
      for (const [k, col] of [['firstName', 'first_name'], ['lastName', 'last_name'], ['email', 'email'], ['phone', 'phone'], ['company', 'company'], ['contactType', 'contact_type']]) {
        if (!patch || patch[k] === undefined) continue;
        row[col] = k === 'contactType' ? (patch[k] || null) : k === 'email' ? String(patch[k] || '').trim().toLowerCase() : patch[k];
      }
      if (patch && patch.lenderRole !== undefined) row.lender_role = cleanLenderRole(patch.lenderRole, patch.contactType || 'lender');
      if (!Object.keys(row).length) throw new Error('Nothing to save on this contact.');
      let saved;
      try { saved = camel(ok(await sb.from('contacts').update(row).eq('id', id).select().single())); }
      catch (e) { const mapped = contactTypeSaveError(e); if (mapped) throw mapped; throw contactSaveMiss(e); }
      if (!saved || !saved.id) throw new Error('This contact was not saved. Nothing was changed.');
      assertContactSaved(patch, saved);
      dropFileReads();
      return saved;
    },
    async listLossPayeeClauses(lenderName) {
      const name = String(lenderName || '').replace(/[%_,]/g, '').trim();
      if (!name) return [];
      const rows = camel(ok(await sb.from('deals').select('lender_name, loss_payee_name, open_date').ilike('lender_name', name))) || [];
      return lossPayeeSuggestions(rows, lenderName);
    },
    // participants: the triggers (migrations 10, 11, 20) enforce outside-user roles, self-representation pairs and "TC = Transaction Coordinator accounts only"
    // Matt, Nov 3b: opts.entity = { name, type, repName, repTitle, repPhone, repEmail } on a buyer / seller row (set_participant_entity, migration 31)
    async addParticipant(dealId, contactId, role, opts = {}) {
      let cid = contactId;
      if (String(cid || '').startsWith('staff:')) cid = ok(await sb.rpc('ensure_staff_contact', { p_profile: String(cid).slice(6) }));
      const contact = camel(ok(await sb.from('contacts').select('id, first_name, last_name, email, company').eq('id', cid).maybeSingle()));
      if (!contact) throw new Error('Contact not found.');
      const onFile = (ok(await sb.rpc('deal_contacts', { p_deal: dealId })) || []).map((r) => ({ role: r.role, contactId: r.contact_id, contact: { id: r.contact_id, firstName: r.first_name, lastName: r.last_name, email: r.email, company: r.company } }));
      if (isAgentTcRole(role)) {
        const agentRole = role === 'Listing Agent TC' ? 'Listing Agent' : 'Buyer Agent';
        const self = selfTcOnOrderProblem(
          { contactId: contact.id, email: contact.email },
          onFile.filter((p) => p.role === agentRole).map((p) => ({ contactId: p.contactId, email: p.contact && p.contact.email, role: agentRole })),
          [role],
        );
        if (self) throw new Error(self);
      }
      if (sameParty(onFile, contact, role)) throw new Error(isAgentTcRole(role) ? agentTcAlreadyMessage(contact, role) : duplicatePartyMessage(contact, role));
      const p = ok(await sb.from('deal_participants').insert({ deal_id: dealId, contact_id: cid, role }).select('id').single());
      if (opts && opts.entity) ok(await sb.rpc('set_participant_entity', { p_participant: p.id, p_entity: opts.entity }));
      dropFileReads();
      return { ok: true, id: p.id };
    },
    async setParticipantEntity(dealId, participantId, entity) { return ok(await sb.rpc('set_participant_entity', { p_participant: participantId, p_entity: entity || null })); },
    async listSourceOptions() { return ok(await sb.rpc('source_of_business_options')) || []; },
    async listCoordinators() {
      const u = await me();
      // Reload speed (Dec 3 2026): the staff profiles read runs with coordinator_choices (it waited for it). Same fallback when it fails.
      const profilesP = Promise.resolve().then(() => sb.from('profiles').select('id, first_name, last_name, email, phone, is_demo, role, status').in('role', PROCESSOR_PICK_ROLES).eq('status', 'active')).then((r) => ({ rows: camel(ok(r)) || [] }), (e) => ({ failed: e }));
      const fromRpc = (ok(await sb.rpc('coordinator_choices')) || []).map((r) => camel(r));
      let profiles = [];
      try {
        const got = await profilesP; if (got.failed) throw got.failed;
        profiles = got.rows;
      } catch (e) {
        const visible = new Set((camel(ok(await sb.from('profiles').select('id'))) || []).map((p) => p.id));
        return fromRpc.filter((r) => r.contactId && visible.has(r.profileId));
      }
      const known = fromRpc.filter((r) => r.profileId && r.contactId).map((r) => ({ id: r.contactId, profileId: r.profileId, firstName: r.firstName, lastName: r.lastName, email: r.email, phone: r.phone, company: r.company }));
      const plan = coordinatorRoster(profiles, known, u);
      return plan.rows.map((r) => { const n = tidyPersonName(r); return { profileId: r.profileId, contactId: r.contactId || '', firstName: n.firstName, lastName: n.lastName, email: r.email, phone: r.phone, company: r.company, role: (profiles.find((p) => p.id === r.profileId) || {}).role }; });
    },
    async findDuplicateOrders({ street, city, state, zip, buyerIds, sellerIds } = {}) {
      const u = await me();
      if (!u || !runsOrdersCI(u)) throw new Error('Only a Processor or Admin can do this.');
      const st = String(state || '').trim().toUpperCase();
      if (!String(street || '').trim() || !String(city || '').trim() || !st) return [];
      // Speed (Dec 8 2026, round two): the files and their buyers and sellers come back in one read. If the database refuses that shape, the old two reads run instead.
      const PARTY_ROLES = ['Client-Buyer', 'Client-Seller'];
      let deals; let parts;
      const joined = await sb.from('deals').select('id, file_number, street, city, state, zip, status, deal_participants(deal_id, contact_id, role)').eq('state', st).neq('status', 'Cancelled').in('deal_participants.role', PARTY_ROLES);
      if (joined && !joined.error && Array.isArray(joined.data)) {
        const rows = camel(joined.data) || [];
        parts = rows.flatMap((d) => (d.dealParticipants || []).map((p) => ({ dealId: d.id, contactId: p.contactId, role: p.role })));
        deals = rows.map(({ dealParticipants, ...d }) => d);
      } else {
        deals = camel(ok(await sb.from('deals').select('id, file_number, street, city, state, zip, status').eq('state', st).neq('status', 'Cancelled'))) || [];
        const ids = deals.map((d) => d.id);
        parts = ids.length ? camel(ok(await sb.from('deal_participants').select('deal_id, contact_id, role').in('deal_id', ids).in('role', PARTY_ROLES))) || [] : [];
      }
      const orders = deals.map((d) => ({ id: d.id, fileNumber: d.fileNumber, street: d.street, city: d.city, state: d.state, zip: d.zip, status: d.status,
        buyerIds: parts.filter((p) => p.dealId === d.id && p.role === 'Client-Buyer').map((p) => p.contactId),
        sellerIds: parts.filter((p) => p.dealId === d.id && p.role === 'Client-Seller').map((p) => p.contactId) }));
      return duplicateOrders({ street, city, state: st, zip, buyerIds, sellerIds, orders });
    },
    async addDealSalesPerson(dealId, salesId) { ok(await sb.rpc('add_deal_sales_person', { p_deal: dealId, p_sales: salesId })); return (await a.getDeal(dealId)).salesPeople; },
    async removeDealSalesPerson(dealId, salesId) { ok(await sb.rpc('remove_deal_sales_person', { p_deal: dealId, p_sales: salesId })); return (await a.getDeal(dealId)).salesPeople; },
    // migration 46: the Title Sales Rep card on the agent Parties grid (public work contact only: name, work phone, work email)
    async listSalesRepContacts(dealId) { return (ok(await sb.rpc('agent_sales_rep_contacts', { p_deal: dealId })) || []).map((r) => ({ id: r.sales_id, name: r.name, phone: r.work_phone, email: r.work_email })); },
    async setDealSalesPeople(dealId, salesIds) { ok(await sb.rpc('set_deal_sales_people', { p_deal: dealId, p_sales: salesIds })); return (await a.getDeal(dealId)).salesPeople; },
    // contact type (migration 21): contact_directory() / deal_contacts() keep their shape; types come from contact_types(ids)
    async listAgentTcs(agentContactId) {
      if (!agentContactId) throw new Error('That person was not found. Pick someone from the list, or enter their name.');
      return camel(ok(await sb.rpc('agent_tcs', { p_agent: agentContactId }))) || [];
    },
    async linkAgentTc(agentContactId, tcContactId) {
      const id = ok(await sb.rpc('link_agent_tc', { p_agent: agentContactId, p_tc: tcContactId, p_first: '', p_last: '', p_email: '', p_phone: '', p_company: '' }));
      const rows = await a.listAgentTcs(agentContactId);
      return rows.find((r) => r.contactId === id) || { contactId: id, agentContactId };
    },
    async createAndLinkAgentTc(agentContactId, input = {}) {
      const id = ok(await sb.rpc('link_agent_tc', {
        p_agent: agentContactId, p_tc: null, p_first: input.firstName || '', p_last: input.lastName || '',
        p_email: input.email || '', p_phone: input.phone || '', p_company: input.company || '',
      }));
      const rows = await a.listAgentTcs(agentContactId);
      return rows.find((r) => r.contactId === id) || { contactId: id, agentContactId };
    },
    async unlinkAgentTc(agentContactId, tcContactId) {
      ok(await sb.rpc('unlink_agent_tc', { p_agent: agentContactId, p_tc: tcContactId }));
      return true;
    },
    // TC-ASSIGN-1: the agents a coordinator works with (the coordinator's contact record and User List > Edit user).
    // Adding or removing from that side uses link_agent_tc / unlink_agent_tc with the agent and the coordinator.
    async listTcAgents(tcContactId) {
      if (!tcContactId) throw new Error('That person was not found. Pick someone from the list, or enter their name.');
      return camel(ok(await sb.rpc('tc_agents', { p_tc: tcContactId }))) || [];
    },
    // opts.warm: Place Order takes the whole list that was started early (Orders page, the Place Order button, or the route itself), once. opts.early: that early start.
    async listContacts(search = '', opts = {}) {
      // Round four: the whole-list read (no search) is shared and kept (warmPeek): an early start, the route and the page all use one read.
      if (!search && !(opts && opts.inner)) {
        const started = warmPeek('people');
        if (started) { try { return await started; } catch (e) { /* read again below */ } }
        const e = warmPut('people', () => a.listContacts('', { inner: true }), PEOPLE_TTL_MS);
        if (e) { try { return await e.p; } catch (err) { /* read again below */ } }
      }
      // Speed (Dec 8 2026): the directory and the staff logins are read at the same time (two round trips became one).
      // Round four: the follow-up reads (the "who can I see" profiles and the contact types) are started from the directory answer as soon as it lands,
      // while the signed-in person is still being confirmed, so on a reload they overlap that check instead of waiting behind it.
      let primedFollow = null;
      const startFollow = (rowsP) => rowsP.then((res) => {
        const rows = res && !res.error && Array.isArray(res.data) ? camel(res.data) : null;
        if (!rows) return null;
        const wanted = [...new Set(rows.map((c) => c.profileId).filter(Boolean))];
        const visibleP = wanted.length ? Promise.resolve(sb.from('profiles').select('id').in('id', wanted)) : Promise.resolve([]);
        const typesP = Promise.resolve(types(rows.map((c) => c.id).filter((id) => id && !String(id).startsWith('staff:'))));
        visibleP.catch(() => {}); typesP.catch(() => {});
        return { visibleP, typesP };
      }, () => null);
      const dirP = Promise.resolve().then(() => sb.rpc('contact_directory', { p_search: search }));
      dirP.catch(() => {});
      if (!search) primedFollow = startFollow(dirP);
      const u = await me();
      const staffRead = !!(u && (runsOrdersCI(u) || u.isAdmin));
      const staffQ = staffRead ? Promise.resolve(sharedStaffRows(() => true).then((shared) => shared || sb.from('profiles').select('id, first_name, last_name, email, phone, role, status, is_demo').in('role', PROCESSOR_PICK_ROLES).eq('status', 'active'))) : null;
      if (staffQ) staffQ.catch(() => {});   // if the directory read fails, that error is the one reported; this read must not leave an unhandled rejection
      const cs = camel(ok(await dirP)) || [];
      if (staffRead) {
        const staff = camel(ok(await staffQ)) || [];
        const have = new Set(cs.map((c) => c.profileId).filter(Boolean));
        const q = String(search || '').trim().toLowerCase();
        staff.filter((p) => !!p.isDemo === !!u.isDemo && !have.has(p.id)).forEach((p) => {
          const n = tidyPersonName(p);
          const row = { id: 'staff:' + p.id, profileId: p.id, firstName: n.firstName, lastName: n.lastName, email: p.email || '', phone: p.phone || '', company: '', accountRole: p.role, needsContact: true, contactHidden: false };
          const hay = `${n.name} ${row.email} ${row.company}`.toLowerCase();
          if (!q || hay.includes(q)) cs.push(row);
        });
      }
      const wanted = [...new Set(cs.map((c) => c.profileId).filter(Boolean))];
      // Speed (Dec 8 2026, round two): the "who can I see" read and the contact types are asked together. Types are read for every directory row,
      // then only the rows that stay on the list use theirs, so the list is the same as before and one round trip is gone.
      const follow = (primedFollow && (await primedFollow)) || null;
      const [visibleRows, t] = await Promise.all(follow ? [follow.visibleP, follow.typesP] : [
        wanted.length ? sb.from('profiles').select('id').in('id', wanted) : [],
        types(cs.map((c) => c.id).filter((id) => id && !String(id).startsWith('staff:'))),
      ]);
      const visible = new Set(wanted.length ? (camel(ok(visibleRows)) || []).map((p) => p.id) : []);
      const staffIds = new Set(cs.filter((c) => String(c.id || '').startsWith('staff:')).map((c) => c.profileId));
      const real = withoutHiddenProfiles(cs, new Set([...visible, ...staffIds]));
      return real.map((c) => ({ ...c, contactType: t.get(c.id) || null }));
    },
    // messaging (migration 13): recipients = CLA staff + own side for outside users; a conversation never mixes the two sides
    // John, Nov 3 (migration 29): wire_recipients = the same list cut to the buyer(s) + staff; wireOk drives the Share Files wire mode
    async listMessageRecipients(dealId, { wire = false } = {}) {
      const w = camel(ok(await sb.rpc('wire_recipients', { p_deal: dealId }))) || []; if (wire) return w.map((r) => ({ ...r, wireOk: true }));
      const ids = new Set(w.map((r) => r.id)); return (camel(ok(await sb.rpc('message_recipients', { p_deal: dealId }))) || []).map((r) => ({ ...r, wireOk: ids.has(r.id) }));
    },
    async createThread(dealId, { subject, participantIds, body }) { return { id: ok(await sb.rpc('create_thread', { p_deal: dealId, p_subject: subject, p_participants: participantIds, p_body: body })) }; },
    // FF-137 (Francis, Dec 21 2026): a buyer or seller starts a conversation without the file's Preprocessor. Same checks as create_thread;
    // the database ignores the choice for anyone who is not a buyer or seller on the file.
    async createThreadWithoutPreprocessor(dealId, { subject, participantIds, body }) { return { id: ok(await sb.rpc('create_thread_without_preprocessor', { p_deal: dealId, p_subject: subject, p_participants: participantIds, p_body: body })) }; },
    // MF-111 (Matt, Dec 2): a buyer, seller or agent writes to the CLA Title inbox of a file that has no Processor yet (migration 20261202180000).
    async createFileInboxThread(dealId, { subject, body }) {
      const res = await sb.rpc('create_file_inbox_thread', { p_deal: dealId, p_subject: subject, p_body: body });
      if (res && res.error && /create_file_inbox_thread|PGRST202|42883/i.test(`${res.error.code || ''} ${res.error.message || ''}`)) throw new Error('Messaging CLA Title before a Processor is assigned is not turned on for this site yet. Please call or email your CLA Title contact.');
      return { id: ok(res) };
    },
    async postMessage(threadId, body) { const auth = await readAuthUser(); const user = auth && auth.data && auth.data.user; if (!user || auth.signedOut) throw new Error('Please sign in.'); return camel(ok(await sb.from('messages').insert({ thread_id: threadId, author_id: user.id, body }).select().single())); },
    // activity log: RLS returns rows to CLA staff only (migration 13)
    // FF-071b (Janine, Nov 12): the filters (type, person, from, to, text) now reach the query, and each entry gets a name and role.
    async listActivity(dealId, filters = {}) {
      const f = activityFilters(filters);
      // Dashboard reload speed (Dec 4 2026): the two log reads (everything, then the filtered rows) did not depend on each other, but ran one after the
      // other. They are sent together now. A caller that only draws the rows (`itemsOnly`) and set a filter does not need the unfiltered log at all:
      // that log only feeds the Activity page's type and person pickers, so those are then built from the rows read.
      const filtered = hasActivityFilter(f);
      const itemsOnly = filters.itemsOnly === true && filtered;
      return fileRead('activity#' + fileGen + ':' + (dealId || '') + ':' + JSON.stringify(f) + (itemsOnly ? ':items' : ''), async () => {
        const scope = (q) => (dealId ? q.eq('deal_id', dealId) : q.is('deal_id', null));
        const read = (q) => q.order('created_at', { ascending: false }).limit(300);
        const [allRes, pickedRes] = await Promise.all([
          itemsOnly ? null : read(scope(sb.from('activity_log').select('*'))),
          filtered ? read(applyActivityFilters(scope(sb.from('activity_log').select('*')), f)) : null,
        ]);
        const all = itemsOnly ? [] : (camel(ok(allRes)) || []);
        const picked = filtered ? (camel(ok(pickedRes)) || []).filter((a) => matchesActivity(a, f)) : all;
        const seen = itemsOnly ? picked : all;
        const ids = [...new Set([...seen, ...picked].map((a) => a.actorId).filter(Boolean))];
        const people = new Map(); const fileRoles = new Map();
        if (ids.length && await profileReadAllowed(sb)) {
          try { const r = await sb.from('profiles').select('id, first_name, last_name, email, role').in('id', ids); (r.data || []).forEach((p) => people.set(p.id, { name: nameOfProfile(p), role: p.role || '' })); } catch (e) { /* names fall back */ }
        }
        if (dealId && ids.length) {
          try { const r = await sb.from('deal_participants').select('role, contacts(profile_id)').eq('deal_id', dealId); (r.data || []).forEach((x) => { const pid = x.contacts && x.contacts.profile_id; if (pid && !fileRoles.has(pid)) fileRoles.set(pid, x.role); }); } catch (e) { /* roles fall back */ }
        }
        const named = withActors(seen, people, fileRoles);
        const items = picked === seen ? named : withActors(picked, people, fileRoles);
        return { items, total: items.length, types: [...new Set(seen.map((a) => String(a.action || '').split('.')[0]))].sort(), actors: actorList(named) };
      });
    },
    // Buyers, sellers, and agents never read activity_log. Their tab is the documents,
    // messages, and own tasks they can already open. A failed read is omitted, not an error.
    async listMyActivity(dealId) {
      const u = ident.current() || await me();
      if (!u) return [];
      const safe = async (read) => { try { const rows = await read(); return Array.isArray(rows) ? rows : []; } catch (e) { return []; } };
      const [docs, threads, tasks] = await Promise.all([
        safe(() => a.listDocuments(dealId)),
        safe(() => a.listThreads(dealId)),
        safe(() => a.listTasks(dealId)),
      ]);
      let names = new Map();
      try {
        const people = await a.listMessageRecipients(dealId);
        names = new Map((people || []).filter((p) => p && p.id).map((p) => [p.id, `${p.firstName || ''} ${p.lastName || ''}`.trim()]));
      } catch (e) { names = new Map(); }
      return clientActivityFrom({ user: u, documents: docs, threads, tasks, names });
    },
    // MF-061 (Matt, Nov 22): the Tasks tab opens on the file shell (no parties). The buyer and seller names for the
    // "Assigned to" column come from the same deal_contacts / deal_entities reads as the full file, once per file. A failed read leaves the role word.
    async listTaskParties(dealId) {
      return fileRead('taskparties:' + dealId, async () => {
        const [cs, es] = await Promise.all([
          dealContactsRead(sb, dealId, warmScope()).then((r) => (r && !r.error && Array.isArray(r.data) ? r.data : []), () => []),
          sb.rpc('deal_entities', { p_deal: dealId }).then((r) => (r && !r.error && Array.isArray(r.data) ? r.data : []), () => []),
        ]);
        const ents = new Map(es.map((r) => [r.participant_id, { name: r.name }]));
        return cs.map((r) => ({ id: r.participant_id, role: r.role, contactId: r.contact_id, entity: ents.get(r.participant_id) || null,
          contact: { id: r.contact_id, firstName: r.first_name, lastName: r.last_name, company: r.company } }));
      });
    },
    // tasks.form_data is NOT selectable (column grant); answers come from get_task_form for the owner / processor / coordinator / Admin only
    async listTasks(dealId) {
      const raw = fileRead('taskrows:' + dealId, () => fetchHostedTaskRows(sb, dealId));
      let u = ident.current() || await me();
      if ((!u || !u.id) && realHeld()) u = lastHeld;
      // A moved navigation or a blip is not a sign-out. Throwing here rejects the overview batch and the page reports "Please sign in."
      if (!u || !u.id) return [];
      if (nav.userId() && nav.userId() !== authIdOf(u)) return [];
      // Francis (Nov 6): a task copy for the viewer's own file-party row counts as theirs. CLA staff who run orders skip this read.
      // A one-off has no owner. The buyer's account role is Outside user; Client-Buyer is only the role on this file.
      const onFileP = (u.isAdmin || runsOrdersCI(u)) ? Promise.resolve({ participantIds: [], roles: [] }) : viewerOnFile(sb, dealId, u, warmScope());
      const got = await raw; const onFile = await onFileP;
      if (nav.userId() && nav.userId() !== authIdOf(u)) return [];
      return mapHostedTaskList(got.rows, u, got.off, { myParticipantIds: onFile.participantIds, fileRoles: onFile.roles });
    },
    // Dashboard (speed, Nov 9): listTasks for many files at once -> Map(dealId -> the same list listTasks gives). One paged tasks read
    // and one switches read instead of a tasks read and a switches read per file. The viewer's party rows and file roles
    // (viewerOnFile) are still read per file for people who do not run orders, as listTasks does.
    async listTasksForDeals(dealIds) {
      const ids = [...new Set((dealIds || []).filter(Boolean))];
      const out = new Map(ids.map((id) => [id, []]));
      if (!ids.length) return out;
      let u = ident.current() || await me();
      if ((!u || !u.id) && realHeld()) u = lastHeld;
      if (!u || !u.id) return out;
      if (nav.userId() && nav.userId() !== authIdOf(u)) return out;
      const PAGE = 1000;   // PostgREST returns at most 1000 rows per request: page until a short page
      const chunks = []; for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));   // keeps the URL short
      const rows = (await mapLimit(chunks, 4, async (part) => {
        const got = [];
        for (let from = 0; ; from += PAGE) {
          const page = ok(await sb.from('tasks').select(HOSTED_TASK_COLUMNS).in('deal_id', part).order('created_at').order('id').range(from, from + PAGE - 1)) || [];
          got.push(...page);
          if (page.length < PAGE) return got;
        }
      })).flat();
      let off = [];
      if (rows.some((t) => t.template_code)) off = (ok(await sb.from('task_template_switches').select('code').eq('enabled', false)) || []).map((r) => r.code);
      const byDeal = new Map(ids.map((id) => [id, []]));
      rows.forEach((t) => { if (byDeal.has(t.deal_id)) byDeal.get(t.deal_id).push(t); });
      const staff = u.isAdmin || runsOrdersCI(u);
      const onFile = new Map();
      if (!staff) await mapLimit(ids.filter((id) => byDeal.get(id).length), 4, async (id) => { onFile.set(id, await viewerOnFile(sb, id, u)); });
      if (nav.userId() && nav.userId() !== authIdOf(u)) return new Map(ids.map((id) => [id, []]));
      byDeal.forEach((list, id) => { const f = onFile.get(id) || { participantIds: [], roles: [] }; out.set(id, mapHostedTaskList(list, u, off, { myParticipantIds: f.participantIds, fileRoles: f.roles })); });
      return out;
    },
    async getTask(id) {
      const user = await me();
      // Speed (Dec 8 2026, round three): when the route named this task, its reads started with the route (see warmFile). They are used once, if still fresh.
      const early = warmTake('task:' + id);
      let parts = null;
      if (early) { try { parts = await early; } catch (e) { parts = null; } }
      if (!parts) parts = await readHostedTaskParts(sb, id, { scope: warmScope() });
      return fetchHostedTask(sb, id, user, parts);
    },
    // MF-122: a private note on an agent task. The table has no direct access; these two functions make the checks (owner writes; owner and CLA staff on the file read).
    async getAgentTaskNote(id) { const r = ok(await sb.rpc('get_agent_task_note', { p_task: id })); return r ? { note: r.note || '', updatedAt: r.updatedAt || null } : null; },
    async saveAgentTaskNote(id, text) { ok(await sb.rpc('save_agent_task_note', { p_task: id, p_note: cleanAgentNote(text) })); },
    async getAgentTask(id) {
      const user = await me();
      const row = await readHostedAgentTask(sb, id);
      let task = null;
      try { task = await fetchHostedTask(sb, id, user); } catch (e) { task = null; }
      const view = hostedAgentTaskView(row, task);
      view.canSubmit = !!(task && task.mine && view.status !== 'cancelled' && view.status !== 'done' && !viewOnly(user));
      return view;
    },
    async submitAgentTask(id, answers) {
      const current = await this.getAgentTask(id).catch(() => null);
      if (current && (current.code === 'agent_schedule_settlement' || current.templateCode === 'agent_schedule_settlement')) {
        ok(await sb.rpc('submit_schedule_settlement', { p_task: id, p_answers: answers || {} }));
      } else {
        await submitHostedAgentTask(sb, id, answers);
      }
      const view = await this.getAgentTask(id);
      return { ...view, status: 'done', submitted: true, canSubmit: false, answers: view.answersHidden ? null : answers };
    },
    // MF-056: buyer / seller scheduling link and the processor's settlement agent. The database queues the outbox row. Nothing is sent.
    async getPartySchedule(token) { return camel(ok(await sb.rpc('get_party_schedule', { p_token: token }))) || {}; },
    async submitPartySchedule(token, answers) { return camel(ok(await sb.rpc('submit_party_schedule', { p_token: token, p_answers: answers }))) || {}; },
    async schedulingCopyLinks(dealId) { return camel(ok(await sb.rpc('scheduling_copy_links', { p_deal: dealId })) || []); },
    async saveSettlementAgent(dealId, input = {}) {
      const side = input.side === 'seller' ? 'seller' : 'buyer';
      return ok(await sb.rpc('save_side_settlement_agent', { p_deal: dealId, p_side: side, p_name: input.name || '', p_profile: input.profileId || null, p_phone: input.phone || '', p_email: input.email || '', p_confirmed: !!input.confirmed }));
    },
    async saveSchedulingNotes(dealId, notes) { return ok(await sb.rpc('save_scheduling_notes', { p_deal: dealId, p_notes: notes || '' })); },
    // Matt, Nov 3 (migration 26): entity documents requested from buyers / sellers acting as an entity (person, processor, coordinator, Admin)
    async listEntityDocRequests(dealId) { return camel(ok(await sb.rpc('entity_doc_requests', { p_deal: dealId }))); },
    async saveTaskForm(id, data, { complete = false } = {}) { return ok(await sb.rpc('save_task_form', { p_task: id, p_data: data, p_complete: complete })); },
    async saveBuyerSsn(id, ssn) { return ok(await sb.rpc('save_buyer_ssn', { p_task: id, p_ssn: ssn })); },
    async readBuyerSsn(id) { return ok(await sb.rpc('read_buyer_ssn', { p_task: id })) || ''; },
    async savePartySsn(id, subject, ssn) { return ok(await sb.rpc('save_party_ssn', { p_task: id, p_subject: subject, p_ssn: ssn })); },
    async readPartySsn(id, subject) { return ok(await sb.rpc('read_party_ssn', { p_task: id, p_subject: subject })) || ''; },
    async getSpouse(dealId) { return camel(ok(await sb.rpc('get_spouse', { p_deal: dealId }))) || []; },
    async saveSpouse(dealId, participantId, input) { return camel(ok(await sb.rpc('save_spouse', { p_deal: dealId, p_participant: participantId, p_data: input }))); },
    // ---- round 2 RPCs (same names as SQL) ----
    async adminDeleteUser(id) { ok(await sb.rpc('admin_delete_user', { p_user: id })); },
    // ---- John, Nov 2 (migration 17): clients <-> salespeople. Writes go through Admin RPCs; the table is readable by Admin / Processor (all) and Sales (own links) ----
    async listClientSalesReps() { return camel(ok(await sb.from('client_sales_reps').select('client_id, sales_id, created_at').order('created_at'))); },
    async adminLinkSalesRep(clientId, salesId) { ok(await sb.rpc('admin_link_sales_rep', { p_client: clientId, p_sales: salesId })); return this.listClientSalesReps().then((r) => r.filter((l) => l.clientId === clientId)); },
    async adminUnlinkSalesRep(clientId, salesId) { ok(await sb.rpc('admin_unlink_sales_rep', { p_client: clientId, p_sales: salesId })); return this.listClientSalesReps().then((r) => r.filter((l) => l.clientId === clientId)); },
    async adminSetSalesReps(clientId, salesIds) { ok(await sb.rpc('admin_set_sales_reps', { p_client: clientId, p_sales: salesIds || [] })); return this.listClientSalesReps().then((r) => r.filter((l) => l.clientId === clientId)); },
    async publishTemplateVersion(code, patch) { return ok(await sb.rpc('publish_template_version', { p_code: code, p_title: patch.title, p_description: patch.description, p_due_days: patch.dueDays })); },
    async setTemplateAgentRoles(code, roles) { return { code, agentRoles: ok(await sb.rpc('set_template_agent_roles', { p_code: code, p_roles: roles })) }; },   // migration 9
    async sendTaskReminder() { throw new Error('CLA Portal Live Test does not send email. Nothing was queued.'); },
    async queueOverdueReminders() { throw new Error('CLA Portal Live Test does not send email. Nothing was queued.'); },
    async listOutbox() { return camel(ok(await sb.from('outbox').select('*').order('created_at', { ascending: false }))); },
    // Matt, Nov 2: my_notifications() adds the order's file number + address (blank once the person can no longer open that order)
    async listNotifications({ limit = 20 } = {}) { return camel(ok(await sb.rpc('my_notifications', { p_limit: limit }))); },
    // NOTIF-COUNT-TIMEOUT (Dec 4 2026): the bell only needs to know "how many, up to 99+". An exact count read every unread row and ran the
    // per-row notification rules on each one (about 18,000 page reads per call on TEST; 9,627 unread for one account), and this one call was the
    // slowest, most repeated read on the project. Reading at most 100 rows stops after 100 pass (about 220 page reads). 100 means "99+".
    async notificationCount() { const r = await sb.from('notifications').select('id').is('read_at', null).limit(NOTIFICATION_COUNT_CAP); if (r.error) throw new Error(r.error.message); return (r.data || []).length; },
    async markNotificationRead(id) { ok(await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)); },
    async markAllNotificationsRead() { ok(await sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)); },
    // FF-115: Realtime on this person's notification rows. Returns an unsubscribe function, or null if the listen is not available.
    async subscribeNotifications(onEvent) {
      const uid = (ident.current() && ident.current().id) || '';
      if (!uid) return null;
      if (notifUnsub) { try { notifUnsub(); } catch (e) { /* ignore */ } notifUnsub = null; }
      const unsub = await subscribeNotificationsChannel({ sb, userId: uid, onEvent });
      notifUnsub = typeof unsub === 'function' ? unsub : null;
      return notifUnsub;
    },
    // closing: tokens come back ONCE from create/reopen (only hashes are stored), unlike the mock which keeps them
    async createSettlementRequest(dealId, { slots, location, note, officeId }) { return camel(ok(await sb.rpc('create_settlement_request', { p_deal: dealId, p_slots: slots, p_location: location || '', p_note: note || '', p_office: officeId || null }))[0]); },
    async confirmSettlement(id, slotIndex) { ok(await sb.rpc('confirm_settlement', { p_settlement: id, p_slot: slotIndex + 1 })); },
    async reopenSettlement(id, { slots, note } = {}) { return camel(ok(await sb.rpc('reopen_settlement', { p_settlement: id, p_slots: slots || null, p_note: note || null }))[0]); },
    async getSchedulingLink(tok) { return ok(await sb.rpc('scheduling_get', { p_token: tok })); },   // anon OK
    async respondSettlement(tok, { picks, note, name, location, officeId }) { ok(await sb.rpc('scheduling_respond', { p_token: tok, p_picks: picks.map((i) => i + 1), p_name: name, p_note: note || '', p_location: location || '', p_office: officeId || '' })); },
    async updateTask(id, patch = {}) {
      if (patch.dueDate !== undefined) {
        const due = patch.dueDate ? String(patch.dueDate).slice(0, 10) : null;
        ok(await sb.rpc('set_task_due_override', { p_task: id, p_due: due }));
      }
      if (patch.audiences !== undefined) {
        const list = Array.isArray(patch.audiences) ? patch.audiences.filter(Boolean) : (patch.audiences ? [patch.audiences] : []);
        ok(await sb.from('tasks').update({ audiences: list.length ? list : null }).eq('id', id).select('id').single());
      }
      if (patch.status != null) return ok(await sb.rpc('set_task_status', { p_task: id, p_status: patch.status }));
      return ok(await sb.from('tasks').select('id, deal_id, title, status, due_date, assigned_role, audiences').eq('id', id).single());
    },
    // MF-045 / FF-113: each row says who shared it. Email attachments (emailAttachmentKey) use the
    // email's From on deal_emails, not the processor mailbox stored in uploaded_by. Uploads still use
    // the uploader. Only the Documents tab asks for senders; other callers get the rows as before.
    async listDocuments(dealId, { folderId, senders = false } = {}) { const rows = (await fileRead('docs:' + dealId, () => rawDocs(dealId))) || []; const listed = filterListedDocuments(rows, folderId).map((d) => shapeListedDocument(d));
      if (!senders) return listed;
      return a.readDocumentSenders(dealId, listed); },
    // Documents speed (Dec 3 2026): the Documents tab reads one page (about 100) at a time, with the total, instead of every row.
    // Same table, same RLS, same carry rules (per person and View-as, dropped by any save) as the full list.
    async listDocumentsPage(dealId, { folderId, from = 'all', userId = '', offset = 0, limit = 100, senders = false } = {}) {
      const off = Math.max(0, Math.floor(Number(offset) || 0)); const lim = Math.min(1000, Math.max(1, Math.floor(Number(limit) || 100)));
      const who = DOC_UUID.test(String(userId || '')) ? String(userId) : '';
      const by = who && (from === 'sent' || from === 'received') ? from : 'all';
      const fid = folderId === undefined || folderId === null ? undefined : String(folderId);
      const key = 'docs:page:' + dealId + ':' + (fid === undefined ? '*' : fid) + ':' + by + ':' + (by === 'all' ? '' : who) + ':' + off + ':' + lim;
      const page = await fileRead(key, () => docPage(dealId, { folderId: fid, from: by, who, offset: off, limit: lim }));
      const listed = (page.rows || []).map((d) => shapeListedDocument(d));
      const rows = senders ? await a.readDocumentSenders(dealId, listed) : listed;
      return { rows, total: page.total == null ? null : page.total, offset: off, limit: lim, from: by };
    },
    // FF-125 follow-up (Francis, Dec 22 2026): the signed / completed copies of this file's signature requests, read by id so the
    // Received and Sent tabs can count a copy the staff member asked for as Received. Same table, same RLS (only rows the caller
    // may already read come back), same list columns and sender names as the page read.
    async listDocumentsByIds(dealId, ids, { senders = false } = {}) {
      const want = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter((x) => DOC_UUID.test(x)))].slice(0, 200);
      if (!want.length) return [];
      const rows = camel(ok(await sb.from('documents').select(DOC_LIST_COLS).eq('deal_id', dealId).in('id', want))) || [];
      const listed = rows.map((d) => shapeListedDocument(d));
      return senders ? a.readDocumentSenders(dealId, listed) : listed;
    },
    async readDocumentCount(dealId, folderId) {
      const fid = folderId === undefined || folderId === null ? undefined : String(folderId);
      return fileRead('docs:count:' + dealId + ':' + (fid === undefined ? '*' : fid), () => docCount(dealId, fid));
    },
    async readDocumentSenders(dealId, listed) {
      let user = null; let participants = [];
      try { user = await me(); } catch (e) { user = null; }
      try { participants = ((await a.readDeal(dealId)) || {}).participants || []; } catch (e) { participants = []; }
      let emails = [];
      const staff = !!(user && user.role !== 'Outside user');
      if (staff && listed.some((d) => d && (d.emailAttachmentKey || d.email_attachment_key))) {
        try { const r = await sb.from('deal_emails').select('from_email, from_name, direction, sent_at, attachment_document_ids').eq('deal_id', dealId).order('sent_at', { ascending: true }).limit(500);
          emails = r && !r.error ? camel(r.data || []) : []; } catch (e) { emails = []; }
      }
      const withEmail = applyEmailSenders(listed, emails, { participants });
      if (!withEmail.some((d) => d && d.uploadedBy && !d.uploadedByName)) return withEmail;
      const ids = sendersToLookUp(withEmail, { user, participants }).slice(0, 200); let profiles = [];
      // MF-153: buyers, sellers and agents cannot read staff profiles; file_doc_senders gives names only (no email or phone) of the CLA staff
      // who uploaded the documents on this page, checked one document at a time. Staff keep the profiles read.
      if (ids.length && !staff && user) { profiles = claTeamProfiles(await a.listFileDocSenders(dealId, docIdsFor(withEmail, ids))); }
      else if (ids.length) { try { const r = await sb.from('profiles').select('id, first_name, last_name, role').in('id', ids); profiles = r && !r.error ? camel(r.data || []) : []; } catch (e) { profiles = []; } }
      return nameDocSenders(withEmail, { user, participants, profiles }); },
    // MF-153 + MF-160: the file's CLA team (name, team role, work email and phone) for anyone who can open the file. Carried per file like
    // the other file reads. Empty until the database file is applied (the call then fails and the page shows what it showed before).
    // MF-153 (rule 27 review): names only of the CLA staff who uploaded the given documents (at most 200) on this file, for documents the
    // caller can read. Only the Documents page calls it; Overview and the agent box use listFileClaTeam (the team, no document walk).
    async listFileDocSenders(dealId, docIds) {
      const ids = (docIds || []).filter((x) => DOC_UUID.test(String(x || ''))).slice(0, 200);
      if (!DOC_UUID.test(String(dealId || '')) || !ids.length) return [];
      try { const r = await sb.rpc('file_doc_senders', { p_deal: dealId, p_documents: ids }); return r && !r.error ? camel(r.data || []) : []; } catch (e) { return []; }
    },
    async listFileClaTeam(dealId) {
      if (!DOC_UUID.test(String(dealId || ''))) return [];
      return fileRead('clateam:' + dealId, async () => { try { const r = await sb.rpc('file_cla_team', { p_deal: dealId }); return r && !r.error ? camel(r.data || []) : []; } catch (e) { return []; } });
    },
    // ---- Matt, Nov 2 (migration 16): cross-file task list + Processor / Admin task grid. task_board / task_grid are SECURITY INVOKER (RLS decides). ----
    async listAllTasks({ fileStatus = 'All' } = {}) {
      const who = ident.current();
      const run = async () => boardRows(ok(await sb.rpc('task_board', { p_file_status: fileStatus })));
      if (!who || !who.id) return run();
      return nav.share(who.id, 'task-board:' + fileStatus, run);
    },
    // FILE-FIRST combined list (John, Nov 4; migration 45): my tasks on every file I am on, each with my role on that file
    async listMyTasks({ fileStatus = 'Open' } = {}) { return boardRows(ok(await sb.rpc('my_task_list', { p_file_status: fileStatus }))).map((t) => ({ ...t, mine: true, myRoles: t.myRoles || [], myRoleLabel: fileRoleLabel(t.myRoles || []) })); },
    async getTaskGrid({ fileStatus = 'Open' } = {}) {
      const u = await me(); if (!u || !u.isAdmin) throw new Error('Only an Admin or Super admin can open the task grid.');
      const fs = fileStatus || 'Open';
      return nav.share(u.id, 'grid:' + fs, async () => {
        let q = sb.from('deals').select('id, file_number, street, city, state, zip, closing_date, status'); if (fs !== 'All') q = q.eq('status', fs);
        // One read for every file, not one per row. A failed read leaves party roles empty; task cells still decide the marks.
        const partyRead = sb.from('deal_participants').select('deal_id, role').in('role', GRID_ROLES).then((r) => (r && !r.error && Array.isArray(r.data) ? r.data : []), () => []);
        const [rawRows, rawDeals, rawParties] = await Promise.all([sb.rpc('task_grid', { p_file_status: fs }), q, partyRead]);
        const rows = boardRows(ok(rawRows));
        const roles = new Map();
        for (const p of rawParties || []) {
          const id = p.deal_id || p.dealId; const role = p.role;
          if (!id || !GRID_ROLES.includes(role)) continue;
          if (!roles.has(id)) roles.set(id, []);
          if (!roles.get(id).includes(role)) roles.get(id).push(role);
        }
        const deals = camel(ok(rawDeals)).map((d) => ({ ...d, address: `${d.street}, ${d.city}, ${d.state} ${d.zip}`, partyRoles: roles.get(d.id) || [] }));
        const grid = buildTaskGrid(rows, deals, localDate());
        grid.columns.forEach((c) => { c.partyRoles = roles.get(c.id) || []; });
        return grid;
      }); },
    // MF-158: names for the Task grid search box (processor, pre-processor, TC, salespeople, buyers, sellers, agents, lender), read once
    // when someone first types in the box, for the files on screen. Admin and Super admin only, like the grid. Same tables and RLS as the file pages.
    async getTaskGridSearch(dealIds = []) {
      const u = await me(); if (!u || !u.isAdmin) throw new Error('Only an Admin or Super admin can open the task grid.');
      const ids = [...new Set((dealIds || []).filter((id) => DOC_UUID.test(String(id || ''))))].slice(0, 1000); if (!ids.length) return {};
      const soft = (p) => Promise.resolve(p).then((r) => (r && !r.error && Array.isArray(r.data) ? r.data : []), () => []);
      const [deals, sales, parts] = await Promise.all([
        soft(sb.from('deals').select('id, processor_id, preprocessor_user_id, tc_user_id').in('id', ids)),
        soft(sb.from('deal_sales_people').select('deal_id, sales_id').in('deal_id', ids)),
        soft(sb.from('deal_participants').select('deal_id, role, contact:contacts(first_name, last_name, company)').in('deal_id', ids))]);
      const pids = [...new Set([...deals.flatMap((d) => [d.processor_id, d.preprocessor_user_id, d.tc_user_id]), ...sales.map((s) => s.sales_id)].filter(Boolean))];
      const profs = pids.length ? await soft(sb.from('profiles').select('id, first_name, last_name').in('id', pids)) : [];
      const nm = new Map(profs.map((p) => [p.id, `${p.first_name || ''} ${p.last_name || ''}`.trim()]));
      const out = {}; const add = (id, role, name) => { const n = String(name || '').trim(); if (!n) return; (out[id] ||= []).push({ role, name: n }); };
      for (const d of deals) { add(d.id, 'Processor', nm.get(d.processor_id)); add(d.id, 'Preprocessor', nm.get(d.preprocessor_user_id)); add(d.id, 'Transaction coordinator', nm.get(d.tc_user_id)); }
      for (const s of sales) add(s.deal_id, 'Salesperson', nm.get(s.sales_id));
      for (const p of parts) { const c = p.contact || {}; add(p.deal_id, p.role, `${c.first_name || ''} ${c.last_name || ''}`); if (c.company) add(p.deal_id, p.role, c.company); }
      return out;
    },
    // NOTE: there is intentionally no deleteDocument anywhere.
    // ---- Matt, Oct 31, priority 2 (migration 14) ----
    async listAgreements(dealId) {
      // Francis, Nov 9: staff = account role (Processor/TC/Admin…), not "no file roles". A Processor with a
      // deal_contacts row must still see the ack status table and must not be asked to acknowledge.
      // Tab speed (Dec 3 2026): who I am and the agreement list are read together, then my acknowledgements and (staff) the status table together.
      const agsP = Promise.resolve().then(() => sb.from('agreements').select('*').order('code')).then((r) => camel(ok(r))); agsP.catch(() => {});
      const u = await me();
      if (!u || !u.id) throw new Error('Please sign in.');
      const staff = u.role !== 'Outside user' && !u.accountRole;
      // Reload speed (Dec 3 2026): my acknowledgements and the status table no longer wait for the agreement list; all three run together.
      const [ags, mine, statusRows] = await Promise.all([
        agsP,
        Promise.resolve().then(() => sb.from('agreement_acks').select('*').eq('deal_id', dealId).eq('profile_id', u.id)).then((r) => camel(ok(r))),
        staff ? Promise.resolve().then(() => sb.rpc('agreement_status', { p_deal: dealId })).then((r) => camel(ok(r)) || []) : null,
      ]);
      const out = { agreements: withMyAcknowledgements(ags, mine), needed: !staff };
      out.pending = out.needed ? out.agreements.filter((g) => !g.myAck).length : 0;
      if (staff) { const rows = statusRows || []; const m = new Map();
        rows.forEach((r) => { const code = r.agreementCode || r.code; if (!code || !r.profileId) return; if (!m.has(r.profileId)) m.set(r.profileId, { profileId: r.profileId, name: r.name, roleLabel: '', acks: {} }); m.get(r.profileId).acks[code] = (r.acknowledgedAt || r.at) ? { at: r.acknowledgedAt || r.at } : null; });
        out.people = [...m.values()]; }
      return out;
    },
    async acknowledgeAgreement(dealId, code) { return { id: ok(await sb.rpc('acknowledge_agreement', { p_deal: dealId, p_code: code })) }; },
    async getWireInstructions(dealId) { const w = camel(ok(await sb.rpc('wire_instructions', { p_deal: dealId }))); return { ...w, amountNote: 'Your exact amount comes from your Closing Disclosure / settlement statement.' }; },
    async listClosingProposals(dealId) { return camel(ok(await sb.from('closing_proposals').select('*').eq('deal_id', dealId).order('created_at', { ascending: false }))).map((p) => ({ ...p, at: String(p.proposedAt).slice(0, 16) })); },
    async proposeClosing(dealId, { at, location, note, officeId, signingAddress }) { return { id: ok(await sb.rpc('propose_closing', { p_deal: dealId, p_at: at, p_location: location, p_note: note || '', p_office: officeId || null, p_signing_address: signingAddress || '' })) }; },   // FF-132: the mobile notary signing address
    async confirmClosing(dealId, { at, location, note, proposalId, officeId, closingManualStreet, closingManualCity, closingManualState, closingManualZip } = {}) {
      const typed = (location === 'Typed address' || location === 'Mobile notary') && closingManualStreet;   // FF-063 #3: a mobile notary's signing address is kept the same way
      ok(await sb.from('deals').update({
        closing_manual_street: typed ? closingManualStreet : '', closing_manual_city: typed ? (closingManualCity || '') : '',
        closing_manual_state: typed ? (closingManualState || '') : '', closing_manual_zip: typed ? (closingManualZip || '') : '',
      }).eq('id', dealId));
      ok(await sb.rpc('confirm_closing', { p_deal: dealId, p_at: at || null, p_location: location || null, p_note: note || '', p_proposal: proposalId || null, p_office: typed ? null : (officeId || null) }));
    },
    // e-sign: ESIGN-1 (John, Dec 9 2026). CLA's own signing; the methods come from supabase-esign.js (assigned below).
    // SHARE WITH BUYER (John, Nov 4; migration 60): CLA staff open another party's upload to the pure Client-Buyer; documents.shared_with_client(_by/_at) are typed, reportable columns
    async shareDocumentWithClient(docId, share = true) { ok(await sb.rpc('share_document_with_client', { p_doc: docId, p_share: share !== false })); return true; },
    // SHARE WITH SELLER (seller mirror, Nov 4; migration 65): the same for the pure Client-Seller; documents.shared_with_seller(_by/_at) typed, reportable columns
    async shareDocumentWithSeller(docId, share = true) { ok(await sb.rpc('share_document_with_seller', { p_doc: docId, p_share: share !== false })); return true; },
  };
  Object.assign(a, staffSupabase({ sb, ok, camel, me, api: a, sharedStaffRows }));
  const removeParty = a.removeParticipant && a.removeParticipant.bind(a);
  if (removeParty) a.removeParticipant = async (...args) => { const r = await removeParty(...args); dropFileReads(); return r; };
  // Dev-only pickers stay off.
  for (const n of ['pickPerson', 'signInDev']) a[n] = todo(n);
  // CRM (John, Nov 2; migration 22): only when the `crm` flag is on (default OFF in supabase mode; features.js). The database has its own switch too.
  a.features = featureFlags(cfg);
  Object.assign(a, crmSupabase({ sb, ok, camel, me, flags: a.features }));
  // ACCOUNTING (John, Nov 3; migration 34): only when features.accounting === true (off by default everywhere) AND the database switch is on.
  Object.assign(a, accountingSupabase({ sb, ok, flags: a.features }));
  Object.assign(a, taxRatesSupabase({ sb, me }));
  Object.assign(a, tcOnlySupabase({ sb, ok }));   // TC-ONLY-2: Only communicate with TC on a file's agent
  // PAYOFFS / HOA / FFB / GROUND RENT (John, Nov 4; migration 42): same switches as accounting, staff only
  Object.assign(a, payoffsSupabase({ sb, ok, flags: a.features, api: a }));
  // E-SIGN (ESIGN-1, John Dec 9 2026): CLA's own signing. The public.esign_* functions decide who may send, see and sign.
  Object.assign(a, esignSupabase({ sb, ok }));
  // TWO-STEP LOGIN (MFA-1, John Dec 14 2026): Google Authenticator codes; the database refuses staff without the code once an admin requires it.
  Object.assign(a, twoStepSupabase({ sb, ok }));
  // AGENT FEES (AF-2, John Nov 12): per side commission / admin fee / other fees; the database functions decide who sees and changes what
  Object.assign(a, agentFeesSupabase({ sb }));
  // TITLE: existing title tables. Staff RLS. Nothing is sent and no SSN is stored.
  Object.assign(a, titleSupabase({ sb, ok, flags: a.features, me }));
  // FINAL POLICY: existing policy tables. Staff RLS. Issuance stays queued-only.
  Object.assign(a, policySupabase({ sb, ok, flags: a.features, me }));
  // FUNDING: existing funding_records and related tables. Staff RLS. Nothing is sent.
  Object.assign(a, fundingSupabase({ sb, ok, flags: a.features, me }));
  // Post-Closing and E-Recording: existing scanback and recording tables. Staff RLS. Outbox is queued only.
  Object.assign(a, postClosingSupabase({ sb, ok, flags: a.features, me }));
  // WIRES: existing wire_records / escrow_accounts / wire_audit_log. Staff RLS via fwp_staff('wires'). No bank send.
  Object.assign(a, wiresSupabase({ sb, ok, flags: a.features, me }));
  // MODULE SWITCHES (John, Nov 3; migration 35): Admin-only Live switch per module; off = beta (Admins only)
  Object.assign(a, modulesSupabase({ sb, ok, me, flags: a.features }));
  Object.assign(a, roleAccessSupabase({ sb, ok, me, ownerKey: () => ownerOf(nav.userId() || pendingAuthId || '') }));   // John, Nov 9: role_module_access, read once (cached) in parallel with the module switches
  { const gma = a.getModuleAccess; a.getModuleAccess = async function (...args) { const ra = a.loadRoleAccess().catch(() => []); const m = await gma.apply(this, args); await ra; return m; }; }
  { const rms = a.readModuleSettings; if (rms) a.readModuleSettings = function (...args) { a.loadRoleAccess().catch(() => []); return rms.apply(this, args); }; }   // reload speed: role access starts with the early module switches read
  Object.assign(a, taskSwitchesSupabase({ sb, ok, me }));   // John, Nov 4 (migration 49): Task Templates > Task switches (Admin only)
  Object.assign(a, callItemsSupabase({ sb, ok, me }));   // John, Nov 3 call (migration 38): underwriter splits, agent birthdate
  Object.assign(a, activityTimeSupabase({ sb, ok }));   // MF-135 (Matt, Dec 9 2026): Processor / Preprocessor activity time, Admin report
  Object.assign(a, agentInviteSupabase({ sb, ok, me }));   // John, Nov 4 (migration 41): agent invites (nothing sent), agent profiles, the clients' agent card
  { const { hrSessionExtras, ...hrApi } = hrSupabase({ sb, ok, me }); heldHrExtras = () => hrSessionExtras(); Object.assign(a, hrApi);   // HR workspace, Phase 1 (Nov 4, migration 47): the session carries hrRole / hrEmployeeId / hrHasReports
    const gs = a.getSession; a.getSession = async function () { const u = await gs.call(this); if (!u) return u; return { ...u, ...(await nav.share(authIdOf(u), 'hr-extras', () => hrSessionExtras())) }; };
    a.beginNavigation = async function (hint) {
      const myNav = ++navSerial;
      navViewAsGen = viewAsGen;
      const stopOlder = navStops.get(openNavId);
      openNavId = myNav;
      if (stopOlder) stopOlder();
      let stopMine = () => {};
      const stopped = new Promise((resolve) => { stopMine = () => resolve(true); navStops.set(myNav, stopMine); });
      openingNav = true;
      const empty = { user: null, hr: Promise.resolve({}), demo: Promise.resolve(null), mods: Promise.resolve({}) };
      try {
        let h = heldFor(pendingAuthId);
        // A held person needs a stored session of the same id. If another tab signed out or the session was cleared with no event
        // here, drop everything now; the full check below then finds nobody and the page redraws signed out.
        if (h) {
          const stored = typeof sb.auth.getSession === 'function' ? await localSessionId() : authIdOf(h.person);
          if (stored !== authIdOf(h.person)) { dropAuth(); h = null; }
        }
        if (h) {
          const ticket = ident.generation();
          profile.begin(); ident.forget(); early.clear(); nav.clear();
          if (early.adopt(nav, authIdOf(h.person), ticket, ident.generation())) {
            const kept = ident.hold(h.person, ticket);
            if (kept) {
              remember(kept);
              nav.seed(authIdOf(kept), 'hr-extras', Promise.resolve(h.hr));
              nav.seed(authIdOf(kept), 'demo', Promise.resolve(h.demo));
              warmFile(hint);
              // 0790: the held person is handed back first. Its background getUser starts now (the person check on every held navigation, as before);
              // the profile, HR, demo and module reads (when due, every 30 s) wait for the next task, after this navigation has resolved and the
              // page's own reads have started. Still at most one recheck in flight.
              const nextTask = new Promise((resolve) => { setTimeout(resolve, 0); });
              startHeldRecheck(h, () => hrSessionExtras(), false, nextTask);
              return { user: kept, hr: Promise.resolve(h.hr), demo: Promise.resolve(h.demo), mods: Promise.resolve(h.mods), held: true };
            }
          }
          dropHeld();
        }
        for (let attempt = 0; attempt < 4; attempt += 1) {
          if (openNavId !== myNav) return empty;
          const ticket = ident.generation();
          profile.begin();
          ident.forget();
          early.clear();
          nav.clear();
          let hinted = pendingAuthId;
          let earlyProfile = hinted ? meFrom({ id: hinted }) : null;
          if (earlyProfile) earlyProfile.catch(() => {});
          const known = !!(lastGoodUser && pendingAuthId && pendingAuthId === lastGoodUser.id);
          if (known) warmFile(hint);
          const userFlight = fetchAuthUser();
          // Boot speed (Dec 3 2026): on a cold load the client has not reported its session yet. The stored session names the person
          // getUser is now checking, so the profile read starts alongside it. It is used only if getUser confirms that same id (below).
          if (!hinted) {
            const id = await localSessionId();
            if (openNavId !== myNav) return empty;
            if (id && ticket === ident.generation()) { hinted = id; earlyProfile = meFrom({ id }); earlyProfile.catch(() => {}); }
          }
          // The HR role and demo status for that same session start now too (they do not need the profile). Each is used only when
          // getUser confirms the same id in this same sign-in generation; otherwise it is dropped and read again for the confirmed person.
          const spec = hinted ? {
            id: hinted,
            hr: hrSessionExtras(null, hinted),
            demo: Promise.resolve().then(() => sb.rpc('demo_view_status')).then((r) => camel(ok(r)) || { active: false }),
            settings: a.readModuleSettings ? a.readModuleSettings() : null,
          } : null;
          if (spec) { spec.hr.catch(() => {}); spec.demo.catch(() => {}); if (spec.settings) spec.settings.catch(() => {}); }
          const raced = await Promise.race([
            userFlight.then((result) => ({ result })),
            stopped.then(() => ({ stopped: true })),
          ]);
          if (raced.stopped || openNavId !== myNav) return empty;
          const auth = raced.result || {};
          const user = auth.data && auth.data.user;
          if (openNavId !== myNav) return empty;
          if (ticket !== ident.generation()) { early.clear(); continue; }
          if (auth.signedOut || !user) { if (auth.signedOut) confirmedSignOut(); return empty; }
          if (!early.adopt(nav, user.id, ticket, ident.generation())) {
            if (openNavId !== myNav) return empty;
            early.clear();
            continue;
          }
          const mine = !!(spec && spec.id === user.id);
          if (mine) { nav.seed(user.id, 'demo', spec.demo); nav.seed(user.id, 'hr-extras', spec.hr); }
          const mods = a.getModuleAccess ? a.getModuleAccess(mine ? { settings: spec.settings } : null).then((m) => m || {}).catch(() => ({})) : Promise.resolve({});
          const hr = nav.share(user.id, 'hr-extras', () => hrSessionExtras());
          hr.catch(() => {});
          const demo = a.demoViewStatus().catch(() => null);
          if (!known) warmFile(hint);
          let loaded = earlyProfile && user.id === hinted ? await earlyProfile : null;
          if (openNavId !== myNav) return empty;
          if (ticket !== ident.generation()) { nav.clear(); early.clear(); ident.forget(); continue; }
          // Demo mode: the profile is the demo target. It is kept only if this auth user's own demo status says so (no extra read).
          if (loaded && loaded.id !== user.id) loaded = await asSessionPerson(user, loaded, () => demo);
          if (openNavId !== myNav) return empty;
          if (!loaded || authIdOf(loaded) !== user.id) {
            profile.begin();
            loaded = await meFrom(user);
            if (openNavId !== myNav) return empty;
            if (ticket !== ident.generation()) { nav.clear(); early.clear(); ident.forget(); continue; }
            if (loaded && loaded.id !== user.id) loaded = await asSessionPerson(user, loaded, () => demo);
            if (openNavId !== myNav) return empty;
          }
          if (openNavId !== myNav) return empty;
          if (ticket !== ident.generation()) { nav.clear(); early.clear(); ident.forget(); continue; }
          if (!loaded || authIdOf(loaded) !== user.id) { ident.forget(); continue; }
          const kept = ident.hold(loaded, ticket);
          if (!kept) { if (openNavId !== myNav) return empty; continue; }
          remember(kept);
          keepHeld(kept, ticket, { hr, demo, mods });
          return { user: kept, hr, demo, mods };
        }
        if (openNavId === myNav) early.clear();
        return empty;
      } finally {
        navStops.delete(myNav);
        if (openNavId === myNav) { openNavId = 0; openingNav = false; }
        if (authUserFlightOwner === myNav) { authUserFlight = null; authUserFlightOwner = 0; }
      }
    }; }
  Object.assign(a, feedbackNov4Supabase({ sb, ok, me }));
  Object.assign(a, closingLocationSupabase({ sb, ok }));   // John, Nov 4 (migration 58): where each buyer / seller will be at closing
  Object.assign(a, taskBuilderSupabase({ sb, ok }));   // John, Nov 13 (migration 20261120010000): Admin > Task Builder, TB-1
  Object.assign(a, officesSupabase({ sb, ok, me }, { listClosingProposals: a.listClosingProposals }));   // John, Nov 4 (migration 57): Admin > Offices + the closing office picker   // John + Janine, Nov 4 (migration 56): closing office default, disbursement, search columns   // John, Nov 4 (migration 41): agent invites (nothing sent), agent profiles, the clients' agent card
  Object.assign(a, automationPart(a, { runsOrders: runsOrdersCI, me }));   // Email sellers and agents: preview only, nothing sent
  Object.assign(a, tcSupabase({ sb, ok, camel, api: a }));   // John, Nov 5 (migration 71): TC contract / EMD / ALTA / all-parties thread
  Object.assign(a, emailSendersSupabase({ sb, ok, me }));
  Object.assign(a, gmailSupabase({ sb, ok, camel, confirmedId, ownerKey: () => ownerOf(confirmedId()), writeSerial: () => writes }));   // John, Nov 9: Gmail phase 1 (own @clatitle.com mailbox, TEST only)
  dropEmailListFlight = a.dropDealEmailListFlight || dropEmailListFlight;
  dropRoleAccessState = a.dropRoleAccessFlight || dropRoleAccessState;
  delete a.dropDealEmailListFlight; delete a.dropRoleAccessFlight;
  // MF-058: the reminder list comes from the file's parties. Gmail sends it. The outbox row stays queued because TEST does not store a sent time.
  a.previewSchedulingReminder = async (dealId, side) => camel(ok(await sb.rpc('preview_scheduling_reminder', { p_deal: dealId, p_side: side === 'seller' ? 'seller' : 'buyer' }))) || { side, recipients: [], missing: [] };
  a.sendSchedulingReminder = async (dealId, side) => {
    const who = side === 'seller' ? 'seller' : 'buyer';
    const g = a.getGmailStatus ? await a.getGmailStatus().catch(() => ({ connected: false, status: '' })) : { connected: false, status: '' };
    if (!g.connected || g.status !== 'connected') throw new Error('Connect Gmail on Profile Setting before sending this reminder. Nothing was emailed.');
    const pack = camel(ok(await sb.rpc('queue_scheduling_reminder', { p_deal: dealId, p_side: who }))) || {};
    const messages = pack.recipients || [];
    if (!messages.length) throw new Error(who === 'seller' ? 'Add an email for a seller or the listing agent on Contacts before sending this reminder.' : 'Add an email for a buyer or the buyer\'s agent on Contacts before sending this reminder.');
    let sent = 0; const failed = [];
    for (const m of messages) {
      try {
        await a.sendDealEmail({ dealId, to: [m.email], subject: m.subject || '', html: textToHtml(m.body || ''), templateKey: 'scheduling_reminder' });
        sent += 1;
      } catch (err) { failed.push({ name: m.name || m.email, error: (err && err.message) || 'The reminder was not emailed.' }); }
    }
    if (!sent) throw new Error(`The reminder was not emailed. ${failed[0].error}`);
    if (failed.length) return { emailed: false, sent, failed, message: `Emailed ${sent} of ${messages.length}. ${failed[0].name} was not emailed. ${failed[0].error}` };
    return { emailed: true, sent, failed, recipients: messages.map((m) => ({ name: m.name, email: m.email, role: m.role })) };
  };
  Object.assign(a, nov5Supabase({ sb, ok, camel, me, confirmedId }));
  Object.assign(a, orderOverviewSupabase({ sb, ok, camel, me: async () => ident.current() || me(), api: a }));
  // Tab speed (Dec 3 2026): a client tab read the agreements twice (the To-do list, then the tab chrome), each as two reads one after another.
  // One read per person and file now, shared like the other file reads (dropped by any save, acknowledging included).
  const listAgreementsOnce = a.listAgreements;
  a.listAgreements = (dealId) => fileRead('agreements:' + dealId, () => listAgreementsOnce.call(a, dealId));
  // The layout and the client Overview both ask for "your agent"; one read per navigation.
  if (typeof a.listMyAgents === 'function') { const listMyAgentsOnce = a.listMyAgents; a.listMyAgents = (opts = {}) => fileRead('myagents:' + ((opts && opts.dealId) || ''), () => listMyAgentsOnce.call(a, opts)); }
  a.readDealDocRows = (dealId) => fileRead('docs:' + dealId, () => rawDocs(dealId));   // the raw documents rows of one file (folder counts), shared with listDocuments
  a.readOverview = (dealId) => fileRead('overview:' + dealId, () => a.getOrderOverview(dealId));
  // Round five: the tab badges on one task page. An overview already read for this file (kept 30 s, same person) has the same numbers; if there is none, the
  // counts are built from the file header and the lists the page already shares, without the people / entities / sales / source reads of the Overview page.
  a.readTabCounts = (dealId) => {
    const who = nav.userId() || pendingAuthId || '';
    const held = who && !viewAsKey && viewAsGen === navViewAsGen ? carry.get(ownerOf(who), storedKey('overview:' + dealId)) : null;
    return held || fileRead('counts:' + dealId, () => a.getOrderOverview(dealId, { countsOnly: true }));
  };
  // Staff create and resend invite links here. The page then calls sendInviteEmail (gmail-send) from the inviter's Gmail. Accepting a link goes through the accept-invite function, not a browser sign-up.
  Object.assign(a, staffFeedbackSupabase({ sb, ok, camel }));
  a.claRepresentationReady = true;   // deals.cla_representation exists on TEST (20261109150000)
  // FF-055 / MF-048: inviteContactId = the picked person is a file contact with no portal login yet. The invite is made here (the page
  // emails it), and create_thread_invited holds the conversation for them until they sign in (20261119030000_share_invited_hold).
  a.sendMessage = async ({ dealId, threadId, subject, to, bodyHtml, files, inviteContactId = '' } = {}) => {
    const user = await me();
    if (!user || !user.id) throw new Error('Please sign in.');
    if (viewOnly(user)) throw new Error('This sign-in cannot send messages.');
    const { text } = messageText(bodyHtml);
    const incoming = Array.isArray(files) ? files : [];
    if (!text && !incoming.length) throw new Error('Write a message first.');
    let thread = threadId || ''; let invited = null; let preReply = false;
    if (thread) {
      const parts = camel(ok(await sb.from('thread_participants').select('profile_id').eq('thread_id', thread))) || [];
      if (!parts.some((p) => p.profileId === user.id)) {
        // MF-111: CLA staff who can read a file inbox conversation join it with their first reply. Anyone else is still refused.
        const inbox = user.role !== 'Outside user' ? await sb.from('threads').select('file_inbox').eq('id', thread).single() : null;
        if (inbox && !inbox.error && inbox.data && inbox.data.file_inbox) ok(await sb.rpc('join_file_inbox_thread', { p_thread: thread }));
        // FF-137 (Francis, Dec 22 2026): a Preprocessor can reply in any file conversation they can read. preprocessor_reply adds them to the
        // conversation and saves the reply together; the database checks the role and the read rule.
        else if (user.role === 'Preprocessor') preReply = true;
        else throw new Error('You are not part of this conversation.');
      }
      const row = camel(ok(await sb.from('threads').select('deal_id').eq('id', thread).single()));
      dealId = row.dealId;
    } else {
      const allowed = (await a.listMessageRecipients(dealId)).map((p) => p.id);
      const ids = assertRecipients(to, allowed);
      const title = subject || (incoming.length ? 'Shared files' : 'New conversation');
      if (inviteContactId) {
        if (ids.length !== 1 || ids[0] !== inviteContactId) throw new Error('Someone with no portal login yet has to be the only person in the conversation.');
        if (incoming.some((f) => f && f.wireInstructions)) throw new Error('Wire instructions cannot be held for someone who has no portal login yet.');
        const res = await sb.rpc('create_thread_invited', { p_deal: dealId, p_subject: title, p_contact: inviteContactId, p_body: text || '(file shared)' });
        if (res.error && /create_thread_invited|PGRST202|42883/i.test(`${res.error.code || ''} ${res.error.message || ''}`)) throw new Error('This person has no portal login yet, and holding files for them is not turned on for this site yet. Use Invite to portal on File Contacts, then share after they sign in.');
        thread = ok(res);
        try { invited = { contactId: inviteContactId, ...(await ensureShareInvite(a, { dealId, contactId: inviteContactId })) }; }
        catch (e) { invited = { contactId: inviteContactId, link: '', already: false, error: e && e.message ? e.message : 'The invite was not created.' }; }
      } else {
        const created = ok(await sb.rpc('create_thread', { p_deal: dealId, p_subject: title, p_participants: ids, p_body: text || '(file shared)' }));
        thread = created && created.id ? created.id : created;
      }
    }
    const names = [];
    try { names.push(...((await a.listDocuments(dealId)) || []).map((d) => d.name)); } catch (e) { /* a list the caller cannot read does not add names */ }
    const plan = planDocumentBatch(incoming, { existingNames: names });
    const savedFiles = []; const failedFiles = [...plan.rejected];
    for (const file of plan.accepted) {
      if (file.wireInstructions && user.role === 'Outside user') { failedFiles.push({ name: file.name, reason: 'Only CLA Title staff can attach wire instructions.' }); continue; }
      try {
        const saved = await a.addDocument(dealId, { name: file.name, description: file.description || '', mimeType: file.mimeType || file.type || '', size: file.size || 0, dataUrl: file.dataUrl || null, file, visibility: file.wireInstructions ? 'buyer' : (file.visibility || 'all'), docType: file.docType || '', wireInstructions: !!file.wireInstructions });
        savedFiles.push({ id: saved.id, name: saved.name || file.name }); names.push(file.name);
      } catch (e) { failedFiles.push({ name: file.name, reason: e && e.message ? e.message : 'The upload failed.' }); }
    }
    if (threadId) {
      if (!text && !savedFiles.length) throw new Error(failedFiles[0] ? failedFiles[0].reason : 'Write a message first.');
      const note = savedFiles.length ? `${text || '(file shared)'}\n\nFiles on this order: ${savedFiles.map((f) => f.name).join(', ')}` : text;
      if (preReply) ok(await sb.rpc('preprocessor_reply', { p_thread: thread, p_body: note.slice(0, 4000), p_body_html: messageText(bodyHtml).clean || '' }));
      else ok(await sb.from('messages').insert({ thread_id: thread, author_id: user.id, body: note.slice(0, 4000), body_html: messageText(bodyHtml).clean || '' }));
    } else if (savedFiles.length) {
      ok(await sb.from('messages').insert({ thread_id: thread, author_id: user.id, body: `Files on this order: ${savedFiles.map((f) => f.name).join(', ')}`.slice(0, 4000) }));
    }
    return { id: thread, threadId: thread, sent: false, emailed: false, deliveredInPortal: true, status: 'in_portal', savedFiles, failedFiles, ...(invited ? { invited, heldForInvite: true } : {}) };
  };
  a.getThreadDetail = async (id) => {
    const user = await me();
    const t = await a.getThread(id);
    const parts = camel(ok(await sb.from('thread_participants').select('profile_id').eq('thread_id', id))) || [];
    const ids = parts.map((p) => p.profileId).filter(Boolean);
    // MF-111: CLA staff can open a file inbox conversation they are not on yet (the database lets only staff who read the file see it)
    // FF-137 (Francis, Dec 22 2026): a Preprocessor can open any conversation the database lets them read (threads_select / thread_member).
    if (user && !ids.includes(user.id) && !(t.fileInbox && user.role !== 'Outside user') && user.role !== 'Preprocessor') throw new Error('You are not part of this conversation.');
    // FF-070 (Janine, Nov 12): thread_people fills the name and role of people (usually CLA staff) the viewer's profiles read hides
    // FF-055 / MF-048: people the conversation is held for (invited, no portal login yet). A site without the function shows none.
    const held = sb.rpc('thread_invitees_list', { p_threads: [id] }).then((r) => (r && !r.error && Array.isArray(r.data) ? r.data : []), () => []);
    const [read, people, waiting] = await Promise.all([ids.length ? sb.from('profiles').select('id, first_name, last_name, role').in('id', ids) : { data: [] }, readThreadPeople(sb, [id]), held]);
    const profiles = withThreadPeople(camel(ok(read)) || [], people);
    const who = (pid) => profiles.find((p) => p.id === pid);
    const nameOf = (p) => (p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() || roleText(p.role) : '') || 'Participant';
    return { ...t, participantIds: ids, participants: [...withFileInbox(t, ids.map((pid) => { const p = who(pid); return { id: pid, name: nameOf(p), role: p ? roleText(p.role) : '', wireOk: true }; })), ...waiting.map(waitingParticipant)],
      messages: (t.messages || []).map((m) => ({ ...m, authorName: nameOf(who(m.authorId)), mine: !!(user && m.authorId === user.id), body: m.body || '', attachments: m.attachments || [] })) };
  };
  const shareRead = (name) => {
    const orig = a[name] && a[name].bind(a);
    if (!orig) return;
    a[name] = (id, ...rest) => (rest.length || id == null ? orig(id, ...rest) : fileRead(name + ':' + id, () => orig(id)));
  };
  ['listThreads', 'listDealFolders', 'listDealFolderNames', 'listSignatureRequests', 'listEntityDocRequests'].forEach(shareRead);
  function warmFile(hint) {
    if (hint && hint.warm === 'place-order') { if (a.readPlaceOrderPeopleEarly) a.readPlaceOrderPeopleEarly(); return; }   // Place Order is the next page: start its whole people list now (the same read the page uses)
    if (!hint || !hint.dealId || hint.gated) return;
    const id = hint.dealId;
    const tab = hint.tab || 'overview';
    if (tab === 'tasks' && hint.sub) {   // a task page: its reads start with the route
      warmTaskRead(hint.sub, id);
      // Round five: the task's parties (names for "For ..."; the deal_contacts read is the one the task read shares) start with the task, not after it.
      if (warmScope() && a.listTaskParties) a.listTaskParties(id).catch(() => null);
    }
    if (tab === 'overview') {
      fileRead('deal:' + id, () => fetchDeal(id));
      fileRead('taskrows:' + id, () => fetchHostedTaskRows(sb, id));
      a.readDocumentCount(id).catch(() => null);   // the overview shows a count only
      if (a.listThreads) a.listThreads(id).catch(() => null);
      if (a.readOverview) a.readOverview(id).catch(() => null);
      return;
    }
    // Round four: one task page needs the task (warmTaskRead); starting the whole task list here read tasks twice. Round five: the page reads the file header
    // (and the task's parties, started above) itself, as the same shared read, so they start with the route instead of after the page's script files load.
    fileRead('shell:' + id, () => fetchFileShell(id));   // round five: one task page reads the header too (one shared read), so it starts with the route
    if (tab === 'activity' && a.listActivity) a.listActivity(id).catch(() => null);
    if (tab === 'tasks' && !hint.sub) { fileRead('taskrows:' + id, () => fetchHostedTaskRows(sb, id)); a.listTaskParties(id).catch(() => null); }
    if (tab === 'documents') {
      const who = nav.userId() || '';
      a.listDocumentsPage(id, { userId: who, limit: 100 }).catch(() => null);   // the All files tab's first page
      if (a.listDealFolderNames) a.listDealFolderNames(id).catch(() => null);   // the All files tab needs the names, not the numbers
      if (a.listSignatureRequests) a.listSignatureRequests(id).catch(() => null);
      if (a.listEntityDocRequests) a.listEntityDocRequests(id).catch(() => null);
    }
  }
  a.dropFileReads = dropFileReads;
  // DASHBOARD RELOAD SPEED (Dec 4 2026): the Admin overview and the Admin dashboard's open-file read can start as soon as the signed-in person
  // is known (app.js starts them with the page script, not after the module and HR checks). They are read-only (the `read` prefix keeps the
  // write wrapper below off them) and shared inside this navigation only. The share key is the carry owner (signed-in person plus View-as /
  // demo state), the file-read generation (any View-as change or file write drops it) and the write count, so another person, a View-as start,
  // stop or switch, or a save never gets an earlier read. Nothing is kept after the navigation: the next one reads again.
  const loadDashboardRaw = a.loadDashboard;
  const adminShare = (name, fn) => {
    const who = nav.userId() || pendingAuthId || '';
    if (!who) return Promise.resolve().then(fn);   // no confirmed person: never shared
    return fileRead(name + '#' + ownerOf(who) + '#' + fileGen + '.' + writes, fn);
  };
  const needAdminNow = async () => { const u = await me(); if (!u || !u.isAdmin) throw new Error('User management is for Admins only.'); return u; };
  a.readAdminOverview = function () {
    return adminShare('admin-overview', async () => { await needAdminNow(); return fetchAdminOverview(sb, ok, camel); });
  };
  a.readAdminDashboard = function () {
    return adminShare('admin-dashboard', () => loadDashboardRaw.call(a, { ...ADMIN_DASHBOARD_OPTS }));
  };
  // SPEED (Dec 8 2026, round three): the Agent fees, the agent's note and the saved wire default of a commission task are started with the task row
  // (primeTaskExtras) and handed to the page's own ask once. Anything else, or anything stale, asks the database as before. Saving drops them.
  { const fees = a.getAgentFees, note = a.getAgentTaskNote, wire = a.getMyWireDefault;
    if (fees) { rawReads.fees = (id) => fees.call(a, id); a.getAgentFees = function (dealId) { return warmTake('fees:' + dealId) || fees.call(this, dealId); }; }
    if (note) { rawReads.note = (id) => note.call(a, id); a.getAgentTaskNote = function (id) { return warmTake('note:' + id) || note.call(this, id); }; }
    if (wire) { rawReads.wire = () => wire.call(a); a.getMyWireDefault = function () { return warmTake('wire') || wire.call(this); }; } }
  // Place Order: start its whole people list before the page is opened (the Orders page when it has drawn, the Place Order button on hover or touch).
  // The name starts with "read" so the write wrapper below leaves it alone. Place Order takes it once (listContacts opts.warm), for 90 seconds.
  // Round ten: the Place Order off-screen warm-up lays the form out with the people list only when it is already started or kept (nothing is read for it).
  a.readPlaceOrderPeopleKept = function () { return warmPeek('people') || null; };
  a.readPlaceOrderPeopleEarly = function () {
    if (!a.listContacts) return null;
    const e = warmPut('people', () => a.listContacts('', { inner: true }), PEOPLE_TTL_MS);
    return e ? e.p : null;
  };
  // CARRY: every method that is not a read is treated as a write. It drops the carried order reads before it runs and again when it
  // settles, so the refresh after a save reads fresh. A read named like a write only costs a re-read; never the other way round.
  const READ_ONLY = /^(list|get|read|preview|search|find)[A-Z]|^(twoStepGate|twoStepStatus|demoViewStatus|notificationCount|unreadCount|authGeneration|beginNavigation|sessionUser|crmMe|crmMergeFields|crmRelatedEmails|crmReport|hrMe|closingLocationFlags|closingLocationPrompt|writeSerial|watchIdentity|loadRoleAccess|fileEmailUnreadCount|orderMailUnread|filePortalUnread|emailReadCursor|emailReadIds|tcOnlyStatus|tcOnlyLoginEmails|gmailSendProblem|subscribeNotifications|requestVoicePass)$/;
  // MF-150 (Matt, Dec 14 2026, seller on a phone): a save also drops the reads shared inside the current navigation (nav.drop). The task page's tab
  // badges read the task list before the save; the next-task check after the save was handed that old list, and it was carried to the task list page,
  // so a just-completed task still showed as due or overdue until the task was opened again.
  const wrote = () => { writes += 1; carry.clear(); dropEmailListFlight(); nav.drop(); dropWarm(); dropContactTypes(); };
  // Tab speed (Dec 3 2026): a check that usually changes nothing counts as a write only when it did change something (or failed).
  // autoFillFees runs on every file tab; before this, each run dropped the carried file reads and the sidebar file list, so every tab switch read them all again.
  // A refusal from the accounting access check (off, staff only, read-only) also changed nothing: it comes before any fee is written.
  const ACCOUNTING_REFUSED = new Set([ACCOUNTING_OFF, ACCOUNTING_STAFF_ONLY, ACCOUNTING_READ_ONLY]);
  const PRESENCE_WRITE = new Set(['hrSessionHeartbeat']);
  const SOFT_WRITE = { autoFillFees: (r, err) => (err ? !ACCOUNTING_REFUSED.has(err && err.message) : !(r && r.applied === false)) };
  // These change who is signed in, their profile, demo view, role or module switches: the next navigation does the full check.
  const IDENTITY_WRITE = /^(twoStepVerify|twoStepTurnOff|resetTwoStep|setStaffTwoStepRequired|signIn|signInDev|signOut|updatePassword|provisionPortalUser|updateMyProfile|updateMyAgentProfile|saveMyWireDefault|clearMyWireDefault|startDemoView|stopDemoView|resetDemoData|admin(Create|Update|Delete)User|setModuleLive|setRoleAccess|accept\w*Invite|(create|update|archive)HrEmployee|setHrManager)$/;
  a.watchIdentity = (fn) => { if (typeof fn !== 'function') return () => {}; identityWatchers.add(fn); return () => identityWatchers.delete(fn); };
  Object.keys(a).forEach((name) => {
    const fn = a[name]; if (typeof fn !== 'function' || READ_ONLY.test(name)) return;
    const who = IDENTITY_WRITE.test(name);
    const soft = SOFT_WRITE[name];
    // Round ten: the HR presence ping (every few minutes and whenever the tab becomes visible again) only stamps this person's own HR portal session row.
    // It changes nothing the kept reads hold (people list, contact types, the Tasks rows, email lists), so it no longer throws them away; that is why the
    // first Place Order click after coming back to the tab read the directory, profiles and contact types again. It still drops the carried order reads.
    if (PRESENCE_WRITE.has(name)) { a[name] = function (...args) { carry.clear(); return fn.apply(this, args); }; return; }
    if (soft) { a[name] = function (...args) { const out = Promise.resolve().then(() => fn.apply(this, args)); out.then((r) => { if (soft(r, null)) wrote(); }, (e) => { if (soft(null, e || new Error('failed'))) wrote(); }); return out; }; return; }
    a[name] = function (...args) { if (who) dropHeld(); wrote(); let out; try { out = fn.apply(this, args); } finally { if (out && typeof out.then === 'function') Promise.resolve(out).then(() => { if (who) dropHeld(); wrote(); }, () => { if (who) dropHeld(); wrote(); }); else { if (who) dropHeld(); wrote(); } } return out; };
  });
  a.writeSerial = () => writes;
  return a;
}
