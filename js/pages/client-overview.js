// CLIENT OVERVIEW (John, Nov 4: "Love it" / "make it live"): the redesigned File Overview for the buyer (Client-Buyer) and, mirrored, the seller
// (Client-Seller). Same data as before (getDeal / getOrderOverview / listTasks / listMessageRecipients / listMyAgents), no new fields.
// Buyers never see Cash to Close, payoffs or wire details here; the only wire item is the existing Wire instructions button (buyer + staff only, as before).
// app.js draws this page in the light "client shell" (white top bar, no sidebar) because the view sets clientPage.
import { html, raw, $, $$, guard, formData, modal, closeModal, options, fmtMoney, pill, toast } from '../ui.js?v=202611161500';
import { STAGES, fmtPhone, isRefi } from '../data/constants.js?v=202612080470';
import { composeModal } from './compose.js?v=202612222000';
import { visibleLinearProgress, visibleMilestoneIndexes, visibleStepNumber } from '../data/milestones.js?v=202612171715';
import { slotText } from './dealclosing.js?v=202612222000';
import { timeLabel } from '../data/own-side-only.js?v=202612151530';
import { yourAgentHtml, withContactPhone } from './your-agent.js?v=202612080470';
import { partyDisplayName } from '../data/party-name.js?v=202611102000';
import { shownAsOwnAgent, shownAsSideCoordinator } from '../data/party-role.js?v=202612080470';
import { UPDATE_TOPICS } from '../data/agent-portal.js?v=202612210830';
// MF-182 (Matt Landsberg, Dec 27 2026): "Ask for an update" / "Request Update" is off for now for buyers, sellers, agents and agents' TCs
// ("We will reconstitute shortly"); questions go through Messages. Only the screens are switched off: the forms, the data calls and saved
// requests stay, and CLA staff see their side as before. Set this to true to bring it back.
export const ASK_FOR_UPDATE_ON = false;
import { agreementsForViewer } from '../data/wire-fraud-buyer.js?v=202612172135';
import { claTeamParties } from '../data/cla-team.js?v=202612151430';

// The signed-in buyer or seller is not part of their own closing team. Match the
// portal login when the contact row has it, and the email when that login id was not loaded.
export function closingTeamSelf(person, user) {
  const c = (person && person.contact) || {};
  if (user && c.profileId && c.profileId === user.id) return true;
  const mail = String(c.email || '').trim().toLowerCase();
  const mine = String((user && user.email) || '').trim().toLowerCase();
  return !!(mail && mine && mail === mine);
}

// Wire/Cash to Close Awareness (now STAGES[5], after MF-123 inserted Seller Info Received) shows as "Wire Fraud Awareness" on the BUYER's view only (display only; the stored stage list is unchanged)
// live40 (John, Nov 5 meeting): the client tracker's step 2 (internal STAGES[1] 'EMD Receipt', key unchanged for reports) reads "Buyer info received" for buyer and seller.
// Client tracker only; staff views keep STAGES / STAGE_LABEL.
export const CLIENT_STAGE_LABEL = { 1: 'Buyer info received' };
export const clientStageName = (i, side) => (side === 'buyer' && i === 5 ? 'Wire Fraud Awareness' : CLIENT_STAGE_LABEL[i] || STAGES[i]);
export const STAGE_GROUPS = [['Getting started', 0, 3], ['Getting ready to close', 4, 7], ['Closing & after', 8, 10]];
// BUYER-ONLY (Nov 4 call, Matt: "this is specific to the buyer user"): a buyer on the file who is not also an agent on it
export const isPureBuyer = (user) => (user.roles || [user.role]).includes('Client-Buyer') && !(user.roles || [user.role]).some((r) => /Agent$/.test(r));
// SELLER MIRROR (John, Nov 4 night): a seller on the file who is not also an agent on it gets the same new interface as the pure buyer
// (task-first Overview, plain tabs, agreements as to-dos, no Agreements / Contacts tab, Share access). File-first: the roles come from THIS file.
export const isPureSeller = (user) => { const r = user.roles || [user.role]; return r.includes('Client-Seller') && !r.includes('Client-Buyer') && !r.some((x) => /Agent$/.test(x)); };
export const isPureClient = (user) => isPureBuyer(user) || isPureSeller(user);
export const BUYER_TAB_LABELS = { overview: 'Overview', tasks: 'To-do list', inbox: 'Messages', documents: 'Documents', closing: 'Closing appointment', activity: 'Activity' };
export const clientSide = (user) => { const r = user.roles || [user.role]; return r.includes('Client-Buyer') ? 'buyer' : r.includes('Client-Seller') ? 'seller' : null; };
const OPEN = ['todo', 'in_progress', 'blocked'];
/* MF-152 (Matt Landsberg, Dec 14 2026: "When all tasks are completed, show that all tasks are completed and take the user back to the
 * Overview Screen"; confirm-back answer: "buyers and sellers"). After a buyer or seller completes a task and nothing is left for them,
 * the task page says so and opens the Overview with ?alldone=1, which shows the notice below. Same rule as the Overview's own to-do list:
 * their open tasks plus agreements still to acknowledge. */
export const ALL_TASKS_DONE = 'All your tasks are completed. Thank you! We will let you know if anything else is needed.';
export async function clientTodoLeft(api, d, user) {
  const [tasks, ag] = await Promise.all([api.listTasks(d.id), api.listAgreements ? api.listAgreements(d.id).then((a) => agreementsForViewer(user, a)) : { agreements: [] }]);
  const mine = tasksWithLenderOnFile(tasks || [], d).filter((t) => t.mine && OPEN.includes(t.status));
  return mine.length + agreementTasks(d, ag).length;
}
const allDoneShown = () => typeof location !== 'undefined' && /(?:\?|&)alldone=1(?:&|$)/.test(location.hash || '');
const longDate = (d) => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-').map(Number); if (!y || !m || !dd) return String(d);
  return new Date(y, m - 1, dd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const initials = (f, l) => `${(f || '')[0] || ''}${(l || '')[0] || ''}`.toUpperCase() || '?';
const fact = (k, v, key) => html`<div class="co-fact" data-co-fact="${key}"><div class="k">${k}</div><div class="v">${v || '\u2014'}</div></div>`;
// agreements still to acknowledge, as to-do rows that open the agreement (pure buyer and pure seller)
export const agreementTasks = (d, ag) => ((ag && ag.agreements) || []).filter((a) => !a.myAck).map((a) => ({ id: `ag-${a.code}`, agreement: a.code, title: `Read and acknowledge: ${a.title}`, dueDate: '', href: `#/deals/${d.id}/agreements?a=${a.code}` }));
// MF-102 (Matt, Dec 2): the SELLER sees every agreement still to acknowledge under ONE link (the Agreements page lists them all). The buyer keeps one row per agreement.
export const sellerAgreementLink = (d, ag) => { const left = agreementTasks(d, ag); if (left.length < 2) return left;
  return [{ id: 'ag-all', agreement: 'all', title: `Read and acknowledge your ${left.length} agreements`, dueDate: '', href: `#/deals/${d.id}/agreements` }]; };
const tel = (p) => String(p || '').replace(/[^0-9+]/g, '');

// PILL TABS (John, Nov 4: every buyer tab in the same light client layout): one nav for the Overview and every tab page.
// Pure buyer AND pure seller (seller mirror, Nov 4): Overview, To-do list, Messages, Documents, Closing appointment, Activity. A client who is also their
// own agent on the file (self-represented): Overview, Tasks, Messages, Documents, Closing, Agreements, Contacts, Activity.
// active = the route tab ('overview', 'tasks', ...); a buyer's agreement page counts as the To-do list (agreements are to-dos for the buyer).
const TAB_OF = { overview: 'overview', tasks: 'tasks', inbox: 'inbox', documents: 'documents', closing: 'closing', activity: 'activity', agreements: 'agreements', contacts: 'contacts' };
export function lenderSavedOnFile(deal) {
  const people = (deal && deal.participants) || [];
  if (people.some((p) => !p.removed && p.role === 'Lender' && p.contact && `${p.contact.company || ''} ${p.contact.firstName || ''} ${p.contact.lastName || ''}`.trim())) return true;
  return !!(deal && `${deal.lenderName || ''} ${deal.lenderContact || ''}`.trim());
}
export function tasksWithLenderOnFile(tasks, deal) {
  if (!lenderSavedOnFile(deal)) return tasks || [];
  return (tasks || []).map((t) => {
    if (!t || t.templateCode !== 'lender_info' || t.status === 'cancelled' || t.status === 'done' || !t.mine) return t;
    return { ...t, lenderOnFile: true, status: 'done', completedByLabel: 'Already on the file' };
  });
}

export function clientNav(d, user, active, n = {}) {
  const pure = isPureClient(user);
  const mine = typeof location !== 'undefined' && /(?:\?|&)mine=1(?:&|$)/.test(location.hash || '');
  const on = mine && (active === 'tasks' || TAB_OF[active] === 'tasks') ? 'my-tasks' : pure && active === 'agreements' ? 'tasks' : TAB_OF[active] || '';
  const tab = (key, href, label, cnt) => html`<a class="${on === key ? 'on' : ''}" href="${href}" data-co-tab="${label}"${on === key ? raw(' aria-current="page"') : ''}>${label}${cnt ? html` <span class="n">${cnt}</span>` : ''}</a>`;
  const B = `#/deals/${d.id}`; const agent = (user.roles || [user.role]).some((r) => /Agent$/.test(r));
  const myTasks = tab('my-tasks', `${B}/tasks?mine=1`, 'My Tasks', 0);
  // FF-101a: an agent (or self-represented agent) keeps My Tasks and loses the general Tasks tab.
  return html`<nav class="co-seg" aria-label="This file" data-co-nav>${pure ? html`${tab('overview', B, BUYER_TAB_LABELS.overview, 0)}${tab('tasks', `${B}/tasks`, BUYER_TAB_LABELS.tasks, n.todo)}${myTasks}${tab('inbox', `${B}/inbox`, BUYER_TAB_LABELS.inbox, n.msg)}${tab('documents', `${B}/documents`, BUYER_TAB_LABELS.documents, n.docs)}${tab('closing', `${B}/closing`, BUYER_TAB_LABELS.closing, 0)}${tab('activity', `${B}/activity`, BUYER_TAB_LABELS.activity, 0)}`
    : html`${tab('overview', B, 'Overview', 0)}${agent ? '' : tab('tasks', `${B}/tasks`, 'Tasks', n.tasks)}${myTasks}${tab('inbox', `${B}/inbox`, 'Messages', n.msg)}${tab('documents', `${B}/documents`, 'Documents', n.docs)}${tab('closing', `${B}/closing`, 'Closing', 0)}${tab('agreements', `${B}/agreements`, 'Agreements', n.ag)}${agent ? tab('contacts', `${B}/contacts`, 'Contacts', 0) : ''}${tab('activity', `${B}/activity`, 'Activity', 0)}`}</nav>`;
}
// The top of every client TAB page: the file line and the same pill tabs as the Overview (counts read the same way as there)
export async function clientTabChrome({ api, user }, d, active, { light = false } = {}) {
  const pure = isPureClient(user);
  // Round five (stamp 0740): on ONE task page the header needs only the tab counts, so it uses the counts-only read (no people, entities, sales or source
  // reads, and no second copy of the file header). Every other tab keeps the full overview read, which the Overview page shares.
  const countsRead = () => ((light && api.readTabCounts) ? api.readTabCounts(d.id) : (api.readOverview ? api.readOverview(d.id) : api.getOrderOverview(d.id)));
  const [ov, tasks, ag] = await Promise.all([Promise.resolve().then(countsRead).catch(() => ({ counts: {} })), pure ? api.listTasks(d.id).catch(() => []) : [], api.listAgreements(d.id).then((a) => agreementsForViewer(user, a)).catch(() => null)]);
  // Round four (stamp 0720): a buyer or seller on ONE task page opens on the file header, which has no party rows (participants []). The lender may be only a
  // contact on the file, so when the rows are missing the file's parties are read (shared with the task page's own parties read) before the lender check,
  // and the To-do count is the same as with the full file read.
  let lenderDeal = d;
  if (pure && active === 'tasks' && !((d && d.participants) || []).length && api.listTaskParties) {
    const parties = await api.listTaskParties(d.id).catch(() => null);
    if (Array.isArray(parties)) lenderDeal = { ...d, participants: parties };
  }
  const todo = pure ? tasksWithLenderOnFile(tasks, lenderDeal).filter((t) => t.mine && OPEN.includes(t.status)).length + (isPureSeller(user) ? sellerAgreementLink(d, ag) : agreementTasks(d, ag)).length : 0; const cnt = ov.counts || {};
  const msgN = d.unread || cnt.inbox || 0;
  const what = isRefi(d) ? 'refinance' : clientSide(user) === 'buyer' ? 'home purchase' : 'home sale';
  return html`<h1 class="co-greet co-greet-sm" data-co-greet>Your ${what}</h1><p class="co-sub co-file" data-co-file>${d.street}, ${d.city}, ${d.state} ${d.zip} \u00b7 Order ${d.fileNumber}</p>
    ${clientNav(d, user, active, { todo, tasks: cnt.tasks, msg: msgN, docs: cnt.documents, ag: ag && ag.pending })}`;
}

export async function renderClientOverview(ctx, d, here) {
  const { api, user } = ctx; const side = clientSide(user); const refi = isRefi(d); const pure = isPureClient(user);
  const [ov, ur, tasks, recips, myAgents, ag, shares, claTeam] = await Promise.all([api.readOverview ? api.readOverview(d.id) : api.getOrderOverview(d.id), ASK_FOR_UPDATE_ON ? api.listUpdateRequests(d.id).catch(() => []) : [], api.listTasks(d.id).catch(() => []),
    api.listMessageRecipients(d.id).catch(() => []), api.listMyAgents ? api.listMyAgents({ dealId: d.id }).catch(() => []) : [], api.listAgreements(d.id).then((a) => agreementsForViewer(user, a)).catch(() => ({ pending: 0 })), api.listSharedAccess ? api.listSharedAccess(d.id).catch(() => []) : [],
    api.listFileClaTeam ? api.listFileClaTeam(d.id).catch(() => []) : []]);   // MF-160: the processor and pre-processor with contact details
  const canMsg = new Set(recips.map((r) => r.id)); const canWire = side === 'buyer';   // SAME rule as before: the buyer (and staff) only
  const closed = d.status === 'Closed'; const cur = Math.max(0, Math.min(STAGES.length - 1, Number(d.stage) || 0)); const done = closed ? STAGES.length : cur;
  // MF-168: the wire step is hidden, so the ring and the step line count the 10 shown steps.
  const vp = visibleLinearProgress(d.stage, d.status); const total = vp.total; const shownDone = vp.done; const pct = Math.round(shownDone * 100 / total);
  const what = refi ? 'refinance' : side === 'buyer' ? 'home purchase' : 'home sale';
  // NEXT STEP: the earliest-due open task that is the viewer's own
  const shownTasks = tasksWithLenderOnFile(tasks, d);
  const lenderOnFile = shownTasks.some((t) => t.lenderOnFile);
  const mine = shownTasks.filter((t) => t.mine && OPEN.includes(t.status)).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  const hrefOf = (t) => (['form', 'sign', 'agent'].includes(t.kind) ? `#/deals/${d.id}/tasks/${t.id}` : `#/deals/${d.id}/tasks`);
  // AGREEMENTS AS TASKS (buyer, Nov 4 call; seller mirrored): each agreement still to acknowledge is a to-do that opens the agreement; no Agreements tab for either
  // MF-102: the seller gets ONE Agreements link, listed first; the buyer keeps one row per agreement after the other tasks.
  const sellerOnly = pure && side === 'seller';
  const agTasks = pure ? (sellerOnly ? sellerAgreementLink(d, ag) : agreementTasks(d, ag)) : [];
  const mineRows = mine.map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, href: hrefOf(t) }));
  const todo = sellerOnly ? [...agTasks, ...mineRows] : [...mineRows, ...agTasks];
  const next = todo[0];
  // ---------- closing team ----------
  const ps = d.participants.filter((p) => !p.removed && p.contact); const meC = ps.find((p) => closingTeamSelf(p, user));
  const row = (p, chip, { cla = false, you = false, via = false, big = false } = {}) => { const c = p.contact; const pid = c.profileId; const name = partyDisplayName(p); const bits = name.split(/\s+/).filter(Boolean);
    const em = via ? 'Contact through your agent' : c.contactHidden ? 'Contact through CLA Title' : [c.email, fmtPhone(c.phone)].filter(Boolean).join(' \u00b7 ');
    const acts = you || via || c.contactHidden ? '' : html`<div class="co-acts">${pid && canMsg.has(pid) ? html`<button type="button" data-co-message="${pid}">Message</button>` : ''}${c.phone ? html`<a href="tel:${tel(c.phone)}" data-co-call>Call</a>` : ''}</div>`;
    return html`<div class="${big ? 'co-ya' : 'co-prow'}" data-co-person="${name}" data-co-role="${chip}"${you ? raw(' data-co-you') : ''}${via ? raw(' data-co-via-agent') : ''}><div class="co-av" aria-hidden="true">${initials(bits[0] || '', bits[1] || '')}</div>
      <div class="co-who"><div class="co-nm">${name}${you ? html` <span class="co-you">(you)</span>` : ''}</div>${c.company && c.company !== name && !via ? html`<div class="co-em">${c.company}</div>` : ''}<div class="co-em">${em}</div><span class="co-chip${cla ? ' cla' : ''}">${chip}</span></div>${acts}</div>`; };
  const otherAgentRole = side === 'buyer' ? 'Listing Agent' : 'Buyer Agent';
  const myRole = side === 'buyer' ? 'Client-Buyer' : 'Client-Seller'; const otherRole = side === 'buyer' ? 'Client-Seller' : 'Client-Buyer';
  const B = refi ? 'Borrower' : 'Buyer'; const L = { 'Client-Buyer': B, 'Client-Seller': 'Seller', 'Buyer Agent': "Buyer's agent", 'Listing Agent': 'Listing agent' };
  const listed = ps.filter((p) => !closingTeamSelf(p, user));
  // MF-160 (Matt, Dec 14): the file's assigned processor and pre-processor (and CLA TC / sales rep) with work email and phone, from
  // file_cla_team, when the file's Contacts does not already list them. Before, only CLA staff added as contacts showed here.
  listed.push(...claTeamParties(claTeam, listed));
  // FF-117: buyers and sellers already see the Processor from Contacts. Show the file's Preprocessor in that same CLA list
  // when the order field is set and Contacts does not already have that row. No empty slot when nobody is assigned.
  if ((d.preprocessorUserId || String(d.preprocessorName || '').trim()) && !listed.some((p) => p.role === 'Preprocessor')) {
    const bits = String(d.preprocessorName || 'Preprocessor').trim().split(/\s+/).filter(Boolean);
    listed.push({ role: 'Preprocessor', contactId: 'deal-preprocessor', contact: { profileId: d.preprocessorUserId || null, firstName: bits[0] || 'Preprocessor', lastName: bits.slice(1).join(' '), company: 'CLA Title & Escrow', email: d.preprocessorEmail || '', phone: d.preprocessorPhone || '', contactHidden: false } });
  }
  const ownAgents = listed.filter((p) => shownAsOwnAgent(p, listed, side) && p.contactId !== (meC && meC.contactId));
  // CLA Title & Escrow: the processor, the sales rep(s) and a transaction coordinator who works for CLA (company on the contact)
  const claTc = (p) => /\bCLA\b/i.test(p.contact.company || '');
  const cla = [...listed.filter((p) => p.role === 'Processor').map((p) => [p, 'Settlement processor']), ...listed.filter((p) => p.role === 'Preprocessor').map((p) => [p, 'Preprocessor']), ...listed.filter((p) => ['Sales Person', 'Sales Team'].includes(p.role)).map((p) => [p, 'CLA Sales Rep']),
    ...listed.filter((p) => p.role === 'Transaction Coordinator' && claTc(p)).map((p) => [p, 'Transaction coordinator'])];
  const seenCla = new Set(); const claRows = cla.filter(([p]) => (seenCla.has(p.contactId) ? false : seenCla.add(p.contactId)));
  const mySide = [...listed.filter((p) => p.role === myRole && p.contactId !== (meC && meC.contactId)).map((p) => [p, L[myRole]]), ...listed.filter((p) => shownAsSideCoordinator(p, listed, side)).map((p) => [p, 'Transaction coordinator']), ...listed.filter((p) => p.role === 'Transaction Coordinator' && !claTc(p)).map((p) => [p, 'Transaction coordinator']), ...(side === 'buyer' ? listed.filter((p) => p.role === 'Lender').map((p) => [p, 'Lender']) : [])];
  const other = pure ? [] : [...listed.filter((p) => p.role === otherAgentRole).map((p) => row(p, L[otherAgentRole])), ...listed.filter((p) => p.role === otherRole).map((p) => row(p, L[otherRole], { via: true }))];
  // "Your agent" for both (seller mirror, Nov 4): the buyer's agent for the buyer, the listing agent for the seller. Neither ever sees the other side's agent (adapter drops the row).
  const team = html`${(myAgents && myAgents.length) ? '' : ownAgents.map((p) => row(p, 'Your agent', { big: true }))}
    ${claRows.length ? html`<div class="co-sec">CLA Title &amp; Escrow</div>${claRows.map(([p, c]) => row(p, c, { cla: true }))}` : ''}
    ${mySide.length ? html`<div class="co-sec">Your side</div>${mySide.map(([p, c]) => row(p, c))}` : ''}
    ${other.length ? html`<div class="co-sec">Other side of the deal</div>${other}` : ''}`;
  // ---------- progress ----------
  const pills = visibleMilestoneIndexes().map((i) => { const st = closed || i < cur ? 'done' : i === vp.currentIndex ? 'now' : ''; return html`<span class="co-pill ${st}" data-co-stage="${i}" data-co-state="${st || 'upcoming'}"><i>${st === 'done' ? raw('&#10003;') : visibleStepNumber(i)}</i>${clientStageName(i, side)}</span>`; });
  const groups = STAGE_GROUPS.map(([label, a, b]) => { const st = done > b ? ['Done', ''] : done >= a ? ['In progress', 'w'] : ['Coming up', 'w'];
    return html`<div data-co-group="${label}"><span class="co-gl">${label} (steps ${visibleStepNumber(a)}\u2013${visibleStepNumber(b)})</span><span class="co-badge ${st[1]}">${st[0]}</span></div>`; });
  const sc = d.scheduledClosing;
  // live40 (John, Nov 5 meeting): Settlement date = the scheduled closing once there is one; until then the proposed date from order entry (closingDate), labeled "(proposed)"
  const own = d.ownSideOnly ? d.ownClosing : null;   // MF-156: a buyer or seller sees their own side's settlement date, not the file's agreed closing
  const settleFact = own && own.date ? fact('Settlement date', longDate(own.date), 'settlement') : sc && sc.at ? fact('Settlement date', longDate(String(sc.at).slice(0, 10)), 'settlement') : d.closingDate ? fact('Settlement date (proposed)', longDate(d.closingDate), 'settlement') : fact('Settlement date', 'Not set yet', 'settlement');
  const cnt = ov.counts || {}; const msgCount = d.unread || cnt.inbox || 0;
  const hasAgent = !!(myAgents && myAgents.length);   // NG-5: the agent card sits in a side column, not as a wide bar above the client's info
  const body = html`<div class="co-page" data-client-overview="${side}">
    <h1 class="co-greet" data-co-greet>Hi ${user.firstName}, here\u2019s your ${what}</h1><p class="co-sub">${d.street}, ${d.city}, ${d.state} ${d.zip} \u00b7 Order ${d.fileNumber}</p>
    ${clientNav(d, user, 'overview', { todo: todo.length, tasks: cnt.tasks, msg: msgCount, docs: cnt.documents, ag: ag && ag.pending })}
    ${allDoneShown() && !todo.length ? html`<div class="notice ok" role="status" data-all-tasks-done>${ALL_TASKS_DONE}</div>` : ''}
    ${hasAgent ? html`<div class="with-agent co-with-agent co-overview-agent" data-co-overview-agent><div class="co-overview-main">` : ''}
    ${d.selfRep ? html`<div class="notice info" data-self-rep>You are the <strong>${d.myRoleLabel}</strong> on this file. Your tasks as the client and as the agent are in one list; the history records which capacity you acted in.</div>` : ''}
    ${own ? html`<div class="notice info" data-scheduled-closing data-own-side-closing><strong>Your settlement:</strong> ${[own.date ? longDate(own.date) : '', own.time ? timeLabel(own.time) : ''].filter(Boolean).join(' at ')} <a href="#/deals/${d.id}/closing">details</a></div>` : ''}${sc ? html`<div class="notice info" data-scheduled-closing><strong>Closing scheduled:</strong> ${slotText(sc.at)} &middot; ${sc.location}${sc.note ? html` &middot; ${sc.note}` : ''} <a href="#/deals/${d.id}/closing">details</a></div>` : ''}
    ${!pure && ag && ag.pending ? html`<div class="notice warn" data-agreements-pending>You have <strong>${ag.pending}</strong> agreement(s) to read and acknowledge (including the Wire Fraud Warning). <a href="#/deals/${d.id}/agreements">Open Agreements</a></div>` : ''}
    ${pure && side === 'buyer' && ov.emdPending ? html`<div class="co-emd" role="status" data-co-emd><span class="co-emd-ic" aria-hidden="true">&#36;</span><span><strong>CLA Title hasn\u2019t received your earnest money deposit yet.</strong>${!refi && d.emdDueDate ? html` It was due ${longDate(d.emdDueDate)}.` : ''} Once it arrives, CLA Title sends you the receipt and this note goes away.</span></div>` : ''}
    <section class="co-card" data-co-progress><div class="co-ch">Your closing progress<span class="r">${ASK_FOR_UPDATE_ON && ov.canRequestUpdate ? html`<button type="button" class="co-btn g" data-co-ask>Ask for an update</button>` : ''}</span></div><div class="co-cb">
      <div class="co-status"><div class="co-ring" style="background:conic-gradient(var(--co-bi) 0 ${pct}%, var(--co-bs) ${pct}% 100%)" data-co-ring="${shownDone}"><div><span><b>${shownDone}/${total}</b>steps done</span></div></div>
        <div><div class="co-l1" data-co-step>${closed ? `All ${total} steps are done: your file is closed` : `You\u2019re on step ${vp.stepNo} of ${total}: ${clientStageName(vp.currentIndex ?? cur, side)}`}</div><div class="co-l2">${d.status !== 'Open' && !closed ? `File status: ${d.status}. ` : ''}CLA Title &amp; Escrow keeps this up to date as your file moves along.</div>
          <div class="co-pills" data-co-pills>${pills}</div></div></div>
      <div class="co-acc">${groups}</div>
      ${ur.length ? html`<div class="co-sec">Your update requests</div><ul class="co-ur" id="update-requests">${ur.map((r) => html`<li data-ur="${r.id}" data-ur-status="${r.status}"><strong>${r.topic}</strong>${r.note ? html` <span class="muted small">${r.note}</span>` : ''} ${r.status === 'answered' ? html`${pill('answered', 'ok')}<br>${r.response}` : pill('waiting for CLA Title', 'warn')}</li>`)}</ul>` : ''}
    </div></section>
    <section class="co-card" data-co-property><div class="co-ch">${d.street}${canWire ? html`<span class="r"><button type="button" class="co-btn g" id="wirebtn">Wire instructions</button></span>` : ''}</div><div class="co-cb">
        <div class="co-city">${d.city}, ${d.state} ${d.zip} \u00b7 Order # ${d.fileNumber}</div>
        <div class="co-facts" data-co-facts>${fact('Open date', longDate(d.openDate), 'open')}${refi ? '' : fact(side === 'buyer' ? 'Purchase price' : 'Sale price', fmtMoney(d.purchasePrice), 'price')}${side === 'buyer' ? fact('Loan amount', fmtMoney(d.loanAmount), 'loan') : ''}${settleFact}${refi || side !== 'buyer' ? '' : fact('EMD due', longDate(d.emdDueDate), 'emd-due')}${fact('County', d.county, 'county')}</div>
        <div class="co-agentline"><img src="assets/img/logo-icon.png" alt=""><span>Your settlement agent: <b>CLA Title &amp; Escrow</b></span></div></div></section>
    <section class="co-next" data-co-next="${next ? next.id : ''}" data-co-outstanding="${todo.length}"><div class="co-ic" aria-hidden="true">&#10004;</div><div class="co-next-main">
      <div class="k">${todo.length ? `Your outstanding tasks (${todo.length})` : 'Next step for you'}</div>
      ${lenderOnFile ? html`<p class="muted small" data-lender-on-file>Lender information is already on this file.</p>` : ''}
      ${todo.length ? html`<ul class="co-todo">${todo.map((t, i) => html`<li data-co-todo="${t.id}"${t.agreement ? html` data-co-agreement="${t.agreement}"` : ''}><span class="t">${t.title}</span><span class="d">${t.dueDate ? html`Due <span ${i === 0 ? raw('data-co-next-due') : ''}>${longDate(t.dueDate)}</span>` : t.agreement ? 'Read and acknowledge' : 'No due date'}</span><a class="co-btn ${i === 0 ? 'p' : 'g'}" href="${t.href}" ${i === 0 ? raw('data-co-start') : ''}>${i === 0 ? 'Start this step' : 'Open'}</a></li>`)}</ul>`
        : html`<div class="t" data-co-caught-up>You\u2019re all caught up</div><div class="d">We will let you know when there is something to do.</div>`}</div></section>
    <section class="co-card" data-co-team><div class="co-ch">Your closing team${ov.canShareAccess ? html`<span class="r"><button type="button" class="co-btn g" id="shareaccess">Share access</button></span>` : ''}</div><div class="co-cb">${team}
        ${ov.canShareAccess && shares.length ? html`<div class="co-sec">You shared access with</div><ul class="co-ur" data-co-shared>${shares.map((z) => html`<li data-co-share="${z.email}">${z.firstName} ${z.lastName} <span class="muted small">${z.email} \u00b7 ${z.permission} \u00b7 recorded in the portal, nothing sent</span></li>`)}</ul>` : ''}</div></section>
    ${hasAgent ? html`</div><div class="co-your-agent co-your-agent-side" data-co-your-agent>${yourAgentHtml(withContactPhone(myAgents, d))}</div></div>` : ''}
    </div>`;
  return { title: d.fileNumber, clientPage: { deal: d, side }, crumbs: [...here, ['Overview']], body, mount(root) {
    $$('[data-co-message]', root).forEach((b) => b.addEventListener('click', guard(() => composeModal({ api, deal: d, go: ctx.go, user }, { title: 'New Conversation', to: b.dataset.coMessage, withFiles: true }))));
    const ask = $('[data-co-ask]', root); if (ask) ask.addEventListener('click', guard(() => { const topics = Array.isArray(ov.updateTopics) && ov.updateTopics.length ? ov.updateTopics : UPDATE_TOPICS; const m = modal('Ask for an update', html`<form id="requpdate" class="form-grid" data-request-update><label class="span2">What would you like an update on? <span class="req" aria-hidden="true">*</span><select name="topic" required><option value="">Choose&hellip;</option>${options(topics, '')}</select></label>
      <label class="span2">Note (optional)<input name="note" maxlength="1000"></label><p class="muted small span2">CLA Title &amp; Escrow answers here in the portal.</p><div class="span2"><button class="m-btn" type="submit">Submit Request</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
      $('#requpdate', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = formData(e.target); if (!UPDATE_TOPICS.includes(f.topic)) throw new Error('Pick what you want an update on.'); await api.requestUpdate(d.id, f); closeModal(); toast('Update requested. CLA Title will answer here.'); ctx.refresh(); })); }));
    const wb = $('#wirebtn', root); if (wb) wb.addEventListener('click', guard(() => ctx.wireModal(api, d)));
    const sa = $('#shareaccess', root); if (sa) sa.addEventListener('click', () => ctx.shareModal({ buyer: pure && side === 'buyer', seller: pure && side === 'seller' }));
  } };
}
