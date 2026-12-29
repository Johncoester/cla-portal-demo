// Deal detail: File Overview + dispatcher to the other file tabs (tasks, inbox, documents, contacts, activity).
import { html, raw, toText, esc, $, $$, guard, formData, modal, closeModal, options, fmtDate, fmtMoney, pill, toast } from '../ui.js?v=202611161500';
import { textToHtml, hasSignature } from '../data/gmail-email.js?v=202611191000';
import { disbursementFor } from '../data/disbursement.js?v=202611190600';
import { occSelects, yesNo } from './occ-fields.js?v=202612080820';
import { runsOrders, STAGES, DEAL_STATUSES, isProcessor, fmtPhone, localDate, US_STATE_NAMES, US_STATES, isRefi, moneyShow, moneyAmount, OUTSIDE_FILE_ROLES, contactTypeForRole } from '../data/constants.js?v=202612080470';
import { clientInfoHidden } from '../data/agent-client-info.js?v=202612121400';
import { officeDate } from '../data/office-date.js?v=202611102100';
import { modOn } from '../data/modules.js?v=202612080470';
import { slotText } from './dealclosing.js?v=202612290740';
import { pickerHtml, mountPicker } from './person-picker.js?v=202612080820';
import { buyerSellerEntry, manualPartyEntry, directoryModel, directoryChoice, directoryGroups } from '../data/file-party.js?v=202612080820';
import { cleanFileNumber } from '../data/file-number.js?v=202611222500';
import { composeModal } from './compose.js?v=202612222000';
import { sourceChoices, processorChoices, fileReferralState, referralContacts, referralPartyByCode, encodeReferral, applyReferralChange } from '../data/place-order.js?v=202612080470';
import { processorPickLabel, processorPickError } from '../data/processor-pick.js?v=202611222000';
import { closerChoices, closerInputValue, resolveCloser } from '../data/closer.js?v=202612080470';
import { preprocessorChoices, paintPreprocessorSelect, preprocessorPickLabel, preprocessorPickError, NO_PREPROCESSOR_HINT, NO_PREPROCESSOR_HOWTO } from '../data/preprocessor-pick.js?v=202612080820';
import { canManageClosingLocations } from '../data/closing-location.js?v=202612080470';
import { settlementSectionHtml, mountSettlement } from './settlement-section.js?v=202612080470';
import { sampleFacts, SAMPLE } from './theme-cards.js?v=202612161610';
import { themeOn } from '../theme.js?v=202611070139';
import { ASK_FOR_UPDATE_ON, renderClientOverview, clientSide, isPureClient, clientTabChrome } from './client-overview.js?v=202612290740';
import { agreementsForViewer } from '../data/wire-fraud-buyer.js?v=202612172135';
import { renderTcOverview, tcTabChrome } from './tc-overview.js?v=202612222000';
import { gatherReads } from '../data/read-batch.js?v=202612150810';
import { prefetchDealTab, warmDealTabs } from './deal-tab.js?v=202612290760';
import { placeText } from '../data/cla-offices.js?v=202612080470';
import { CLA_REPRESENTATION, claRepresentationWritesEnabled } from '../data/cla-representation.js?v=202611090950';
import { lenderRoleLabel } from '../data/lender-file.js?v=202612080470';
import { partyDisplayName } from '../data/party-name.js?v=202611102000';
import { existingContactByEmail, reuseContactMessage } from '../data/contact-reuse.js?v=202611249950';
import { myTasksHref } from '../data/task-board.js?v=202612180215';
import { earnestView } from '../data/earnest-commission.js?v=202611246500';
import { emdHolderSelect, wireEmdHolderFields, applyNoEmdToForm, emdDueDisplay, emdHolderDisplay } from '../data/emd-holder.js?v=202612161610';
import { emdTotal, emdInitial, emdAdditional } from '../data/emd-split.js?v=202612161610';
import { AGENT_TC_PICK, BUYER_AGENT_TC, LISTING_AGENT_TC, agentTcLabel, coordinatorContactType, fileAgents, isAgentTcPick, isAgentTcRole, isAlreadyTcMessage, linkedAgentIdsFor, selfTcOnOrderProblem, sideAgentName, tcAgentChoices, tcRolesFromLinks, tcRolesToSave, tcSideProblem } from '../data/agent-tc.js?v=202612080470';
import { assignedPartyRole, retargetOverviewParty, staffCoordinatorTitle } from '../data/party-role.js?v=202612080470';
import { parcelFieldsHtml, mountParcelFields, parcelsFromForm } from './parcel-fields.js?v=202612080820';
import { bindAddressFill } from '../data/address-fill.js?v=202612080470';
import { countyFieldHtml, mountCountySelect } from './county-field.js?v=202612161610';
import { agentFeesPointer } from './agent-fees-box.js?v=202612151040';
import { tcOnlyMap, tcOnlyPreviewNote, canReadTcOnly } from '../data/tc-only.js?v=202611301500';
import { parseMilestones, visibleMilestonesDoneCount, isVisibleMilestone, VISIBLE_MILESTONE_COUNT } from '../data/milestones.js?v=202612171715';
import { applyActing, writeActing, kindOfRole } from '../data/acting-role.js?v=202612111400';
import { claTeamMembers } from '../data/cla-team.js?v=202612151430';
// The Settlement card (with its agent dropdowns) is drawn only off the staff view, for someone who runs orders.
export const autoFillToast = (r) => `Fees filled in from CLA rates: ${r.added} added, ${r.updated} updated${r.retired ? `, ${r.retired} retired` : ''}${r.kept ? `, ${r.kept} changed by hand kept` : ''}.`;
const agentDropdownsShown = (user) => !!user && (!!user.accountRole || user.role === 'Outside user') && runsOrders(user);
function staffSections(ctx, dealId) {
  const { api } = ctx;
  const user = ctx.user;
  const readOverview = (id) => (ctx.api.readOverview ? ctx.api.readOverview(id) : ctx.api.getOrderOverview(id));
  return gatherReads({
    ag: () => ctx.api.listAgreements(dealId).catch(() => ({ pending: 0 })),
    notes: () => (!user.accountRole && api.listOrderNotes ? ctx.api.listOrderNotes(dealId).catch(() => []) : Promise.resolve([])),
    salesStaff: () => (runsOrders(user) ? ctx.api.listSalesStaff().catch(() => []) : Promise.resolve([])),
    ov: () => readOverview(dealId),
    ur: () => ctx.api.listUpdateRequests(dealId),
    inv: () => ctx.api.listSharedAccess(dealId),
    splits: () => (!user.accountRole && user.role !== 'Outside user' && ctx.api.listUnderwriterSplits ? ctx.api.listUnderwriterSplits().then((r) => (r && r.rows) || []).catch(() => []) : Promise.resolve([])),
    demoLocked: () => (ctx.api.demoViewStatus ? ctx.api.demoViewStatus().then((d) => !!((d || {}).active)).catch(() => true) : Promise.resolve(false)),
    // PERF-OVERVIEW-1 (John, Nov 19 2026): these three ran one after another after the batch above. They now run with it.
    closerStaff: () => (runsOrders(user) && api.listActiveStaff ? Promise.resolve().then(() => api.listActiveStaff()).catch(() => []) : Promise.resolve([])),
    locations: () => (!user.accountRole && user.role !== 'Outside user' && api.listClosingLocations ? Promise.resolve().then(() => api.listClosingLocations(dealId)).catch(() => []) : Promise.resolve([])),
    // The whole contact directory feeds only the agent dropdowns on the Settlement card. Staff File Overview does not draw that card,
    // so staff do not load the directory when the page opens. The Add buyer / seller / agent / lender window loads it when it opens.
    contactChoices: () => (agentDropdownsShown(user) && api.listContacts ? Promise.resolve().then(() => api.listContacts()).catch(() => []) : Promise.resolve([])),
  });
}

// Tab speed (Dec 3 2026): the fee fill-in check ran on every tab of a file (4-5 reads each time). When it found nothing to fill in, the next
// tabs of the same file skip it for 30 s, as long as nothing was saved in between (writeSerial) and it is the same person.
const AUTO_FILL_QUIET_MS = 30000; let autoFillQuiet = null;
// Tabs whose drawing can mark something read (a conversation, an email) count after they draw; the rest count while they draw.
const chromeWithTab = (tab) => tab !== 'inbox' && tab !== 'email';
function autoFillDue(api, userId, dealId) {
  const q = autoFillQuiet; if (!q || typeof api.writeSerial !== 'function') return true;
  return !(q.user === userId && q.deal === dealId && q.w === api.writeSerial() && Date.now() - q.at < AUTO_FILL_QUIET_MS);
}
// The accounting access check refused (off, staff only, read-only): nothing to fill in for this person here either.
const autoFillRefused = (e) => (/^Accounting is (turned off on this portal|for CLA staff only|read-only for your role)\.$/.test((e && e.message) || '') ? { applied: false, refused: true } : null);
function autoFillChecked(api, userId, dealId, r) {
  autoFillQuiet = r && r.applied === false && typeof api.writeSerial === 'function' ? { user: userId, deal: dealId, w: api.writeSerial(), at: Date.now() } : null;
}
// Reload speed (Dec 3 2026): work the first screen does not show (the fee fill-in check) starts once the page is on screen, not in
// the same burst of reads as the page itself. A page that is replaced before it is shown skips it; the next open of the file runs it.
export async function render(ctx) {
  const after = [];
  const v = await renderFile(ctx, after);
  if (!after.length || !v || typeof v !== 'object' || v.redirect) return v;
  const own = v.mount;
  // Round four: on one task page the fee fill-in check (accounting access, fees, payoffs) waits until the task form has been painted.
  const later = !!(ctx.params && ctx.params.tab === 'tasks' && ctx.params.sub);
  const run = () => after.splice(0).forEach((fn) => { try { fn(); } catch (e) { /* best effort */ } });
  return { ...v, mount(root, c) {
    if (own) own.call(v, root, c);
    if (!later) { run(); return; }
    const idle = () => (typeof requestIdleCallback === 'function' ? requestIdleCallback(run, { timeout: 1500 }) : setTimeout(run, 250));
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(idle)); else setTimeout(idle, 0);
  } };
}
async function renderFile(ctx, after) {
  const { api, params } = ctx; const tab = params.tab;
  const tabName = params.tab || 'overview';
  // Francis, Nov 9: Contacts (and Edit-order party lists) need deal.participants. readFileShell leaves participants [].
  // Keep the shell for tabs that only need the file header (tasks, documents, …).
  const NEEDS_PARTIES = tabName === 'overview' || tabName === 'contacts';
  // Round four: an outside user on ONE task page (tasks/<id>) also gets the header only. The task page reads that task's parties itself
  // (listTaskParties), so the full file read (people, entities, sales, source, contact types) is not needed there and was read twice.
  const oneTaskPage = tabName === 'tasks' && !!params.sub;
  const staffShell = !NEEDS_PARTIES && !!api.readFileShell && !!ctx.user && ctx.user.role !== 'Outside user' || (oneTaskPage && !!api.readFileShell);
  const staffOverview = tabName === 'overview' && ctx.user && !ctx.user.accountRole && ctx.user.role !== 'Outside user' && ctx.user.role !== 'Transaction Coordinator';
  const dealP = staffShell ? api.readFileShell(params.id) : (api.readDeal ? api.readDeal(params.id) : api.getDeal(params.id));
  const tabP = prefetchDealTab(tabName, params.sub);
  warmDealTabs(tabName);
  let earlySections = null;
  if (staffOverview) { try { earlySections = staffSections(ctx, params.id); } catch (e) { earlySections = Promise.reject(e); } if (earlySections) earlySections.catch(() => {}); }
  const deal = await dealP;
  // per-file roles: on this order an outside user acts as their role HERE (deal.myRole), e.g. Buyer Agent here, Client-Buyer elsewhere.
  // Staff who run orders keep the staff file view. Other staff added as a buyer, seller or agent on this file act in that file role.
  const partyOnFile = (deal.myRoles || []).filter((r) => OUTSIDE_FILE_ROLES.includes(r));
  // MF-114: opening a file (an invite link included) switches View as to this file's role, so the rest of the portal follows (self-rep files hold both)
  if (ctx.user.actingAs && deal.myRole && !deal.selfRep && kindOfRole(deal.myRole) !== ctx.user.actingAs && writeActing(ctx.user, kindOfRole(deal.myRole))) Object.assign(ctx.user, applyActing(ctx.user));
  const user = ctx.user.role === 'Outside user' && deal.myRole
    ? { ...ctx.user, role: deal.myRole, roles: deal.myRoles || [deal.myRole], selfRep: !!deal.selfRep, accountRole: ctx.user.role }
    : (partyOnFile.length && !runsOrders(ctx.user)
      ? { ...ctx.user, role: partyOnFile[0], roles: partyOnFile, selfRep: !!deal.selfRep, accountRole: ctx.user.role }
      : ctx.user);
  ctx = { ...ctx, user };
  // REC-CALC-9 (John, Nov 24 2026): opening a file fills in its fees from CLA rates once the order has the basics (the Accounting tab does it itself)
  if (api.autoFillFees && tab !== 'accounting' && !user.accountRole && user.role !== 'Outside user' && runsOrders(user) && autoFillDue(api, user.id, deal.id)) {
    after.push(() => Promise.resolve().then(() => api.autoFillFees(deal.id)).then((r) => { autoFillChecked(api, user.id, deal.id, r); return r; }, (e) => { autoFillChecked(api, user.id, deal.id, autoFillRefused(e)); throw e; }).then((r) => { if (r && r.applied && (r.added || r.updated || r.retired)) toast(autoFillToast(r)); }).catch(() => {}));
  }
  const here = [['Orders', '#/orders'], [deal.fileNumber, `#/deals/${deal.id}`]];
  if (tab === 'spouse') throw new Error('That page does not exist.');
  if (tab === 'accounting' && !(api.features || {}).accounting) throw new Error('That page does not exist.');
  if (tab === 'title' && !(api.features || {}).title) throw new Error('That page does not exist.');   // John, Nov 4: order > Title behind the `title` flag
  if (tab === 'contacts' && user.accountRole && isPureClient(user)) throw new Error('Your closing team is on the Overview.');   // buyer (Nov 4 call) and seller (mirror): no Contacts tab. Accounting stays behind its module switch on CLA Portal Live Test.
  // CLIENT TABS (John, Nov 4: every buyer tab in the light client layout; same for the seller): the tab's own content, under the client file line +
  // pill tabs, drawn in the client shell (app.js: white top bar, CLA logo, no sidebar). The content and its rules are unchanged.
  if (tabP && user.role === 'Transaction Coordinator' && !user.accountRole) {
    // Tab speed (Dec 3 2026): the tab chrome (counts) is read while the tab draws, not after it. Messages and Email still count after
    // the tab, because opening a conversation there marks it read.
    const topP = chromeWithTab(tab) ? tcTabChrome(ctx, deal, tab) : null; if (topP) topP.catch(() => {});
    const mod = await tabP; const v = await mod.render({ ...ctx, deal });
    const top = topP ? await topP : await tcTabChrome(ctx, deal, tab);
    return { ...v, deal, crumbs: [...here, ...(v.crumbs || [])], tcPage: true, body: html`<div class="co-page tc-page" data-tc-tabpage="${tab}">${top}<section class="co-card co-tabcard"><div class="co-cb">${v.body}</div></section></div>` };
  }
  if (tabP && user.accountRole && clientSide(user)) {
    const topP = chromeWithTab(tab) ? clientTabChrome(ctx, deal, tab, { light: oneTaskPage }) : null; if (topP) topP.catch(() => {});
    const mod = await tabP; const v = await mod.render({ ...ctx, deal });
    const top = topP ? await topP : await clientTabChrome(ctx, deal, tab, { light: oneTaskPage });
    return { ...v, deal, crumbs: [...here, ...(v.crumbs || [])], clientPage: { deal, side: clientSide(user), tab }, body: html`<div class="co-page co-tabpage" data-client-tab="${tab}">${top}<section class="co-card co-tabcard"><div class="co-cb">${v.body}</div></section></div>` };
  }
  if (tabP) { const mod = await tabP; const v = await mod.render({ ...ctx, deal }); return { ...v, deal, crumbs: [...here, ...(v.crumbs || [])] }; }
  if (tab !== 'overview') throw new Error('That page does not exist.');
  if (user.role === 'Transaction Coordinator' && !user.accountRole) {
    // AF-3 / FF-101c: Agent fees sit under each agent task section on Tasks (not above the TC overview)
    const tc = await renderTcOverview(ctx, deal);
    if (!tc || typeof tc !== 'object') return tc;
    return { ...tc, deal };
  }
  // CLIENT OVERVIEW (John, Nov 4): the buyer / seller get the redesigned overview (client-overview.js) in place of the old overview + card summary (no Cash to Close / payoff mockup figures for clients).
  if (user.accountRole && clientSide(user)) {
    const ov0 = await (ctx.api.readOverview ? ctx.api.readOverview(deal.id) : ctx.api.getOrderOverview(deal.id));   // tab speed: the same carried read as the tab counts
    { const co = await renderClientOverview({ ...ctx, wireModal, shareModal: (o) => shareModal(ctx, deal, ov0, o) }, deal, here); return { ...co, deal }; }   // MF-112: the old "where will you be at closing" to-do no longer shows on the client overview
  }
  // The sections need the file id, not the party rows. They run with the file read, and the page still waits for every section.
  // FF-101c: Agent fees moved off File Overview onto the buyer/listing agent task sections (Tasks tab).
  const claTeamP = (user.role === 'Outside user' || user.accountRole === 'Outside user') && ctx.api.listFileClaTeam ? ctx.api.listFileClaTeam(deal.id).catch(() => []) : null;   // MF-160: agents' CLA contacts, read with the sections
  const pack = await (earlySections || staffSections(ctx, deal.id));
  const { ag: agRaw, salesStaff, ov, ur, inv, splits, demoLocked } = pack;
  const ag = agreementsForViewer(user, agRaw);   // MF-169: the wire awareness checkbox no longer counts as pending for agents
  deal.staffOrderNotes = pack.notes;   // John, Nov 4: staff-only order notes (Title module sticky notes; never clients / agents)
  const staffView = !user.accountRole && user.role !== 'Outside user';
  const canEdit = runsOrders(user) && !demoLocked;
  const closerStaff = canEdit ? (pack.closerStaff || []) : [];
  const contactChoices = canEdit && !staffView ? (pack.contactChoices || []) : [];
  const locations = staffView ? (pack.locations || []) : [];
  const settlement = { staffView, canEdit, canEditSigning: staffView && canManageClosingLocations(user) && !demoLocked, closerStaff, contactChoices, locations };
  const v = overview({ ...ctx, demoLocked, settlement }, deal, here, ag, salesStaff, ov, splits); const extra = agentPanels(ctx, deal, ov, ur, inv); const done = placedPanel(deal);
  const staffLayout = staffView ? html`${staffSummaryHtml(deal)}${closingTeamHtml(deal)}` : '';
  const agentTeam = claTeamP ? agentClaTeamHtml(await claTeamP) : '';
  return { ...v, deal, body: html`${done.html}${v.head}${extra.top}${agentTeam}${staffLayout}${v.body}${extra.bottom}`, mount(root) { done.mount(root); v.mount(root); extra.mount(root); } };
}

// REDESIGN (John, Nov 3): the confirmation after Place Order. ordernew.js leaves a note in sessionStorage (key below) and opens the new order; the
// panel is shown once, at the top of that order's overview: file number, what was created, what was not, and the next things to do.
const PLACED_KEY = 'cla-portal-new:placed';
function placedPanel(d) {
  let p = null; try { p = JSON.parse(sessionStorage.getItem(PLACED_KEY) || 'null'); } catch (e) { p = null; }
  if (!p || p.dealId !== d.id) return { html: '', mount() {} };
  sessionStorage.removeItem(PLACED_KEY);
  const refi = isRefi(p.transactionType); const a = p.added || {};
  const LBL = { 'Client-Buyer': refi ? ['borrower', 'borrowers'] : ['buyer', 'buyers'], 'Client-Seller': ['seller', 'sellers'], 'Buyer Agent': ['buyer agent', 'buyer agents'], 'Listing Agent': ['listing agent', 'listing agents'], Lender: ['lender', 'lenders'], 'Transaction Coordinator': ['transaction coordinator', 'transaction coordinators'], 'Sales Team': ['sales team member', 'sales team members'] };
  const tcCount = (a[BUYER_AGENT_TC] || 0) + (a[LISTING_AGENT_TC] || 0);
  const who = Object.keys(LBL).filter((r) => a[r]).map((r) => `${a[r]} ${LBL[r][a[r] === 1 ? 0 : 1]}`);
  if (tcCount) who.push(`${tcCount} transaction coordinator${tcCount === 1 ? '' : 's'}`);
  const body = html`<section class="placed-confirm" data-placed-confirm role="status" aria-live="polite">
    <div class="placed-icon" aria-hidden="true">&#10003;</div>
    <div class="placed-main"><p class="eyebrow">Order placed</p><h2>Order <span data-placed-file>${p.fileNumber}</span> is open</h2>
      <p class="muted">${p.address} &middot; ${p.transactionType}</p>
      <ul class="checklist">
        <li>${who.length ? html`Added ${who.join(', ')}` : 'No people added yet (add them on the Contacts tab)'}${p.tasks ? html`; <strong>${p.tasks}</strong> intake task(s) created for them` : ''}.</li>
        <li>${p.docs ? html`${p.docs} document(s) saved to the Documents tab.` : 'No documents attached yet.'}</li>
        ${(() => { const iv = p.invites || { sent: [], notSent: [] }; return html`${iv.sent.length ? html`<li data-placed-invites>Portal invite emailed from testportal@clatitle.com to ${iv.sent.join(', ')}.</li>` : html`<li data-placed-invites>No portal invites were sent (nobody with an email in a buyer, seller, agent or agent TC role).</li>`}${iv.notSent.length ? html`<li class="warn-text" data-placed-invites-not>Not invited: ${iv.notSent.join(' | ')}. Use Resend portal invite on the Contacts tab.</li>` : ''}`; })()}
        <li>No texts were sent.</li>
        ${(p.skipped || []).length ? html`<li class="warn-text">Not added (nobody picked from the list): ${p.skipped.join(', ').toLowerCase()}.</li>` : ''}
        ${(p.problems || []).length ? html`<li class="err-text">Not added: ${p.problems.join(' | ')}</li>` : ''}
      </ul>
      <div class="placed-actions"><a class="m-btn" href="#/deals/${d.id}/tasks">View tasks</a><a class="ghost" href="#/deals/${d.id}/contacts">Contacts &amp; invites</a><a class="ghost" href="#/deals/${d.id}/documents">Documents</a><a class="ghost" href="#/orders/new">Place another order</a><a class="ghost" href="#/orders">Open Orders</a></div></div>
    <button type="button" class="placed-x" data-placed-close aria-label="Close the confirmation">&times;</button></section>`;
  return { html: body, mount(root) { window.scrollTo(0, 0); const x = $('[data-placed-close]', root); if (x) x.addEventListener('click', () => { const s = $('[data-placed-confirm]', root); if (s) s.remove(); }); } };
}

// opposing side (outside viewers): the adapter sends no phone/email; say where to go instead
export const HIDDEN_CONTACT = 'Contact through CLA Title';
// Matt, Nov 3 (b): a buyer / seller who is an entity shows the entity and its Entity Representative (rep phone / email follow the same opposing-side rule)
export const entityLine = (e) => (e ? html`<div class="entity-line small" data-entity="${e.name}">Entity: <strong>${e.name}</strong>${e.type ? ` (${e.type})` : ''}${e.repName || e.repTitle || e.repPhone || e.repEmail ? html`<br>Entity Representative: ${[e.repName, e.repTitle].filter(Boolean).join(', ') || '\u2014'}${e.repPhone || e.repEmail ? html`<br><span class="muted">${[fmtPhone(e.repPhone), e.repEmail].filter(Boolean).join(' \u00b7 ')}</span>` : ''}` : ''}</div>` : '');
const partyName = (p) => partyDisplayName(p);
const entityExtra = (p) => { const e = p && p.entity; if (!e) return ''; if (partyName(p) !== e.name) return entityLine(e); const rep = [e.repName, e.repTitle].filter(Boolean).join(', '); if (!e.type && !rep && !e.repPhone && !e.repEmail) return ''; return html`<div class="entity-line small" data-entity="${e.name}">${e.type ? html`<span class="muted">${e.type}</span>` : ''}${rep ? html`<br>Representative: ${rep}` : ''}${e.repPhone || e.repEmail ? html`<br><span class="muted">${[fmtPhone(e.repPhone), e.repEmail].filter(Boolean).join(' \u00b7 ')}</span>` : ''}</div>`; };
const person = (p) => { if (!p) return html`<div class="muted">Not specified</div>`; const name = partyName(p); const company = p.contact.company && p.contact.company !== name ? p.contact.company : ''; return html`<div class="person" data-person="${p.contactId}">${entityExtra(p)}<strong>${name}${p.removed ? ' (removed)' : ''}</strong>${p.contact.contactHidden ? html`<br><span class="muted contact-hidden">${HIDDEN_CONTACT}</span>` : html`<br><span class="muted">${p.contact.email}</span><br><span class="muted">${fmtPhone(p.contact.phone)}</span>`}${company ? html`<br><span class="muted">${company}</span>` : ''}</div>`; };

const named = (d, role) => (d.participants || []).filter((p) => p.role === role && !p.removed && p.contact).map((p) => partyName(p)).filter(Boolean);
export function fileIdentityHtml(d) {
  const buyers = named(d, 'Client-Buyer');
  const sellers = named(d, 'Client-Seller');
  const who = (list) => (list.length ? list.join(', ') : 'None');
  return html`<section class="op-file-id" data-file-identity aria-label="This file">
    <div><span class="op-box-label">${isRefi(d) ? 'Borrower' : 'Buyer'}</span> <b data-file-buyers>${who(buyers)}</b></div>
    <div><span class="op-box-label">Seller</span> <b data-file-sellers>${who(sellers)}</b></div></section>`;
}

// FF-050 (Francis, Nov 11 email): Edit File Number sits under Configuration. New files still get a number on their own.
export function configurationSection(d) {
  return html`<section data-file-config aria-label="Configuration">
    <div class="box-title"><h2>Configuration</h2></div>
    <div class="card"><p>File number <strong data-config-file-number>${d.fileNumber}</strong></p>
      <p class="muted small">New files still get a number automatically. Use this when the number should match CLA's internal numbering or a transaction reference.</p>
      <button type="button" class="ghost" data-edit-file-number>Edit File Number</button></div></section>`;
}
function editFileNumberModal(api, d, refresh) {
  const m = modal('Edit File Number', html`<form id="efn" class="form-grid" novalidate>
    <p class="span2 muted small">This file is <strong>${d.fileNumber}</strong>. Saving a new number updates Open Orders, the file header, and search. New orders still get a number on their own.</p>
    <label class="span2">File number<input name="fileNumber" required maxlength="40" value="${d.fileNumber}" data-file-number-input autocomplete="off"></label>
    <p class="span2 notice warn small" data-file-number-error hidden></p>
    <div class="span2"><button class="m-btn" type="submit">Save file number</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`, { wide: true });
  const form = $('#efn', m); const err = $('[data-file-number-error]', form); const input = $('[name=fileNumber]', form);
  const show = (message) => { err.hidden = false; err.textContent = message; input.focus(); };
  form.addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const cleaned = cleanFileNumber(input.value);
    if (!cleaned.ok) { show(cleaned.error); return; }
    err.hidden = true; err.textContent = '';
    try { await api.updateFileNumber(d.id, cleaned.value); }
    catch (ex) { show((ex && ex.message) || 'The file number was not saved. Check the number and try again.'); return; }
    closeModal(); toast('File number saved'); refresh();
  }));
}

function overview({ api, user, refresh, demoLocked, settlement = null }, d, crumbs, ag, salesStaff = [], ov = null, splits = []) {
  const staffView = !user.accountRole && user.role !== 'Outside user';
  const canWire = staffView || (user.roles || [user.role]).includes('Client-Buyer');   // Matt, Oct 31: buyer only (plus CLA staff)
  const sc = d.scheduledClosing;
  const by = (role) => d.participants.find((p) => p.role === role); const all = (role) => d.participants.filter((p) => p.role === role); const edit = runsOrders(user) && !demoLocked;
  // REFINANCE (John, Nov 3): no purchase price, EMD, sellers or realtors; the borrower(s) are the Client-Buyer rows. An older refinance that still has a
  // seller / agent / price keeps showing it (nothing is hidden that is on the file), but nothing new can be added.
  const refi = isRefi(d); const B = refi ? 'Borrower' : 'Buyer';
  const showSellers = !refi || all('Client-Seller').length; const showAgents = (r) => !refi || all(r).length; const showPrice = !refi || d.purchasePrice != null; const showEmd = !refi || d.emdAmount != null || d.emdAdditionalAmount != null || d.emdDueDate;
  const stageWord = (i) => (staffView ? staffTrackerLabel(i) : STAGES[i]);
  const milestoneDone = parseMilestones(d.milestonesDone, d.stage, d.status);
  const tracker = STAGES.map((s, i) => !isVisibleMilestone(i) ? '' : html`<li class="${milestoneDone[i] ? 'done' : ''}"><button type="button" class="step" ${edit ? '' : raw('disabled')} data-stage="${i}" title="${edit ? (milestoneDone[i] ? 'Uncheck this milestone' : 'Check this milestone') : s}" aria-pressed="${milestoneDone[i] ? 'true' : 'false'}"></button><span>${stageWord(i)}</span></li>`);
  const stage = Math.max(0, Math.min(STAGES.length - 1, Number(d.stage) || 0)); const today = localDate();
  const completeN = visibleMilestonesDoneCount(milestoneDone);   // MF-168: counts the 10 shown steps only
  const toGo = d.closingDate ? Math.round((Date.parse(d.closingDate + 'T12:00:00') - Date.parse(today + 'T12:00:00')) / 864e5) : null;
  const openN = ov ? (staffView ? ov.counts.tasks : ov.outstanding) : d.openTasks;
  const portalN = Number(d.unread) || (ov && ov.counts && Number(ov.counts.inbox)) || 0;
  const emailN = (ov && ov.counts && Number(ov.counts.email)) || 0;
  const glance = html`<div class="op-glance" data-glance><span class="muted">At a glance:</span>
    ${showPrice ? html`<span data-purchase-price>Purchase <b>${fmtMoney(d.purchasePrice) || '\u2014'}</b></span>` : ''}<span data-loan-amount>Loan <b>${fmtMoney(d.loanAmount) || '\u2014'}</b></span>
    ${showEmd ? html`<span data-emd-amount>Initial Deposit <b>${emdInitial(d) == null ? '\u2014' : fmtMoney(emdInitial(d))}</b></span><span data-emd-additional>Additional Deposit <b>${emdAdditional(d) == null ? '\u2014' : fmtMoney(emdAdditional(d))}</b></span><span data-emd-due>EMD due <b>${emdDueDisplay(d.emdDueDate, d.emdHolder, fmtDate) || '\u2014'}</b></span>` : ''}
    ${staffView ? '' : html`<span data-settlement>Settlement <b>${fmtDate(d.closingDate) || 'not set'}</b>${toGo != null && toGo >= 0 ? ` (${toGo === 0 ? 'today' : `${toGo} day${toGo === 1 ? '' : 's'}`})` : ''}</span>`}
    ${staffView ? (() => { const db = disbursementFor(d); return html`<span data-disbursement="${db.source}">Disbursement <b>${fmtDate(db.date) || 'not set'}</b> <span class="muted small">(${db.note})</span></span>`; })() : ''}
    ${openN != null ? html`<span data-open-tasks><a href="#/deals/${d.id}/tasks"><b>${openN}</b> ${staffView ? 'open task' : 'task'}${openN === 1 ? '' : 's'}${staffView ? '' : ' for you'}</a></span>` : ''}
    ${emailN ? html`<span data-email-unread><a href="#/deals/${d.id}/email"><b>${emailN}</b> unread email${emailN === 1 ? '' : 's'}</a></span>` : ''}
    ${edit && !refi ? html`<span data-occ-primary>Primary residence <b>${yesNo(d.primaryResidence)}</b></span><span data-occ-fthb>First-time buyer <b>${yesNo(d.firstTimeBuyer)}</b></span>` : ''}
    ${edit ? html`<button class="icon-edit" id="editdeal" title="Edit order details" aria-label="Edit order details">&#9998;</button>` : ''}</div>`;
  const staffStatus = html`<div class="op-status-extra" data-staff-status-extra>
    ${(() => { const db = disbursementFor(d); return html`<span data-disbursement="${db.source}">Disbursement <b>${fmtDate(db.date) || 'not set'}</b> <span class="muted small">(${db.note})</span></span>`; })()}
    ${openN != null ? html`<span data-open-tasks><a href="#/deals/${d.id}/tasks"><b>${openN}</b> open task${openN === 1 ? '' : 's'}</a></span>` : ''}
    ${emailN ? html`<span data-email-unread><a href="#/deals/${d.id}/email"><b>${emailN}</b> unread email${emailN === 1 ? '' : 's'}</a></span>` : ''}</div>`;
  const head = html`<section class="op-status" data-status-bar aria-label="Order status">
      <div class="op-status-top"><span class="op-status-label">ORDER STATUS &middot; <b data-status-step>${completeN} of ${VISIBLE_MILESTONE_COUNT} complete</b>${ov && !staffView ? html` &middot; <span class="muted">your closing progress: <strong data-progress-step>${ov.progress.phaseName}</strong></span>` : ''}</span>
        <span class="op-status-right">${edit ? html`<select id="statussel" aria-label="Order status">${options(DEAL_STATUSES, d.status)}</select>${staffView ? html` <button class="icon-edit" id="editdeal" title="Edit order details" aria-label="Edit order details">&#9998;</button>` : ''}` : pill(d.status, d.status === 'Open' ? 'ok' : '')}</span></div>
      <ol class="tracker op-steps mf168-steps" data-milestones>${tracker}</ol>${edit ? html`<p class="muted small op-hint">Click a milestone to check or uncheck it, in any order. Checking Disbursed Funds closes an open order. Unchecking it does not reopen the file.</p>` : ''}
      ${staffView ? staffStatus : glance}</section>
    ${staffView ? '' : html`<div class="op-title deal-head"><h1 class="op-address" data-op-address>${d.street}, ${d.city}, ${d.state} ${d.zip}</h1><span class="op-order-no order-no" data-op-order-no>Order # ${d.fileNumber}</span>${d.fileTitle ? html` <span class="file-title" data-file-title>${d.fileTitle}</span>` : ''}${d.agentParties && d.agentParties.length ? html` <span class="pill warn agent-party">Agent is a party</span>` : ''}</div>`}
    ${staffView ? (edit && !d.processorId ? html`<div class="notice warn" data-unassigned-processor>This file has no processor yet. Click the Processor row to assign one.</div>` : '') : html`<p class="op-sub muted" data-op-sub>${d.transactionType || 'Purchase'}${d.county ? html` &middot; <span data-county-head>${d.county} County</span>` : ''}${d.parcelId ? html` &middot; Parcel <span data-parcel-id>${d.parcelId}</span>` : ''}<span data-county hidden>${d.county || '\u2014'}</span> &middot; Opened ${fmtDate(d.openDate)} &middot; Processor ${d.processorId ? html`<span data-processor-name>${d.processorName || 'assigned'}</span>` : staffView ? html`<span class="pill warn" data-unassigned-processor title="Click the Processor row to assign one">Unassigned</span>` : 'not set'} &middot; Preprocessor ${d.preprocessorUserId || d.preprocessorName ? html`<span data-preprocessor-name>${d.preprocessorName || 'assigned'}</span>` : 'not set'}${staffView ? html` &middot; Closer <span data-closer>${d.closerName || 'not set'}</span>` : ''}${d.tcUserId ? html` &middot; TC <span data-tc-name>${d.tcName || 'assigned'}</span>` : staffView ? html` &middot; TC <span class="muted" data-tc-none>not assigned</span>` : ''}${staffView && (claRepresentationWritesEnabled(api) || d.claRepresentation) ? html` &middot; <span data-cla-representation>CLA represents: ${d.claRepresentationLabel || 'Not recorded'}</span>` : ''}${staffView ? html` &middot; <span data-source-of-business>Source of business: ${d.sourceOfBusinessLabel || 'Not set'}</span>` : ''}${ov && ov.orderDetails.agencyLicenseId ? html` &middot; Agency License ID <span data-license>${ov.orderDetails.agencyLicenseId}</span>` : ''}</p>`}
    ${staffView ? '' : html`${moneyRow(d, { canWire: staffView ? false : canWire, staffView, showEmd })}${earnestBlock(d, showEmd)}`}
    ${!staffView && portalN ? html`<div class="op-actions"><a class="new-msg" href="#/deals/${d.id}/inbox" data-portal-unread="${portalN}">${portalN} new message(s)</a></div>` : ''}
    ${d.agentParties && d.agentParties.length ? html`<div class="notice warn" data-agent-party><strong>Agent is a party.</strong> ${d.agentParties.map((p) => `${p.name} is the ${p.label}`).join('; ')} on this file (a licensee buying or selling for themselves). Make sure the licensee disclosure is on file.</div>` : ''}
    ${d.selfRep ? html`<div class="notice info" data-self-rep>You are the <strong>${d.myRoleLabel}</strong> on this file. Your tasks as the client and as the agent are in one list; the history records which capacity you acted in.</div>` : ''}
    ${!staffView && sc ? html`<div class="notice info" data-scheduled-closing><strong>Closing scheduled:</strong> ${slotText(sc.at)} &middot; ${placeText(sc.location, sc.officeId, sc.officeName)}${sc.note ? html` &middot; ${sc.note}` : ''} <a href="#/deals/${d.id}/closing">details</a></div>` : ''}
    ${ag && ag.pending ? html`<div class="notice warn" data-agreements-pending>You have <strong>${ag.pending}</strong> agreement(s) to read and acknowledge (including the Wire Fraud Warning). <a href="#/deals/${d.id}/agreements">Open Agreements</a></div>` : ''}
    ${refi ? html`<p class="notice info" data-refi-note><strong>Refinance.</strong> No purchase price, EMD, sellers or realtors on this order: the people are the borrower(s), salespeople, the Processor and the Lender.</p>` : ''}`;
  const lenderLine = d.lenderName || d.lenderContact || d.lenderEmail || d.lenderPhone ? html`<b>${d.lenderName || d.lenderContact}</b>${d.lenderName && d.lenderContact ? html` &middot; ${d.lenderContact}` : ''}${d.lenderEmail || d.lenderPhone ? html`<br><span class="muted small">${[d.lenderEmail, fmtPhone(d.lenderPhone)].filter(Boolean).join(' \u00b7 ')}</span>` : ''}`
    : by('Lender') ? html`<b>${by('Lender').contact.firstName} ${by('Lender').contact.lastName}</b>${by('Lender').contact.company ? html`<br><span class="muted small">${by('Lender').contact.company}</span>` : ''}` : Number(d.loanAmount) ? html`<b>Not yet entered</b>` : html`<b>None (cash)</b>`;
  const body = html`
    ${staffView && edit ? configurationSection(d) : ''}
    ${staffView ? '' : settlementSectionHtml({ deal: d, user, demoLocked, contacts: (settlement && settlement.contactChoices) || [], closerStaff: (settlement && settlement.closerStaff) || [], locations: (settlement && settlement.locations) || [] })}
    <div class="box-title"><h2><span class="h-ico"></span>Parties</h2><a class="ghost right" href="#/deals/${d.id}/contacts">All contacts</a></div>
    ${partiesList(d, ov, staffView, { splits, edit, source: staffView ? (d.sourceOfBusiness || '') : '', sourceLabel: staffView ? (d.sourceOfBusinessLabel || '') : '', viewer: user })}
    ${staffView ? html`<div class="op-party-tools" data-party-tools>${edit ? html`<button type="button" class="ghost" data-add-party="Client-Buyer">+ Add ${B.toLowerCase()}</button>${!refi ? html` <button type="button" class="ghost" data-add-party="Client-Seller">+ Add seller</button> <button type="button" class="ghost" data-add-party="Buyer Agent">+ Add buyer's agent</button> <button type="button" class="ghost" data-add-party="Listing Agent">+ Add listing agent</button> <button type="button" class="ghost" data-add-party="${AGENT_TC_PICK}">+ Add transaction coordinator</button>` : ''} <button type="button" class="ghost" data-add-party="Lender">+ Add lender</button>` : ''}
      <span class="op-sales">Salespeople: ${(d.salesPeople || []).length ? (d.salesPeople || []).map((s, i) => html`${i ? ', ' : ''}<span class="nowrap" data-sales-person="${s.id}">${s.name}${edit ? html` <button class="ghost" data-rm-sales="${s.id}" title="Remove from this order" aria-label="Remove ${s.name}">&times;</button>` : ''}</span>`) : 'Not specified'}
      ${edit && salesStaff.filter((s) => !(d.salesPersonIds || []).includes(s.id)).length ? html` <select id="addsales" aria-label="Add a salesperson"><option value="">+ Add salesperson&hellip;</option>${options(salesStaff.filter((s) => !(d.salesPersonIds || []).includes(s.id)), '', (s) => `${s.firstName} ${s.lastName} (${s.role})`, (s) => s.id)}</select>` : ''}</span></div>` : ''}
    <div class="box-title"><h2><span class="h-ico"></span>Notes</h2></div>
    <div class="op-notes" data-notes>${d.notes ? html`<div class="op-note">${d.notes}</div>` : html`<p class="muted">No notes on this order.</p>`}${(d.staffOrderNotes || []).length ? html`<ul class="tt-notes" data-order-notes>${d.staffOrderNotes.slice(0, 5).map((n) => html`<li data-onote="${n.category}"><span class="pill">${n.category}</span> ${n.body.length > 220 ? n.body.slice(0, 220) + '…' : n.body} <span class="muted small">${n.byName}${n.issueResolved ? ' · resolved' : ''}</span></li>`)}</ul>${modOn('title') ? html`<a class="small" href="#/deals/${d.id}/title?v=notes" data-title-notes>All order notes (Title)</a>` : ''}` : ''}${edit ? html`<button type="button" class="ghost" data-edit-notes>${d.notes ? 'Edit note' : '+ Add note'}</button>` : ''}</div>
    ${edit ? automationSection(d, refi) : ''}
    ${staffView ? '' : html`<div class="box-title"><h2><span class="h-ico"></span>Order Contacts</h2><a class="ghost right" href="#/deals/${d.id}/contacts">All contacts</a></div>
    <div class="card op-contacts-card" data-order-contacts><div><div class="muted small">Lender</div><div data-lender>${lenderLine}</div></div>
      <div><div class="muted small">HOA</div><div>${by('HOA') ? html`<b>${by('HOA').contact.firstName} ${by('HOA').contact.lastName}</b>` : html`<b>&mdash;</b>`}</div></div>
      <div><div class="muted small">Closing location</div><div><b>${sc && sc.location ? sc.location : 'CLA Title office (to be confirmed)'}</b></div></div></div>`}`;
  return { title: d.fileNumber, crumbs: [...crumbs, ['Order Details']], head, body, mount(root) {
    $$('.step', root).forEach((b) => b.addEventListener('click', guard(async () => { await api.setStage(d.id, b.dataset.stage); toast('Stage updated'); refresh(); })));
    const ss = $('#statussel', root); if (ss) ss.addEventListener('change', guard(async () => { await api.setDealStatus(d.id, ss.value); toast('Status updated'); refresh(); }));
    const eb = $('#editdeal', root); if (eb) eb.addEventListener('click', guard(() => editModal(api, d, refresh, user.id)));
    const as = $('#addsales', root); if (as) as.addEventListener('change', guard(async () => { if (!as.value) return; await api.addDealSalesPerson(d.id, as.value); toast('Salesperson added'); refresh(); }));
    $$('[data-rm-sales]', root).forEach((b) => b.addEventListener('click', guard(async () => { await api.removeDealSalesPerson(d.id, b.dataset.rmSales); toast('Salesperson removed'); refresh(); })));
    const ab = $('[data-email-sellers-agents]', root); if (ab) ab.addEventListener('click', guard(() => automationModal(api, d, user)));
    const wb = $('#wirebtn', root); if (wb) wb.addEventListener('click', guard(() => wireModal(api, d)));
    $$('[data-add-party]', root).forEach((b) => b.addEventListener('click', guard(() => addPartyModal(api, d, b.dataset.addParty, refresh, b.dataset.replaceParty || ''))));
    const en = $('[data-edit-notes]', root); if (en) en.addEventListener('click', guard(() => editModal(api, d, refresh, user.id)));
    const ef = $('[data-edit-file-number]', root); if (ef) ef.addEventListener('click', guard(() => editFileNumberModal(api, d, refresh)));
    mountParties(root, { api, d, refresh, canEdit: edit && staffView, meId: user.id });
    mountSettlement(root, { api, deal: d, refresh, user, demoLocked, contacts: (settlement && settlement.contactChoices) || [], closerStaff: (settlement && settlement.closerStaff) || [] });
  } };
}

// WIRE INSTRUCTIONS (Matt, Oct 31): buyer only. FAKE sample + the fraud warning first.
async function wireModal(api, d) {
  const w = await api.getWireInstructions(d.id);
  modal('Wire instructions', html`<div class="notice warn" data-wire-warning><strong>STOP - wire fraud warning.</strong> ${w.warning}</div>
    ${w.sample ? html`<p class="pill warn" data-wire-sample>TEST &middot; SAMPLE ONLY - FAKE INSTRUCTIONS FOR THIS DEMO. DO NOT SEND MONEY.</p>` : ''}
    <table class="tbl" id="wire-table"><tbody><tr><th>Bank</th><td>${w.bankName}<br><span class="muted small">${w.bankAddress}</span></td></tr><tr><th>Routing number</th><td>${w.routing}</td></tr>
      <tr><th>Account number</th><td>${w.account}</td></tr><tr><th>Account name</th><td>${w.accountName}</td></tr><tr><th>Reference</th><td>${w.reference}</td></tr></tbody></table>
    <p class="muted small">${w.amountNote}</p><p><strong>Questions? Call CLA Title at ${w.claPhone}</strong> (use the number you already have, not one from an email).</p>
    <div><button type="button" class="ghost" data-close>Close</button></div>`, { wide: true });
}

async function editModal(api, d, refresh, meId) {
  const v = (k) => d[k] == null ? '' : d[k]; const refi = isRefi(d); const ev = earnestView(d);
  // Matt, Nov 3 (b): source of business (CRM Settings Lead Source list; a retired / renamed value already on the order stays selectable) + money with commas
  // Tab speed (Dec 3 2026): the four staff lists are read together (they were read one after another). A failed preprocessor or
  // processor list still stops the form, as before; a failed closer or coordinator list still leaves that list empty.
  const [preprocs, procs, closerStaff, tcs] = await Promise.all([
    api.listPreprocessors(),
    api.listProcessors ? api.listProcessors() : [],
    Promise.resolve().then(() => (api.listActiveStaff ? api.listActiveStaff() : [])).catch(() => []),
    // John, Nov 9: the file's Transaction Coordinator (informational; every TC sees every file). A TC no longer on the list stays selectable.
    Promise.resolve().then(() => (api.listCoordinators ? api.listCoordinators() : [])).catch(() => []),
  ]);
  const preproc = preprocessorChoices(preprocs, d.preprocessorUserId || '', d.preprocessorName || '');
  const closers = closerChoices(closerStaff || []);
  const tcOpts = (tcs || []).map((t) => ({ id: t.profileId || t.id, name: `${t.firstName || ''} ${t.lastName || ''}`.trim() || t.email || 'Transaction Coordinator' }));
  if (d.tcUserId && !tcOpts.some((t) => t.id === d.tcUserId)) tcOpts.push({ id: d.tcUserId, name: d.tcName || 'Current Transaction Coordinator' });
  const srcOpts = sourceChoices(d.sourceOfBusiness, d.sourceOfBusinessLabel, refi, referralContacts(d.participants));
  const m = modal('Edit order details', html`<form id="edf" class="form-grid">
    <label class="span2">Street<input name="street" required value="${v('street')}"></label><label>City<input name="city" required value="${v('city')}"></label>
    <label>State<select name="state" required><option value="">Select state</option>${US_STATE_NAMES.map(([c, n]) => html`<option value="${c}" ${c === d.state ? raw('selected') : ''}>${n} (${c})</option>`)}${d.state && !US_STATES.includes(d.state) ? html`<option value="${d.state}" selected>${d.state}</option>` : ''}</select></label><label>ZIP<input name="zip" value="${v('zip')}"></label>${countyFieldHtml(d.state, d.county, '(pick from the list)')}
    <label>Open date<input type="date" name="openDate" required value="${v('openDate')}" max="${officeDate()}"></label>    <label>Closing date<input type="date" name="closingDate" value="${v('closingDate')}"></label><label>Disbursement date<input type="date" name="disbursementDate" value="${v('disbursementDate')}" data-disbursement-input><span class="field-hint">Leave blank for the automatic date (${disbursementFor({ ...d, disbursementDate: '' }).note}).${isRefi(d) ? '' : ' Changing the closing date resets this to the closing date.'}</span></label>
    ${refi ? html`<p class="span2 muted small" data-refi-edit>Refinance: no purchase price or EMD.${d.purchasePrice != null || d.emdAmount != null || d.emdDueDate ? ' This older order still has one; saving clears it.' : ''}</p><label>Loan amount<input name="loanAmount" inputmode="decimal" data-money autocomplete="off" value="${moneyShow(d.loanAmount)}"></label>`
      : html`<label>Purchase price<input name="purchasePrice" inputmode="decimal" data-money autocomplete="off" value="${moneyShow(d.purchasePrice)}"></label><label>Loan amount<input name="loanAmount" inputmode="decimal" data-money autocomplete="off" value="${moneyShow(d.loanAmount)}"></label>
    <label>Initial Deposit<input name="emdAmount" inputmode="decimal" data-money autocomplete="off" value="${moneyShow(d.emdAmount)}"></label><label>Additional Deposit<input name="emdAdditionalAmount" inputmode="decimal" data-money autocomplete="off" value="${moneyShow(d.emdAdditionalAmount)}"></label><label>EMD due date<input type="date" name="emdDueDate" value="${v('emdDueDate')}"></label>`}
    ${refi ? '' : html`<div class="span2" data-md-occ ${d.state === 'MD' ? '' : raw('hidden')}>${occSelects(d)}</div>`}
    ${claRepresentationWritesEnabled(api) ? html`<h4 class="span2">Who CLA represents</h4><label class="span2">CLA's side of this file<select name="claRepresentation" aria-label="Who CLA represents"><option value="" ${d.claRepresentation ? '' : raw('selected')}>Not recorded</option>${CLA_REPRESENTATION.map((row) => html`<option value="${row.code}" ${row.code === d.claRepresentation ? raw('selected') : ''}>${row.label}</option>`)}</select><span class="field-hint">Not a portal role, not the buyer or listing agent, not the source of business, and not who can see the file. Not recorded stays blank until you choose.</span></label>` : ''}
    <h4 class="span2">CLA Title team</h4><label class="span2">Processor <button type="button" class="ghost" data-refresh-processors>Refresh list</button><select name="processorId" data-processor-select></select><span class="field-hint">Unassigned is allowed. Refreshing the list does not change the address or the other fields.</span></label>
    <label class="span2">Transaction Coordinator<select name="tcUserId" data-tc-select><option value="">(none)</option>${options(tcOpts, d.tcUserId || '', (t) => t.name, (t) => t.id)}</select><span class="field-hint">Filled in automatically from the agent's team when blank. Change or clear it any time.</span></label>
    <label class="span2">Preprocessor <button type="button" class="ghost" data-refresh-preprocessors>Refresh list</button><select name="preprocessorUserId" data-preprocessor-select>${options(preproc.options, preproc.value, (o) => o.label, (o) => o.value)}</select><span class="field-hint" data-no-preproc ${preproc.empty ? '' : raw('hidden')}>No preprocessor is available for this login. ${NO_PREPROCESSOR_HOWTO}</span></label>
    <label class="span2">Closer<input name="closerName" list="closer-staff" maxlength="120" autocomplete="off" value="${closerInputValue(d, closers)}" aria-label="Closer" data-closer-input><datalist id="closer-staff">${closers.map((c) => html`<option value="${c.label}"></option>`)}</datalist><span class="field-hint">Pick an active CLA staff member, or type a name.</span></label>
    <h4 class="span2">Lender</h4><label>Company<input name="lenderName" value="${v('lenderName')}"></label><label>Contact<input name="lenderContact" value="${v('lenderContact')}"></label>
    <label>Email<input name="lenderEmail" value="${v('lenderEmail')}"></label><label>Phone<input name="lenderPhone" type="tel" inputmode="tel" placeholder="xxx-xxx-xxxx" data-phone value="${v('lenderPhone')}"></label>
    <label class="span2">Source of business<select name="sourceOfBusiness" aria-label="Source of business"><option value="">(not set)</option>${options(srcOpts, d.sourceOfBusiness || '', (o) => o.label, (o) => o.value)}</select></label>
    ${parcelFieldsHtml(d)}
    ${refi ? '' : html`<h4 class="span2">Earnest money <span class="muted small">(optional)</span></h4>${emdHolderSelect(html, raw, ev.held, { name: 'emdHeldBy', label: 'EMD held by', aria: 'EMD held by' })}${agentFeesPointer('modal')}`}
    <label class="span2">Notes<textarea name="notes" rows="3">${v('notes')}</textarea></label>
    <div class="span2"><button class="m-btn" type="submit">Save</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`, { wide: true });
  const paintProcessors = (list, keep) => { const sel = $('[name=processorId]', m); const next = processorChoices(list, keep == null ? (sel.value || d.processorId || '') : keep, meId || '');
    sel.replaceChildren(); for (const o of next.options) { const opt = document.createElement('option'); opt.value = o.value; opt.textContent = o.label; sel.appendChild(opt); }
    if (keep == null && d.processorId && ![...sel.options].some((o) => o.value === d.processorId)) { const cur = document.createElement('option'); cur.value = d.processorId; cur.textContent = d.processorName || 'Current Processor'; sel.appendChild(cur); }
    sel.value = [...sel.options].some((o) => o.value === (keep == null ? (d.processorId || '') : next.value)) ? (keep == null ? (d.processorId || '') : next.value) : ''; };
  paintProcessors(procs, null);
  mountParcelFields(m);
  mountCountySelect($('#edf', m));
  bindAddressFill($('#edf', m));
  $('[data-refresh-processors]', m).addEventListener('click', guard(async () => { const street = $('[name=street]', m).value; const keep = $('[name=processorId]', m).value; paintProcessors(await api.listProcessors(), keep);
    if ($('[name=street]', m).value !== street) throw new Error('Refreshing the Processor list must not clear the form.'); toast('Processor list updated. The other fields were kept.'); }));
  $('[data-refresh-preprocessors]', m).addEventListener('click', guard(async () => { const street = $('[name=street]', m).value; const sel = $('[name=preprocessorUserId]', m);
    const painted = paintPreprocessorSelect(sel, preprocessorChoices(await api.listPreprocessors(), sel.value, d.preprocessorName || ''), $('[data-no-preproc]', m));
    if ($('[name=street]', m).value !== street) throw new Error('Refreshing the Preprocessor list must not clear the form.');
    toast(painted.dropped ? 'Preprocessor list updated. That person is no longer an active Preprocessor, so this is set to (none). The other fields were kept.' : 'Preprocessor list updated. The other fields were kept.'); }));
  wireEmdHolderFields($('#edf', m));
    $('#edf', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = formData(e.target); ['purchasePrice', 'loanAmount', 'emdAmount', 'emdAdditionalAmount'].forEach((k) => { if (f[k] !== undefined) f[k] = moneyAmount(f[k]); });
    const closer = resolveCloser(f.closerName, closers, { closerName: d.closerName || '', closerProfileId: d.closerProfileId || null }); f.closerName = closer.closerName; f.closerProfileId = closer.closerProfileId;
    if (refi) { f.purchasePrice = ''; f.emdAmount = ''; f.emdAdditionalAmount = ''; f.emdDueDate = ''; f.emdHeldBy = ''; }   // a refinance saves no purchase price / EMD (clears what an older order had)
    else applyNoEmdToForm(f);
    if (refi || String(f.state || '').toUpperCase() !== 'MD') { f.primaryResidence = ''; f.firstTimeBuyer = ''; }
    const parcels = parcelsFromForm(e.target); f.parcelId = parcels.parcelId; f.parcelIds = parcels.parcelIds;
    if ((f.preprocessorUserId || '') === (d.preprocessorUserId || '')) delete f.preprocessorUserId;   // MF-065: unchanged = not re-sent, so a person who is no longer a Preprocessor is not rejected or cleared
    await api.updateDeal(d.id, f); closeModal(); toast('Order saved'); refresh(); }));
}

// FF-049 / MF-046: type a buyer, seller, agent or lender onto this file. Picking an existing contact is optional.
// A typed person is saved as a contact with no portal login. Invite stays on Contacts.
const PARTY_LABEL = { 'Client-Buyer': 'buyer', 'Client-Seller': 'seller', 'Buyer Agent': "buyer's agent", 'Listing Agent': 'listing agent', Lender: 'lender', [AGENT_TC_PICK]: 'transaction coordinator', [BUYER_AGENT_TC]: 'transaction coordinator', [LISTING_AGENT_TC]: 'transaction coordinator' };
function directoryOptionsHtml(model) {
  const group = (label, options) => (options.length ? html`<optgroup label="${label}">${options.map((o) => html`<option value="${o.value}">${o.label}</option>`)}</optgroup>` : '');
  return html`<option value="">Not listed — type them below</option>${directoryGroups(model).map(([label, options]) => group(label, options))}`;
}
async function addPartyModal(api, d, role, refresh, replaceId = '') {
  const agentTc = isAgentTcPick(role) || isAgentTcRole(role);
  const label = role === 'Client-Buyer' && isRefi(d) ? 'borrower' : (PARTY_LABEL[role] || 'person');
  const directory = role === 'Buyer Agent' || role === 'Listing Agent' || role === 'Lender' || agentTc;
  const all = await api.listContacts();
  const on = new Set(d.participants.filter((p) => p.role === role && !p.removed && !agentTc).map((p) => p.contactId));
  const choices = all.filter((c) => !on.has(c.id));
  const model = directory ? directoryModel(choices, role === 'Lender' ? 'lender' : agentTc ? 'tc' : 'agent') : null;
  const m = modal(`${replaceId ? 'Change the' : 'Add a'} ${label}`, html`<form id="apty" class="form-grid">
    <p class="span2 muted small">Type the name, email and phone onto this file. You do not have to pick an existing contact, and no portal login is created. If that email is already on a contact, that person is added to this file and a second record is not created. Invite them later from Contacts.</p>
    ${directory ? html`<label class="span2">Existing company or ${role === 'Lender' ? 'loan officer' : agentTc ? 'transaction coordinator' : 'agent'}<select data-dir-select aria-label="Existing company or person">${directoryOptionsHtml(model)}</select></label>` : html`<div class="span2">${pickerHtml('contactId', 'Existing contact (optional)')}</div>`}
    <label>First name<input name="firstName" maxlength="80" autocomplete="off" aria-label="First name"></label>
    <label>Last name<input name="lastName" maxlength="80" autocomplete="off" aria-label="Last name"></label>
    <label>Email<input name="email" type="email" maxlength="200" autocomplete="off" aria-label="Email"></label>
    <label>Phone<input name="phone" type="tel" inputmode="tel" maxlength="40" placeholder="xxx-xxx-xxxx" data-phone autocomplete="off" aria-label="Phone"></label>
    <label class="span2">${role === 'Lender' ? 'Lender company' : directory ? 'Company / brokerage' : 'Company or entity name'}<input name="company" maxlength="120" autocomplete="off" aria-label="Company"></label>
    ${role === 'Lender' ? html`<label class="span2">This person is<select name="lenderRole" aria-label="Lender contact type"><option value="">Company only</option><option value="loan_officer">Loan Officer</option><option value="lender_tc">Lender TC</option></select></label>` : ''}
    ${agentTc ? html`<label class="span2" data-tc-which hidden>Which agent are they linked to?<select data-tc-agent aria-label="Which agent are they linked to?"><option value="">Choose…</option></select></label>` : ''}
    <div class="span2"><button class="m-btn" type="submit">Add ${label}</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`, { wide: true });
  const pk = directory ? null : mountPicker($('[data-picker=contactId]', m), () => choices);
  const dir = $('[data-dir-select]', m);
  let tcGen = 0;
  const pickedId = () => (pk && pk.value) || (dir && directoryChoice(dir.value).kind === 'person' ? directoryChoice(dir.value).contactId : '');
  const resolveTc = async (contactId) => {
    const agents = fileAgents(d.participants);
    const options = tcAgentChoices(agents);
    let linkedRoles = [];
    if (contactId) linkedRoles = tcRolesFromLinks(agents, await linkedAgentIdsFor(api, contactId, agents));
    return { options, linkedRoles };
  };
  const paintTc = async () => {
    if (!agentTc) return;
    const gen = ++tcGen;
    const wrap = $('[data-tc-which]', m);
    const sel = $('[data-tc-agent]', m);
    if (!wrap || !sel) return;
    const { options, linkedRoles } = await resolveTc(pickedId());
    if (gen !== tcGen) return;
    if (linkedRoles.length || !options.length) { wrap.hidden = true; return; }
    const keep = sel.value;
    sel.replaceChildren();
    const blank = document.createElement('option'); blank.value = ''; blank.textContent = 'Choose…'; sel.appendChild(blank);
    for (const c of options) { const opt = document.createElement('option'); opt.value = c.value; opt.textContent = c.label; sel.appendChild(opt); }
    if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
    wrap.hidden = false;
  };
  if (dir) dir.addEventListener('change', () => {
    const choice = directoryChoice(dir.value);
    if (choice.kind === 'company') { const co = $('[name=company]', m); if (co && !co.value.trim()) co.value = choice.company; }
    paintTc();
  });
  paintTc();
  $('#apty', m).addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const picked = pickedId();
    const typedName = pk && !picked ? pk.typed : '';
    const entry = directory
      ? manualPartyEntry({ label, contactId: picked, person: `${f.firstName || ''} ${f.lastName || ''}`.trim(), company: f.company, email: f.email, phone: f.phone, contactType: contactTypeForRole(role) || coordinatorContactType(role) || 'realtor', lenderRole: f.lenderRole })
      : buyerSellerEntry({ label, contactId: picked, typedName, firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone, company: f.company });
    if (!entry.ok) throw new Error(entry.error);
    if (entry.action === 'skip') throw new Error(`Enter a name for this ${label}, or pick an existing contact.`);
    let id = entry.action === 'existing' ? entry.contactId : '';
    let reused = id ? null : existingContactByEmail(all, f.email || (entry.contact && entry.contact.email) || '');
    if (!id && reused) id = reused.id;
    if (agentTc) {
      const known = id ? all.find((c) => c.id === id) : null;
      const person = { contactId: id || '', email: (known && known.email) || f.email || (entry.contact && entry.contact.email) || '' };
      const { options, linkedRoles } = await resolveTc(id);
      const which = ($('[data-tc-agent]', m) || {}).value || '';
      const problem = tcSideProblem({ hasPerson: true, linkedRoles, choice: which, choices: options });
      if (problem) throw new Error(problem);
      const self = selfTcOnOrderProblem(person, fileAgents(d.participants), tcRolesToSave({ linkedRoles, choice: which, choices: options }));
      if (self) throw new Error(self);
    }
    if (!id) {
      const created = await api.createContact(entry.contact);
      id = created.id;
      reused = all.find((c) => c.id === created.id) || null;
    }
    if (agentTc) {
      const { options, linkedRoles } = await resolveTc(id);
      const choice = ($('[data-tc-agent]', m) || {}).value || '';
      const problem = tcSideProblem({ hasPerson: true, linkedRoles, choice, choices: options });
      if (problem) throw new Error(problem);
      for (const stored of tcRolesToSave({ linkedRoles, choice, choices: options })) {
        try { await api.addParticipant(d.id, id, stored); }
        catch (err) { if (!isAlreadyTcMessage(err && err.message)) throw err; }
      }
      if (replaceId) {
        const row = d.participants.find((p) => p.id === replaceId);
        if (row && row.contactId !== id) await api.removeParticipant(d.id, replaceId);
      }
    } else await api.addParticipant(d.id, id, role);
    closeModal();
    toast(reused ? reuseContactMessage(reused) : `${label[0].toUpperCase() + label.slice(1)} ${replaceId ? 'saved' : 'added'}. No portal invite was sent.`);
    refresh();
  }));
}

// ---------------- ORDER PAGE REDESIGN (John, Nov 4): a SMALL EMD box + the Wire instructions box ----------------
// EMD: one compact box (amount, due date, received or not; received = past the EMD Receipt step). Wire instructions: ONLY where the existing wire
// rule allows it (canWire = CLA staff + the buyer, never an agent); it holds the button and the sample Cash to Close / wire status (payoffs: staff only).
function moneyRow(d, { canWire, staffView, showEmd }) {
  const emdIn = Number(d.stage) >= 2 || d.status === 'Closed'; const s = canWire ? sampleFacts(d) : null;
  const emd = showEmd ? html`<section class="op-emd" data-emd-box aria-label="Earnest money deposit"><span class="op-box-label">EMD</span>
      <b data-emd-box-amount>${emdTotal(d) == null ? '\u2014' : fmtMoney(emdTotal(d))}</b>${emdAdditional(d) ? html`<span class="muted small" data-emd-box-split>Initial Deposit ${fmtMoney(emdInitial(d) || 0)} + Additional Deposit ${fmtMoney(emdAdditional(d))}</span>` : ''}
      <span class="muted small" data-emd-box-due>due ${emdDueDisplay(d.emdDueDate, d.emdHolder, fmtDate) || '\u2014'}</span>${pill(emdIn ? 'received' : 'not received yet', emdIn ? 'ok' : 'warn')}</section>` : '';
  const wire = canWire ? html`<section class="op-wire" data-wire-box aria-label="Wire instructions"><div class="op-wire-head"><span class="op-box-label">Wire instructions</span><button class="m-btn" id="wirebtn">Wire instructions</button></div>
      <div class="op-wire-facts"><span data-wire-cash>Cash to Close <b>${fmtMoney(s.cash)}</b> ${SAMPLE}</span><span data-wire-status>Wire status <b>${s.wire}</b> ${SAMPLE}</span>${staffView ? html`<span data-wire-payoffs>Payoffs <b>${s.payoffs}</b> ${SAMPLE}</span>` : ''}</div>
      <p class="muted small">Buyer funds only. Agents never see this box. Call CLA Title to confirm any wire (use a number you already have).</p></section>` : '';
  return emd || wire ? html`<div class="op-money" data-money-row>${emd}${wire}</div>` : '';
}
// EMD held by. Commissions are no longer on the order (one place, Nov 13): they are in the Agent fees box, which buyers and sellers never get.
function earnestBlock(d, showEmd) {
  const ev = earnestView(d);
  if (!showEmd || !ev.any) return '';
  return html`<section class="op-emd" data-earnest-commission aria-label="Earnest money"><span class="op-box-label">Earnest money</span>
    <span data-emd-held-by>EMD held by <b>${emdHolderDisplay(ev.held)}</b></span></section>`;
}

// ---------------- ORDER PAGE REDESIGN (John, Nov 4): ONE Parties list ----------------
// Rows come from getOrderOverview().parties: the adapter already applies every role rule (opposing side's contact hidden for outside users,
// the CLA Title sales rep only on agent Parties, no wire / cash-to-close / payoff data at all). CLA staff also see the other people on the file
// (lender, TC, sales team, HOA, ...). Per person: Call (tel:), Email (mailto: opens the viewer's own mail app; the portal sends nothing),
// and a small copy icon beside the phone and beside the email. There is no second Copy button for the whole row.
const telOf = (ph) => String(ph || '').replace(/[^0-9+]/g, '');
const COPY_ICON = html`<svg class="op-copy-ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"></rect><path d="M5 15V5h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg>`;
const copyLabel = (kind) => (kind === 'email' ? 'Copy email address' : 'Copy phone number');
export function partyCopyButton(kind, value) {
  const label = copyLabel(kind);
  return html`<button type="button" class="op-copy" data-copy-field="${value}" data-copy-kind="${kind}" aria-label="${label}" title="${label}">${COPY_ICON}</button><span class="copy-confirm" data-copy-confirm hidden>Copied</span>`;
}
/* True only when the text actually landed on the clipboard. A denied or missing clipboard is a failure. */
export async function copyPlainText(text, deps = {}) {
  const value = String(text == null ? '' : text);
  const nav = deps.navigator || (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = deps.document || (typeof document !== 'undefined' ? document : undefined);
  const write = nav && nav.clipboard && nav.clipboard.writeText;
  if (write) { try { await nav.clipboard.writeText(value); return true; } catch (e) { /* older browsers fall through */ } }
  try {
    if (!doc || !doc.execCommand || !doc.createElement) return false;
    const ta = doc.createElement('textarea');
    ta.value = value; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
    doc.body.appendChild(ta); ta.select();
    const ok = doc.execCommand('copy') === true;
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
// FF-105 (Francis, Nov 19 2026): staff File Overview layout only. Labels and order. The stored role stays Buyer Agent.
const teamName = (v) => String(v || '').trim();
export function staffFileFacts(d) {
  const price = d.purchasePrice == null || d.purchasePrice === '' ? '' : (fmtMoney(d.purchasePrice) || '');
  return [
    { key: 'transaction-type', label: 'Transaction Type', value: teamName(d.transactionType) },
    { key: 'open-date', label: 'Open Date', value: fmtDate(d.openDate) || '' },
    { key: 'close-date', label: 'Close Date', value: fmtDate(d.closingDate) || '' },
    { key: 'purchase-price', label: 'Purchase Price', value: price },
  ];
}
export function staffSummaryHtml(d) {
  return html`<div class="op-summary" data-file-summary>${staffFileFacts(d).map((f) => html`<div class="op-sum-box" data-summary="${f.key}"><strong>${f.value}</strong><span class="op-box-label">${f.label}</span></div>`)}</div>`;
}
export function nameInitials(name) {
  const bits = teamName(name).split(/\s+/).filter(Boolean);
  if (!bits.length) return '';
  return `${bits[0][0] || ''}${bits.length > 1 ? bits[bits.length - 1][0] : ''}`.toUpperCase();
}
/* FF-106c: show the CLA Preprocessor from Edit order details (preprocessorUserId) or, if
 * that field is empty, from an Order Contacts participant with role Preprocessor. Do not use
 * an agent's Buyer Agent TC, Listing Agent TC, or a Transaction Coordinator participant. */
export function assignedPreprocessor(d) {
  const fromDeal = { id: (d && d.preprocessorUserId) || '', name: teamName(d && d.preprocessorName) };
  if (fromDeal.id || fromDeal.name) return fromDeal;
  const parts = (d && Array.isArray(d.participants)) ? d.participants : [];
  const row = parts.find((p) => p && p.role === 'Preprocessor');
  if (!row) return { id: '', name: '' };
  const c = row.contact || {};
  const name = teamName(c.name || `${c.firstName || ''} ${c.lastName || ''}`);
  const id = c.profileId || row.profileId || '';
  return { id, name };
}
/* FF-109: show the Licensed Settlement Agent assigned in Order Contacts > CLA Team.
 * There is no deals.*_user_id field for this role (unlike Processor / Preprocessor), so the
 * existing Closing Team slot is filled from a participant with that role. Do not use the
 * scheduling settlement agent/notary, the Closer, or an agent's TC. */
export function assignedLicensedSettlementAgent(d) {
  const parts = (d && Array.isArray(d.participants)) ? d.participants : [];
  const row = parts.find((p) => p && !p.removed && p.role === 'Licensed Settlement Agent');
  if (!row) return { id: '', name: '' };
  const c = row.contact || {};
  const name = teamName(c.name || `${c.firstName || ''} ${c.lastName || ''}`);
  const id = c.profileId || row.profileId || '';
  return { id, name };
}
export function closingTeamCards(d) {
  const sales = (d.salesPeople || []).map((s) => ({ id: (s && s.id) || '', name: teamName(s && (s.name || `${s.firstName || ''} ${s.lastName || ''}`)) })).filter((s) => s.id || s.name);
  const salesCards = (sales.length ? sales : [{ id: '', name: '' }]).map((s) => ({ role: 'Sales Person', name: s.name, id: s.id }));
  const pre = assignedPreprocessor(d);
  const lsa = assignedLicensedSettlementAgent(d);
  return [
    { role: 'Processor', name: teamName(d.processorName), id: d.processorId || '' },
    { role: 'Preprocessor', name: pre.name, id: pre.id },
    { role: 'Licensed Settlement Agent', name: lsa.name, id: lsa.id },
    ...salesCards,
  ];
}
/* MF-160 (Matt, Dec 14 2026; confirmed "buyer/seller/agent. They need to know how to contact their CLA contact."): an agent's Overview lists
 * the file's CLA contacts (processor and pre-processor first) with work email and phone, from file_cla_team. Nothing shows when the read is empty. */
export function agentClaTeamHtml(rows) {
  const team = claTeamMembers(rows);
  if (!team.length) return '';
  return html`<div class="box-title"><h2><span class="h-ico"></span>Your closing team at CLA</h2></div>
    <div class="op-team" data-agent-cla-team>${team.map((m) => html`<div class="op-team-card" data-cla-team-card="${m.teamRole}" data-team-id="${m.profileId}"><span class="op-team-av" aria-hidden="true">${nameInitials(m.name)}</span><strong data-team-name>${m.name}</strong><span class="op-box-label">${m.chip}</span>${m.email ? html`<a class="small" href="mailto:${m.email}" data-team-email>${m.email}</a>` : ''}${m.phone ? html`<a class="small" href="tel:${m.phone.replace(/[^0-9+]/g, '')}" data-team-phone>${fmtPhone(m.phone)}</a>` : ''}</div>`)}</div>`;
}
export function closingTeamHtml(d) {
  return html`<div class="box-title"><h2><span class="h-ico"></span>Closing Team</h2></div>
    <div class="op-team" data-closing-team>${closingTeamCards(d).map((c) => html`<div class="op-team-card" data-team-card="${c.role}"${c.id ? html` data-team-id="${c.id}"` : ''}${c.blankBecause ? html` data-team-blank="${c.blankBecause}"` : ''}><span class="op-team-av" aria-hidden="true">${nameInitials(c.name)}</span><strong data-team-name>${c.name}</strong><span class="op-box-label">${c.role}</span></div>`)}</div>`;
}
/* Picture words on the staff tracker only. STAGES itself stays the stored stage name. */
const TRACKER_DISPLAY = { 5: 'Wire/Cash to Close Acknowledge', 9: 'Funding Auth' };
export function staffTrackerLabel(i) {
  return TRACKER_DISPLAY[i] || STAGES[i] || '';
}
const isLoanOfficerRow = (p) => !!(p && (p.lenderRole === 'loan_officer' || (!p.lenderRole && /(?:^|· |\| )Loan Officer$/.test(String(p.company || '')))));
export function staffRoleTitle(p) {
  if (!p) return '';
  const role = assignedPartyRole(p);
  const coordinator = staffCoordinatorTitle(role);
  if (coordinator) return coordinator;
  if (role === 'Buyer Agent' || p.label === 'Buyer Agent') return 'Selling Agent';
  if (p.label === 'Abstractor' || role === 'Abstractor') return 'Title Abstractor';
  if (isLoanOfficerRow(p)) return 'Loan Officer';
  return p.label || '';
}
export function agencyDisplayName(rows) {
  const names = [];
  for (const p of rows || []) {
    if (!p || p.placeholder) continue;
    const co = teamName(p.company);
    if (co && !names.includes(co)) names.push(co);
  }
  return names.join(', ');
}
/* Staff list order from Francis's picture. Does not drop a row. Stored labels stay Buyer Agent, Abstractor, and Lender. */
export function staffPartyPlan(rows) {
  const list = (rows || []).map((p, rowIndex) => ({ ...p, rowIndex }));
  const pull = (pred) => {
    const hit = [];
    for (let i = list.length - 1; i >= 0; i -= 1) if (pred(list[i])) hit.unshift(list.splice(i, 1)[0]);
    return hit;
  };
  const party = (p) => ({ kind: 'party', party: p });
  const buyers = pull((p) => p.label === 'Buyer' || p.label === 'Borrower');
  const sellers = pull((p) => p.label === 'Seller');
  const allLenders = pull((p) => p.label === 'Lender' || p.fileRole === 'Lender');
  const loanOfficers = allLenders.filter(isLoanOfficerRow);
  const lenders = allLenders.filter((p) => !isLoanOfficerRow(p));
  const sellingAgents = pull((p) => p.label === 'Buyer Agent');
  const listingAgents = pull((p) => p.label === 'Listing Agent');
  const sellingTcs = pull((p) => p.fileRole === BUYER_AGENT_TC);
  const listingTcs = pull((p) => p.fileRole === LISTING_AGENT_TC);
  const abstractors = pull((p) => p.label === 'Abstractor');
  const underwriters = pull((p) => p.label === 'Underwriter');
  const image = [...buyers.map(party), ...sellers.map(party), ...lenders.map(party), ...loanOfficers.map(party)];
  if (sellingAgents.length || listingAgents.length) {
    image.push({ kind: 'agency', title: 'Selling Agency', name: agencyDisplayName(sellingAgents) });
    sellingAgents.forEach((p) => image.push(party(p)));
    sellingTcs.forEach((p) => image.push(party(p)));
    image.push({ kind: 'agency', title: 'Listing Agency', name: agencyDisplayName(listingAgents) });
    listingAgents.forEach((p) => image.push(party(p)));
    listingTcs.forEach((p) => image.push(party(p)));
  }
  abstractors.forEach((p) => image.push(party(p)));
  underwriters.forEach((p) => image.push(party(p)));
  return { image, rest: list, loanOfficers };
}
const OVERVIEW_ROLES = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Processor', 'Preprocessor'];
// John, Nov 4 meeting: CLA staff also get the ABSTRACTOR and the UNDERWRITER in the same list. Someone added on Contacts with that role shows
// with their details; otherwise the row still shows (Underwriter = the state's underwriter from Underwriter Splits, Abstractor = not assigned yet).
export const STAFF_EXTRA_ROLES = ['Abstractor', 'Underwriter'];
export function partyRows(d, ov, staffView, splits = []) {
  const people = (d && d.participants) || [];
  const rows = ov ? ov.parties.map((p) => retargetOverviewParty({ ...p }, people)) : [];
  if (staffView) d.participants.filter((p) => !p.removed && p.contact && !OVERVIEW_ROLES.includes(p.role))
    .forEach((p) => { const roleBit = lenderRoleLabel(p.contact.lenderRole); const name = partyDisplayName(p); const company = [p.contact.company && p.contact.company !== name ? p.contact.company : '', roleBit].filter(Boolean).join(' · '); const agentTc = isAgentTcRole(p.role); const agentName = agentTc ? sideAgentName(d.participants, p.role) : ''; const contactId = p.contact.contactHidden ? '' : (p.contactId || ''); if (p.role === 'Lender' && rows.some((r) => r.label === 'Lender' && r.contactId && r.contactId === contactId)) return; rows.push({ label: agentTc ? agentTcLabel(p.role) : p.role, fileRole: p.role, lenderRole: p.contact.lenderRole || '', agentNote: agentName, addRole: agentTc ? AGENT_TC_PICK : p.role, replaceId: agentTc ? p.id : '', agentTc, name, company, email: p.contact.email || '', phone: p.contact.phone || '', contactId, contactHidden: !!p.contact.contactHidden, entity: p.entity || null, profileId: p.contact.profileId || null, canMessage: false }); });
  if (staffView && !isRefi(d) && !rows.some((r) => r.agentTc)) rows.push({ label: agentTcLabel(AGENT_TC_PICK), addRole: AGENT_TC_PICK, agentTc: true, name: 'Not specified', company: '', email: '', phone: '', placeholder: true });
  if (staffView) for (const role of STAFF_EXTRA_ROLES) if (!rows.some((r) => r.label === role)) {
    const sp = role === 'Underwriter' ? (splits || []).find((x) => x.state === String(d.state || '').toUpperCase() && x.underwriter) : null;
    rows.push(sp ? { label: role, name: sp.underwriter, company: `${sp.state} underwriter (Underwriter Splits)`, email: '', phone: '', placeholder: true, fromSplits: true }
      : { label: role, name: 'Not specified', company: role === 'Abstractor' ? 'No abstractor on this order yet' : 'No underwriter on this order yet', email: '', phone: '', placeholder: true }); }
  return rows;
}
// MF-159 (Matt, Dec 14 2026): Call, Email and Message line up in fixed columns on every row; an empty slot keeps the column when one does not apply
const SLOT = html`<span class="op-slot" aria-hidden="true"></span>`;
export function partiesList(d, ov, staffView, { splits = [], edit = false, source = '', sourceLabel = '', viewer = null } = {}) {
  const rows = partyRows(d, ov, staffView, splits);
  const clientHidden = (p) => clientInfoHidden(p, viewer, staffView);   // MF-141: agents do not see the buyer / seller phone and email
  const referral = staffView ? fileReferralState({ source, sourceLabel, rows, canEdit: edit }) : null;
  const plan = staffView ? staffPartyPlan(rows) : null;
  const avatar = (p) => (p.salesRep && p.profileId ? (p.photo ? html`<img class="party-avatar" src="${p.photo}" alt="" data-sales-photo>` : html`<span class="party-avatar" aria-hidden="true" data-sales-initials>${p.initials}</span>`) : '');
    const row = (p, i) => { const agentHid = clientHidden(p); const hid = p.contactHidden && !agentHid; const tel = hid || agentHid ? '' : telOf(p.phone); const em = hid || agentHid ? '' : p.email || '';
    const at = p.rowIndex != null ? p.rowIndex : i;
    const pickProcessor = p.label === 'Processor' && edit;
    const pickPreprocessor = p.label === 'Preprocessor' && edit;
    const title = staffView ? staffRoleTitle(p) : p.label;
    return html`<div class="op-prow${p.salesRep ? ' sales-rep-party' : ''}${p.placeholder ? ' is-placeholder' : ''}" data-party="${p.label}"${p.placeholder ? html` data-party-placeholder` : ''}${pickProcessor ? html` data-processor-editable` : ''}${pickPreprocessor ? html` data-preprocessor-editable` : ''}${p.salesRep ? html` data-sales-rep="${p.profileId || ''}"` : ''} data-party-row="${at}">
      <span class="op-role">${title}${p.agentNote ? html` · ${p.agentNote}` : ''}</span><span class="op-nm">${avatar(p)}${p.entity && p.name === p.entity.name ? '' : entityLine(p.entity)}<strong>${p.name}</strong>${p.entity && p.name === p.entity.name && (p.entity.repName || p.entity.type) ? html`<small data-entity-rep>${[p.entity.type, p.entity.repName].filter(Boolean).join(' · ')}</small>` : ''}${p.company ? html`<small>${p.company}</small>` : ''}</span>
      ${agentHid ? html`<span class="op-ph" data-client-info-hidden></span><span class="op-em"></span>` : hid ? html`<span class="op-ph op-hidden muted small contact-hidden" data-contact-hidden>${HIDDEN_CONTACT}</span><span class="op-em"></span>` : html`<span class="op-ph">${tel ? html`<span class="op-copy-val">${fmtPhone(p.phone)}</span>${partyCopyButton('phone', fmtPhone(p.phone))}` : html`<span class="muted">&mdash;</span>`}</span><span class="op-em">${em ? html`<span class="op-copy-val">${em}</span>${partyCopyButton('email', em)}` : html`<span class="muted">&mdash;</span>`}</span>`}
      <span class="op-acts" data-act-cols>${agentHid ? html`${SLOT}${SLOT}` : ''}${agentHid ? '' : tel ? html`<a class="op-act" href="tel:${tel}" data-call aria-label="Call ${p.name}">&#9742; Call</a>` : html`<span class="op-act is-off" aria-disabled="true">&#9742; Call</span>`}
        ${agentHid ? '' : em ? html`<a class="op-act" href="mailto:${em}" data-email aria-label="Email ${p.name} (opens your mail app)">&#9993; Email</a>` : html`<span class="op-act is-off" aria-disabled="true">&#9993; Email</span>`}
        ${p.canMessage ? html`<button type="button" class="op-act" data-message-to="${p.profileId}">Message</button>` : SLOT}
        ${pickProcessor ? html`<button type="button" class="op-act" data-pick-processor data-edit-person aria-label="${processorPickLabel(p.name)}" title="${processorPickLabel(p.name)}">Edit</button>` : ''}
        ${pickPreprocessor ? html`<button type="button" class="op-act" data-pick-preprocessor data-edit-person aria-label="${preprocessorPickLabel(p.name)}" title="${preprocessorPickLabel(p.name)}">Edit</button>` : ''}
        ${p.placeholder && edit && !p.agentTc ? html`<a class="op-act" href="#/deals/${d.id}/contacts" data-add-role="${p.label}" aria-label="Add ${p.label.toLowerCase()} on Contacts">+ Add</a>` : ''}
        ${p.agentTc && edit ? html`<button type="button" class="op-act" data-add-party="${p.addRole}"${p.placeholder ? '' : html` data-edit-person aria-label="Change ${p.label}" title="Change ${p.label}"`}${p.replaceId ? html` data-replace-party="${p.replaceId}"` : ''}>${p.placeholder ? '+ Add' : 'Edit'}</button>` : ''}</span></div>`; };
  const one = (p) => row(p, p.rowIndex);
  const agencyRow = (title, name) => html`<div class="op-prow" data-party-display="${title}"><span class="op-role">${title}</span><span class="op-nm"><strong>${name}</strong></span><span class="op-ph"><span class="muted">&mdash;</span></span><span class="op-em"><span class="muted">&mdash;</span></span><span class="op-acts" data-act-cols><span class="op-act is-off" aria-disabled="true">&#9742; Call</span><span class="op-act is-off" aria-disabled="true">&#9993; Email</span>${SLOT}</span></div>`;
  const staffRows = plan ? html`${plan.image.map((item) => item.kind === 'agency' ? agencyRow(item.title, item.name) : one(item.party))}${plan.rest.map(one)}` : '';
  const legacy = referral && referral.legacy ? html`<p class="op-ref-legacy" data-referral-unmatched>Source of business: ${referral.unmatched}. This value is not tied to one person on the file.</p>` : '';
  const hint = referral ? html`<p class="muted small" data-referral-hint>Source of business is an identifying field only. It shows which buyer, seller, or agent referred the business to CLA, and does not add a role in the transaction. It is not the CLA salesperson and it does not change a contact's Lead Source.</p>` : '';
  const picks = staffView ? referralContacts(d.participants) : [];
  const currentInList = picks.some((c) => encodeReferral(c.code, c.contactId) === source);
  const sourceSelect = edit ? html`<select name="fileReferral" data-referral-source-select aria-label="Source of business">
      <option value="" ${!source ? raw('selected') : ''}>Not set</option>
      ${!source || currentInList ? '' : html`<option value="${source}" selected>${sourceLabel || source}</option>`}
      ${picks.map((c) => { const value = encodeReferral(c.code, c.contactId); const meta = referralPartyByCode(c.code); return html`<option value="${value}" ${source === value ? raw('selected') : ''}>${c.name} (${(meta && meta.label) || c.role})</option>`; })}
    </select>` : '';
  const sourceRow = staffView ? html`<div class="op-prow" data-party="Source of business" data-source-party>
      <span class="op-role">Source of business</span>
      <span class="op-nm"><strong data-source-of-business>${sourceLabel || 'Not set'}</strong><small>Identifying only. This person referred the business to CLA and has no extra role in the transaction.</small></span>
      <span class="op-ph"><span class="muted">&mdash;</span></span>
      <span class="op-em"><span class="muted">&mdash;</span></span>
      <span class="op-acts op-acts-wide">${sourceSelect}</span></div>` : '';
  return html`<div class="op-plist" data-parties data-party-list-all>${plan ? staffRows : rows.length ? rows.map(row) : html`<p class="muted">Nobody on this order yet.</p>`}${sourceRow}</div>
    ${legacy}${hint}
    <p class="muted small op-pnote">Call and Email open your phone or mail app. The portal does not send anything.</p>`;
}
function mountParties(root, { api, d, refresh, canEdit, meId } = {}) {
  $$('[data-copy-field]', root).forEach((b) => b.addEventListener('click', async () => {
    const kind = b.dataset.copyKind === 'email' ? 'email address' : 'phone number';
    const label = copyLabel(b.dataset.copyKind === 'email' ? 'email' : 'phone');
    let ok = false;
    try { ok = await copyPlainText(b.dataset.copyField); } catch (e) { ok = false; }
    b.classList.remove('is-copied', 'is-failed');
    if (!ok) { b.classList.add('is-failed'); b.setAttribute('aria-label', `Could not copy the ${kind}`); toast(`Could not copy the ${kind}.`, 'err'); return; }
    b.classList.add('is-copied'); b.setAttribute('aria-label', `${kind[0].toUpperCase()}${kind.slice(1)} copied`);
    const note = b.nextElementSibling; if (note && note.hasAttribute('data-copy-confirm')) note.hidden = false;
    toast('Copied');
    setTimeout(() => { if (!b.isConnected) return; b.classList.remove('is-copied'); b.setAttribute('aria-label', label); if (note && note.isConnected) note.hidden = true; }, 2000);
  }));
  if (!canEdit || !api || !d) return;
  const openProcessorPicker = guard(async () => {
    let procs = [];
    try { procs = api.listProcessors ? await api.listProcessors() : []; }
    catch (e) { throw new Error('The staff list could not be loaded. Close this and try again.'); }
    const choices = processorChoices(procs, d.processorId || '', meId || '');
    if (choices.options.length < 2) throw new Error('No staff logins are available right now. Close this and try again.');
    const m = modal('Processor', html`<form id="ppick" class="form-grid" data-processor-pick>
      <p class="span2">Choose the staff login who is the Processor on this file. The same person shows on Contacts.</p>
      <label class="span2">Processor<select name="processorId" data-processor-select aria-label="Processor"></select></label>
      <p class="muted small span2">Any active staff login can be the Processor. Unassigned clears it.</p>
      <div class="span2"><button class="m-btn" type="submit">Save</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`, { wide: true });
    const sel = $('[name=processorId]', m);
    for (const o of choices.options) { const opt = document.createElement('option'); opt.value = o.value; opt.textContent = o.label; sel.appendChild(opt); }
    if (d.processorId && ![...sel.options].some((o) => o.value === d.processorId)) { const cur = document.createElement('option'); cur.value = d.processorId; cur.textContent = d.processorName || 'Current Processor'; sel.appendChild(cur); }
    sel.value = [...sel.options].some((o) => o.value === (d.processorId || '')) ? (d.processorId || '') : '';
    $('#ppick', m).addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      const nextId = sel.value || '';
      const why = processorPickError({ currentId: d.processorId || '', nextId });
      if (why) throw new Error(why);
      await api.updateDeal(d.id, { processorId: nextId });
      closeModal();
      toast(nextId ? 'Processor saved' : 'Processor cleared');
      refresh();
    }));
  });
  $$('[data-pick-processor]', root).forEach((b) => b.addEventListener('click', openProcessorPicker));
  $$('[data-processor-editable]', root).forEach((row) => row.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, label, select, textarea')) return;
    openProcessorPicker();
  }));
  const openPreprocessorPicker = guard(async () => {
    let list = [];
    try { list = api.listPreprocessors ? await api.listPreprocessors() : []; }
    catch (e) { throw new Error('The Preprocessor list could not be loaded. Close this and try again.'); }
    const choices = preprocessorChoices(list, d.preprocessorUserId || '', d.preprocessorName || '');
    if (!choices.available && !choices.kept) throw new Error(NO_PREPROCESSOR_HINT);
    const m = modal('Preprocessor', html`<form id="prepick" class="form-grid" data-preprocessor-pick>
      <p class="span2">Choose the Preprocessor on this file. The Processor stays as they are. A file can have both.</p>
      <label class="span2">Preprocessor<select name="preprocessorUserId" data-preprocessor-select aria-label="Preprocessor"></select></label>
      <p class="muted small span2">Only an active Preprocessor can be chosen. (none) clears it. Nothing else on the file is changed.</p>
      <div class="span2"><button class="m-btn" type="submit">Save</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`, { wide: true });
    const sel = $('[name=preprocessorUserId]', m);
    for (const o of choices.options) { const opt = document.createElement('option'); opt.value = o.value; opt.textContent = o.label; sel.appendChild(opt); }
    sel.value = [...sel.options].some((o) => o.value === (d.preprocessorUserId || '')) ? (d.preprocessorUserId || '') : '';
    $('#prepick', m).addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      const nextId = sel.value || '';
      const why = preprocessorPickError({ currentId: d.preprocessorUserId || '', nextId });
      if (why) throw new Error(why);
      await api.updateDeal(d.id, { preprocessorUserId: nextId });
      closeModal();
      toast(nextId ? 'Preprocessor saved' : 'Preprocessor cleared');
      refresh();
    }));
  });
  $$('[data-pick-preprocessor]', root).forEach((b) => b.addEventListener('click', openPreprocessorPicker));
  $$('[data-preprocessor-editable]', root).forEach((row) => row.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, label, select, textarea')) return;
    openPreprocessorPicker();
  }));
  const sel = $('[data-referral-source-select]', root);
  if (sel) sel.addEventListener('change', async () => {
    const previous = d.sourceOfBusiness || '';
    const next = sel.value || '';
    const result = await applyReferralChange({ previous, next, write: async (value) => {
      const saved = await api.updateDeal(d.id, { sourceOfBusiness: value });
      return saved && saved.sourceOfBusiness != null ? saved.sourceOfBusiness : value;
    } });
    if (!result.ok) { sel.value = previous; toast(result.error, 'err'); return; }
    toast(result.value ? 'Source of business saved' : 'Source of business cleared');
    refresh();
  });
}

// ---------------- Francis, Nov 3: the Qualia-style overview panels ----------------
function agentPanels(ctx, d, ov, ur, inv) {
  const { api, user, refresh, go } = ctx; const staffView = !user.accountRole && user.role !== 'Outside user';
  const urRow = (r) => html`<tr data-ur="${r.id}" data-ur-status="${r.status}"><td>${fmtDate(r.createdAt)}</td><td><strong>${r.topic}</strong>${r.note ? html`<br><span class="muted small">${r.note}</span>` : ''}${staffView ? html`<br><span class="muted small">from ${r.requestedByName} (${r.requestedRole})</span>` : ''}</td>
    <td>${r.status === 'answered' ? html`${pill('answered', 'ok')}<br>${r.response}<br><span class="muted small">${r.respondedByName}, ${fmtDate(r.respondedAt)}</span>` : ov.canAnswerUpdates ? html`<form class="inline-form" data-answer="${r.id}"><textarea name="response" rows="2" maxlength="2000" placeholder="Write the update" aria-label="Update for ${r.topic}"></textarea> <button class="m-btn" type="submit">Send update</button></form>` : pill('waiting for CLA Title', 'warn')}</td></tr>`;
  const top = html`<div class="agent-overview" data-agent-overview>
    ${ov.outstanding ? html`<div class="notice warn" data-outstanding>You have <strong>${ov.outstanding}</strong> outstanding task${ov.outstanding === 1 ? '' : 's'}. <a class="m-btn" href="${myTasksHref(d.id)}" data-view-tasks data-my-tasks>My Tasks</a></div>` : html`<div class="notice info" data-outstanding="0">No outstanding tasks for you on this order.</div>`}
    ${ov.canShareAccess ? html`<p><button class="m-btn" id="shareaccess">Share Access</button></p>` : ''}
    ${ASK_FOR_UPDATE_ON && ov.canRequestUpdate ? html`<form id="requpdate" class="filter-bar" data-request-update><label>Request Update<select name="topic" required><option value="">Choose&hellip;</option>${options(ov.updateTopics, '')}</select></label>
      <label>Note (optional)<input name="note" maxlength="1000"></label><button class="m-btn" type="submit">Submit Request</button></form>` : ''}</div>`;
  const bottom = html`<div class="agent-overview-more">
    <div class="ap-grid sum-grid-ap"><fieldset class="sum-card" data-activity-panel><legend>Activity</legend>${ov.activityDeferred ? html`<p class="muted">Opens on the Activity tab.</p>` : ov.recentActivity.length ? html`<ul class="plain">${ov.recentActivity.map((a) => html`<li><span class="muted small">${fmtDate(a.createdAt)}</span> ${a.actorName}: ${a.detail}</li>`)}</ul>` : html`<p class="muted">Nothing yet.</p>`}<a href="#/deals/${d.id}/activity">All activity</a></fieldset>
      <fieldset class="sum-card" data-conversations-panel><legend>Conversations</legend>${ov.conversations.length ? html`<ul class="plain">${ov.conversations.map((t) => html`<li><a href="#/deals/${d.id}/inbox/${t.id}">${t.subject}</a>${t.unread ? html` ${pill(t.unread + ' new', 'info')}` : ''}<br><span class="muted small">${t.lastFrom} &middot; ${fmtDate(t.lastAt)}</span></li>`)}</ul>` : html`<p class="muted">No conversations yet.</p>`}<a href="#/deals/${d.id}/inbox">Inbox</a></fieldset></div>
    ${(ur.length && (staffView || ASK_FOR_UPDATE_ON)) || ov.canAnswerUpdates ? html`<div class="box-title"><h2><span class="h-ico"></span>${staffView ? 'Update requests from agents and clients' : 'Your update requests'}</h2></div>
      ${ur.length ? html`<table class="tbl striped" id="update-requests"><thead><tr><th>Asked</th><th>Request</th><th>Answer</th></tr></thead><tbody>${ur.map(urRow)}</tbody></table>` : html`<p class="muted">No update requests on this order.</p>`}` : ''}
    ${inv.length ? html`<div class="box-title"><h2><span class="h-ico"></span>Shared access</h2></div><table class="tbl striped" id="shared-access"><thead><tr><th>Name</th><th>Email</th><th>Access</th><th>Shared by</th><th>Status</th></tr></thead><tbody>${inv.map((i) => html`<tr><td>${i.firstName} ${i.lastName}</td><td>${i.email}</td><td>${i.permission}</td><td>${i.invitedByName}<br><span class="muted small">${fmtDate(i.createdAt)}</span></td><td>${pill('recorded - no email sent', 'warn')}</td></tr>`)}</tbody></table>` : ''}
    ${ov.canAnswerUpdates ? html`<p><button class="ghost" id="invitepreview">Portal invite email ("Complete Requests Now")&hellip;</button></p>` : ''}</div>`;
  function mount(root) {
    const rq = $('#requpdate', root); if (rq) rq.addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = formData(e.target); if (!f.topic) throw new Error('Pick what you want an update on.');
      await api.requestUpdate(d.id, f); toast('Update requested. CLA Title will answer here.'); refresh(); }));
    $$('[data-answer]', root).forEach((f) => f.addEventListener('submit', guard(async (e) => { e.preventDefault(); await api.respondUpdateRequest(f.dataset.answer, formData(f)); toast('Update sent'); refresh(); })));
    $$('[data-message-to]', root).forEach((b) => b.addEventListener('click', guard(() => composeModal({ api, deal: d, go, user }, { title: 'New Conversation', to: b.dataset.messageTo, withFiles: true }))));
    const sa = $('#shareaccess', root); if (sa) sa.addEventListener('click', () => shareModal(ctx, d, ov));
    const ip = $('#invitepreview', root); if (ip) ip.addEventListener('click', guard(async () => {
      const outside = d.participants.filter((p) => p.contact && p.contact.profileId && ['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'].includes(p.role));
      const m = modal('Portal invite email', html`<form id="ipf" class="form-grid"><label class="span2">Invite<select name="pid">${outside.map((p) => html`<option value="${p.contact.profileId}">${partyDisplayName(p)} (${p.role})</option>`)}</select></label>
        <div class="span2" id="ip-preview"></div><div class="span2"><button class="m-btn" type="submit">Queue in the outbox (not sent)</button> <button type="button" class="ghost" data-close>Close</button></div></form>`, { wide: true });
      const show = async () => { const e = await api.getPortalWelcomeEmail(d.id, $('[name=pid]', m).value);
        $('#ip-preview', m).innerHTML = toText(html`<div class="card" data-invite-preview><p><strong>To:</strong> ${e.toName} &lt;${e.to}&gt;<br><strong>Subject:</strong> ${e.subject}</p><p>${e.body}</p><p><a class="m-btn" href="${e.link}" data-complete-requests>${e.buttonLabel}</a></p><p class="muted small">The button opens ${e.link} (sign-in first if needed, then straight to this order's tasks).</p></div>`); };
      $('[name=pid]', m).addEventListener('change', guard(show)); await show();
      $('#ipf', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); await api.queuePortalWelcomeEmail(d.id, $('[name=pid]', m).value); closeModal(); toast('Invite queued in the outbox (not sent)'); })); }));
  }
  return { top, bottom, mount };
}

// AUTOMATION (John, Nov 3 call): on the File Overview, under the Summary, for whoever runs the order (Processor / Admins). It sits with the
// order's parties because it writes to them. "Email sellers and agents" builds a PREVIEW only: Gmail is not connected, nothing is sent.
// Agents never receive wire instructions (data/automation.js strips any wire / bank text or merge field).
function automationSection(d, refi) {
  return html`<div class="box-title"><h2><span class="h-ico"></span>Automation</h2></div>
    <div class="card automation-card" data-automation><div class="automation-row"><div><strong>Email sellers and agents</strong>
      <p class="small muted">Prepares one email per seller, listing agent and buyer's agent on this order, from a CRM email template when one fits (name or subject mentions sellers / agents), otherwise a built-in message.
      Wire instructions are never included: they go to the buyer only, and real estate agents never receive them.</p>
      <p class="small" data-gmail-on><span class="pill info">Gmail</span> Sends from your own @clatitle.com Gmail once it is connected (Profile Setting &gt; Gmail). The email goes to the address on the file.</p></div>
      <button type="button" class="m-btn" data-email-sellers-agents ${refi ? raw('disabled title="A refinance has no sellers or agents"') : ''}>Email sellers and agents</button></div></div>`;
}
async function automationModal(api, d, user) {
  const g = api.getGmailStatus ? await api.getGmailStatus().catch(() => ({ connected: false })) : { connected: false };
  const on = !!(g && g.connected && g.status === 'connected');
  // one sign-off only: when the portal signature goes on the email, the built-in body leaves the name to it
  const P = await api.previewSellerAgentEmails(d.id, { portalSignature: on && hasSignature(g.signatureHtml) }); const sendable = P.messages.filter((m) => m.email);
  // TC-ONLY-2: say which agent emails go to the agent's TC instead (the database swaps them when they are sent)
  let tcRows = new Map();
  if (api.tcOnlyStatus && canReadTcOnly(user) && P.messages.some((x) => x.agent)) {   // TC-ONLY-2b: no refused call for sales staff
    try { tcRows = tcOnlyMap(await api.tcOnlyStatus(d.id)); } catch (e) { tcRows = new Map(); } }
  const tcNote = (x) => (x.agent ? tcOnlyPreviewNote(tcRows, x.participantId) : '');
  // John, Nov 9 (Gmail phase 1); Nov 13: Send goes out one email per person from the user's own Gmail through gmail-send, to the address on the file.
  const m = modal('Email sellers and agents', html`${on ? html`<div class="notice info" data-gmail-on-modal>Sends one email per person from <strong>${g.mailbox}</strong>.</div>`
      : html`<div class="notice warn" data-gmail-off-modal><strong>Preview only.</strong> Connect your Gmail on <a href="#/profile">Profile Setting</a> to send. Nothing has been sent.</div>`}
    <p class="small muted" data-wire-rule>${P.wireRule}</p>
    ${P.messages.length ? P.messages.map((x) => html`<div class="card preview-msg" data-preview-msg="${x.role}" data-preview-agent="${x.agent ? '1' : '0'}">
      <div class="small"><strong>To:</strong> ${x.name} &lt;${x.email || 'no email on file'}&gt; &middot; ${x.roleLabel}${x.noEmail ? html` <span class="pill bad">no email</span>` : ''}</div>
      <div class="small"><strong>Template:</strong> <span data-preview-template>${x.template}</span>${x.fromCrm ? html` <span class="pill info">CRM template</span>` : ''}</div>
      <div class="small"><strong>Subject:</strong> <span data-preview-subject>${x.subject}</span></div>
      <pre class="preview-body" data-preview-body>${x.body}</pre>
      ${tcNote(x) ? html`<div class="small notice ${/held/.test(tcNote(x)) ? 'warn' : 'info'}" data-tc-only-note>${tcNote(x)}</div>` : ''}
      ${x.notes.length ? html`<ul class="small notice info" data-preview-notes>${x.notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
      <div class="small" data-send-result="${x.participantId}"></div></div>`)
      : html`<p class="muted" data-preview-none>No sellers or agents on this order yet.</p>`}
    <div><button type="button" class="m-btn" ${on && sendable.length ? '' : raw(`disabled title="${on ? 'Nobody here has an email on file' : 'Connect Gmail first'}"`)} data-send-sellers-agents>Send (${sendable.length})</button> <button type="button" class="ghost" data-close>Close</button></div>`, { wide: true });
  const btn = $('[data-send-sellers-agents]', m);
  if (btn && on) btn.addEventListener('click', guard(async () => {
    if (!confirm(`Send ${sendable.length} email(s) from ${g.mailbox}?`)) return;
    btn.disabled = true; let sent = 0;
    for (const x of sendable) {
      const box = $(`[data-send-result="${x.participantId}"]`, m);
      try { await api.sendDealEmail({ dealId: d.id, to: [x.email], subject: x.subject, html: textToHtml(x.body), templateKey: x.agent ? 'agent-update' : 'seller-update' }); sent++; box.innerHTML = '<span class="pill ok">sent</span>'; }
      catch (e) { box.innerHTML = `<span class="pill bad">not sent</span> ${esc(e.message)}`; }
    }
    toast(`${sent} of ${sendable.length} sent`, sent === sendable.length ? 'ok' : 'err');
  }));
}

// Share Access (agents on the order; recorded only, nothing is sent). Shared by the agent overview and the client overview.
// John, Nov 4: the BUYER shares access on their own file with the same form; the note says what that person could ever see (never the
// listing agent's details or anything CLA keeps staff-only) and that nothing is sent.
function shareModal({ api, refresh }, d, ov, { buyer = false, seller = false } = {}) {
  const m = modal('Share Access', html`<form id="saf" class="form-grid" novalidate>
      <label>First Name <span class="req" aria-hidden="true">*</span><input name="firstName" required maxlength="80"></label><label>Last Name <span class="req" aria-hidden="true">*</span><input name="lastName" required maxlength="80"></label>
      <label class="span2">Email <span class="req" aria-hidden="true">*</span><input name="email" type="email" required maxlength="200"></label>
      <label class="span2">Organization Permissions <span class="req" aria-hidden="true">*</span><select name="permission" required><option value="">Choose&hellip;</option>${options(ov.permissions, '')}</select></label>
      ${buyer ? html`<p class="small span2" data-buyer-share-note>They would see only what you see on this file as the buyer: never the listing agent's contact details and nothing CLA Title keeps staff-only.</p>` : ''}
      ${seller ? html`<p class="small span2" data-seller-share-note>They would see only what you see on this file as the seller: never the buyer's agent's contact details and nothing CLA Title keeps staff-only.</p>` : ''}
      <p class="muted small span2">Demo build: the share is recorded on this order and shown to CLA Title. No email is sent and no login is created.</p>
      <div class="span2"><button type="button" class="ghost" data-close>Cancel</button> <button class="m-btn" type="submit">Share</button></div></form>`);
      $('#saf', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); await api.shareAccess(d.id, formData(e.target)); closeModal(); toast('Access shared (recorded; no email sent)'); refresh(); }));
}

