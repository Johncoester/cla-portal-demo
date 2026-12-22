// Orders list: tabs Open / Closed / On Hold / Cancelled / All, search box. Same columns as the old portal.
import { html, fmtDate, pill, $, $$, raw, options } from '../ui.js?v=202611161500';
import { overdueBoxHtml } from '../data/task-urgency.js';
import { holdsAgentRole } from '../data/agent-user.js?v=202612210800';
import { runsOrders, isClient, isAgent, isProcessor, isOutside, isClientOnlyUser, localDate, TX_TYPES, STAGES } from '../data/constants.js?v=202612080470';
import { clientHomeFiles, clientHomeCards } from './client-home.js?v=202612180215';
import { filterDeals, sortDeals, DEAL_SORT_DIR } from '../data/task-board.js?v=202612180215';
import { isUnassigned } from '../data/processor-assign.js?v=202611091600';
import { orderMailCount } from '../data/file-email-unread.js?v=202611314520';
import { dealsForActing } from '../data/acting-role.js?v=202612111400';   // MF-114
import { canUseMailBoss } from '../data/mail-boss.js?v=202612222000';   // MF-176

const TABS = [['Open', 'Open'], ['Closed', 'Closed'], ['On Hold', 'On Hold'], ['Cancelled', 'Cancelled'], ['All', 'All Orders']];
// what each tab is called in its heading / count / empty message, so switching tabs visibly changes the page even when a tab is empty
const NOUN = { Open: 'open', Closed: 'closed', 'On Hold': 'on-hold', Cancelled: 'cancelled', All: '' };
const HEAD = { Open: 'Open Orders', Closed: 'Closed Orders', 'On Hold': 'On-Hold Orders', Cancelled: 'Cancelled Orders', All: 'All Orders' };
const SIDE = { 'Client-Buyer': 'Buyer', 'Client-Seller': 'Seller', 'Buyer Agent': 'Buyer Agent', 'Listing Agent': 'Listing Agent' };
// staff: licensee disclosure badge when a party on the order is also their own side's agent
// Matt, Nov 3: sorting moved to the column headers (click = sort, click again = reverse; the lit arrow shows the direction). Replaces the Sort by / Order dropdowns.
const COLS = [['openDate', 'Open Date'], ['closingDate', 'Closing Date'], ['fileNumber', 'File No'], ['role', 'Your Role'], ['address', 'Property Address'], ['tasks', 'Task Pending'], ['txType', 'Transaction Type'], ['status', 'Stage']];
// John, Nov 9: staff see which files still need a Processor (assign one from Edit order details on the file)
// TC-OPENORDERS-1: an outside coordinator on the file through their agent reads 'Transaction Coordinator' (TC-PROFILE-1 label)
const TC_LABEL = 'Transaction Coordinator';
const roleCell = (d) => (d.selfRep || d.myRoleLabel === TC_LABEL ? d.myRoleLabel : SIDE[d.myRole] || '-');
const OPEN_FOR_ME = ['todo', 'in_progress'];   // the same open statuses the mock counts for myOpenTasks
const unassignedBadge = (d) => (isUnassigned(d) ? html` <span class="pill warn" data-unassigned title="No Processor assigned yet">Unassigned</span>` : '');
const partyBadge = (d) => (d.agentParties && d.agentParties.length ? html` <span class="pill warn agent-party" title="${d.agentParties.map((p) => `${p.name}: ${p.label}`).join('; ')}">Agent is a party</span>` : '');

const mailCell = (n) => {
  if (!(n > 0)) return '';
  const label = n === 1 ? '1 unread message' : `${n} unread messages`;
  return html`<span class="bell-cell" data-new-mail="${n}" title="${label}"><img src="assets/img/bell_new.png" alt="New message"><span class="count">${n}</span></span>`;
};

// TC-NEW-TASKS-PAGE-1 (John, Nov 21 2026): Open Tasks (#/orders?view=tasks, its own left-menu item) lists every open task across the
// person's files in this page's table look. Outside users and agents only; anyone else gets Open Orders as before.
export const openTasksFor = (user) => !!user && (isOutside(user.role) || isAgent(user.role));
export async function render({ api, user }) {
  const q = new URLSearchParams((location.hash.split('?')[1]) || ''); const tab = TABS.some((t) => t[0] === q.get('s')) ? q.get('s') : 'Open';
  if (q.get('view') === 'tasks' && openTasksFor(user)) return (await import('./open-tasks.js?v=202612180215')).render({ api, user });
  // MF-176: Mail Boss (#/orders?view=mail). Its own module and its one list read load only when the tab is opened.
  if (q.get('view') === 'mail' && canUseMailBoss(user)) return (await import('./mail-boss.js?v=202612222000')).render({ api, user });
  // The unread counts start with the order list. One open_order_mail read when that function exists.
  // If it fails, keep the portal count already on the deal (mock).
  const mailPromise = api.orderMailUnread ? api.orderMailUnread().catch(() => null) : Promise.resolve(null);
  const showRole = isClient(user.role) || isAgent(user.role) || isOutside(user.role);   // outside users: their role differs per file
  // TC-OPENORDERS-1 (John, Nov 21 2026): the hosted order list has no per-person task count, so for the people who see the
  // Your Role column one my_task_list read runs alongside the list (the mock already counts myOpenTasks). A failed read leaves it blank.
  const minePromise = showRole && api.listMyTasks ? api.listMyTasks({ fileStatus: tab }).catch(() => null) : Promise.resolve(null);
  const deals = dealsForActing(user, await api.listDeals({ status: tab }));   // MF-114: only the files of the chosen user type
  const mailFlags = await mailPromise;
  const myTasks = await minePromise;
  if (myTasks) { const n = new Map(); myTasks.forEach((t) => { const id = t.dealId || (t.deal && t.deal.id); if (id && OPEN_FOR_ME.includes(t.status)) n.set(id, (n.get(id) || 0) + 1); });
    deals.forEach((d) => { if (d.myOpenTasks == null) d.myOpenTasks = n.get(d.id) || 0; }); }
  deals.forEach((d) => { if (!d.stageName) d.stageName = STAGES[Number(d.stage) || 0] || ''; });   // hosted rows carry the stage number only
  const pf = showRole ? '' : (['unassigned', 'assigned'].includes(q.get('p')) ? q.get('p') : ''); const unassigned = deals.filter(isUnassigned).length;   // ?p=unassigned (Work Queue link)
  const ppf = showRole ? '' : (['unassigned', 'assigned'].includes(q.get('pp')) ? q.get('pp') : '');   // FF-117: already on the loaded rows; no extra read
  const rows = deals.map((d) => html`<tr data-deal="${d.id}" data-search="${(d.fileNumber + ' ' + d.address + ' ' + (d.county || '') + ' ' + (d.fileTitle || '') + ' ' + d.transactionType + ' ' + (d.processorName || '')).toLowerCase()}">
    <td class="nowrap">${mailCell(orderMailCount(d, mailFlags))}</td>
    <td>${fmtDate(d.openDate)}</td><td>${fmtDate(d.closingDate)}</td><td>${d.fileNumber}${d.fileTitle ? html` <br><span class="muted small" data-file-title>${d.fileTitle}</span>` : ''}${partyBadge(d)}${showRole ? '' : unassignedBadge(d)}</td>${showRole ? html`<td data-your-role>${roleCell(d)}</td>` : ''}
    <td>${d.street},<br>${d.city}, ${d.state}, ${d.zip}</td>
    <td data-task-pending>${d.myOpenTasks ? html`<span class="action-req">Action Required</span>` : d.openTasks && !showRole ? html`<span class="muted">${d.openTasks} open task(s)</span>` : ''}${d.overdueTasks && !showRole ? html`<br>${raw(overdueBoxHtml(d.overdueTasks + ' overdue'))}` : ''}</td>
    <td>${d.transactionType}</td><td data-stage>${d.stageName}${d.status !== 'Open' ? html`<br>${pill(d.status)}` : ''}<br><a class="view-btn" href="#/deals/${d.id}">View Order</a></td></tr>`);
  const clientHome = isClientOnlyUser(user);   // MF-069: buyers and sellers get a card per file (the table stays on computers)
  const body = html`
    <div class="box-title"><h2 data-tab-title><span class="h-ico"></span>${user.role === 'Transaction Coordinator' && tab === 'Open' ? 'Orders' : HEAD[tab]}</h2>
      ${runsOrders(user) ? html`<a class="m-btn right" href="#/orders/new">+ Place Order</a>` : ''}</div>
    <ul class="nav-tabs">${TABS.map(([k, label]) => html`<li><a class="${k === tab ? 'active' : ''}" href="#/orders?s=${encodeURIComponent(k)}" data-tab="${k}" ${k === tab ? raw('aria-current="page"') : ''}>${label}</a></li>`)}${canUseMailBoss(user) ? html`<li><a href="#/orders?view=mail" data-tab="mail-boss">Mail Boss</a></li>` : ''}</ul>
    ${clientHome ? clientHomeCards(clientHomeFiles(deals, myTasks, localDate())) : ''}
    <div class="${clientHome ? 'ch-table-wrap' : ''}" data-orders-table>
    <div class="table-tools"><span class="muted" data-tab-count>${deals.length} ${NOUN[tab] ? NOUN[tab] + ' ' : ''}order(s)</span><span class="muted" data-filter-count></span></div>
    <form class="filter-bar" id="ofilters">
      <label>Search<input id="osearch" name="q" type="search" placeholder="File no, address, name"></label>
      <label>Closing from<input type="date" name="closingFrom"></label>${holdsAgentRole(user) ? '' : html`<label>Closing to<input type="date" name="closingTo"></label>`}
      <label>${showRole ? 'Your role' : 'Parties'}<select name="role"><option value="">Any</option>${showRole ? options(Object.keys(SIDE), '', (r) => SIDE[r]) : html`<option value="agent-party">Agent is a party</option>`}</select></label>
      ${holdsAgentRole(user) ? '' : html`<label>Type<select name="txType"><option value="">Any</option>${options(TX_TYPES, '')}</select></label>`}
      ${showRole ? '' : html`<label>Processor<select name="processor" data-processor-filter><option value="">Any</option><option value="unassigned" ${pf === 'unassigned' ? raw('selected') : ''}>Unassigned (${unassigned})</option><option value="assigned" ${pf === 'assigned' ? raw('selected') : ''}>Assigned</option></select></label>`}
      ${showRole ? '' : html`<label>Preprocessor<select name="preprocessor" data-preprocessor-filter><option value="">Any</option><option value="unassigned" ${ppf === 'unassigned' ? raw('selected') : ''}>Unassigned</option><option value="assigned" ${ppf === 'assigned' ? raw('selected') : ''}>Assigned</option></select></label>`}
      <label>Overdue tasks<select name="overdue"><option value="">Any</option><option value="on">Has overdue tasks</option></select></label>
      <label>Closing date<select name="noClosing"><option value="">Any</option><option value="on">Not set yet</option></select></label></form>
    <table class="tbl striped" id="otable"><thead><tr><th></th>${COLS.filter(([k]) => showRole || k !== 'role').map(([k, label]) => html`<th data-sort="${k}" ${k === 'openDate' ? raw('aria-sort="descending"') : ''}><button type="button" class="th-sort" title="Sort by ${label}">${label} <span class="sort-arrows" aria-hidden="true"><span class="up">&#9650;</span><span class="dn ${k === 'openDate' ? 'on' : ''}">&#9660;</span></span></button></th>`)}</tr></thead>
    <tbody>${rows.length ? [...rows, html`<tr data-nomatch hidden><td colspan="9" class="muted center">No ${NOUN[tab] ? NOUN[tab] + ' ' : ''}orders match your search.</td></tr>`] : html`<tr data-empty><td colspan="9" class="muted center">No ${NOUN[tab] ? NOUN[tab] + ' ' : ''}orders.</td></tr>`}</tbody></table></div>`;
  return { title: 'Orders', crumbs: [['Your Orders']], body, mount(root) {
    // Speed (Dec 8 2026): a Processor or Admin on Orders is often about to press + Place Order. Once the list has drawn, the people list that page opens with is read
    // in the background (one start per 90 seconds), so the click finds it ready.
    // Round nine: started as soon as the list has painted (it was 800 ms after). The Test Bot clicks about 1 s after a reload, which on TEST is before the
    // 800 ms mark, so the click read the directory and the staff logins itself (about 0.35 s in a row). Orders' own reads have all answered by then.
    if (runsOrders(user) && api.readPlaceOrderPeopleEarly) { const startPeople = () => { try { const p = api.readPlaceOrderPeopleEarly(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* the page reads it itself */ } };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(startPeople, 0)); else setTimeout(startPeople, 0); }
    // Matt, Nov 2: filters + sort run in the browser on the orders already loaded for this tab (task-board.js filterDeals / sortDeals)
    const form = $('#ofilters', root); const tbody = $('tbody', root); let sort = 'openDate'; let dir = 'desc';
    const marks = () => $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === sort; if (on) th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
      $('.up', th).classList.toggle('on', on && dir === 'asc'); $('.dn', th).classList.toggle('on', on && dir === 'desc'); });
    const apply = () => { const f = new FormData(form); const flt = { q: f.get('q'), closingFrom: f.get('closingFrom'), closingTo: f.get('closingTo'), role: f.get('role'), txType: f.get('txType'),
        overdue: f.get('overdue') === 'on', noClosing: f.get('noClosing') === 'on', processor: f.get('processor') || '', preprocessor: f.get('preprocessor') || '' };
      const vis = new Set(filterDeals(deals, flt).map((d) => d.id)); const none = $('[data-nomatch]', root);
      sortDeals(deals, sort, dir).forEach((d) => { const tr = $(`tr[data-deal="${d.id}"]`, tbody); if (tr) { tbody.insertBefore(tr, none); tr.hidden = !vis.has(d.id); } });
      if (none) none.hidden = vis.size > 0 || !deals.length;
      const fc = $('[data-filter-count]', root); fc.textContent = vis.size === deals.length ? '' : `${vis.size} shown`; };
    form.addEventListener('submit', (e) => e.preventDefault()); form.addEventListener('input', apply); form.addEventListener('change', apply); if (pf || ppf) apply();
    $$('th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort;
      dir = k === sort ? (dir === 'asc' ? 'desc' : 'asc') : (DEAL_SORT_DIR[k] || 'asc'); sort = k; marks(); apply(); }));
  } };
}
