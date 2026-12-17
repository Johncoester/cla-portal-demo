// Task grid (Matt, Nov 2; files down the side). Admin and Super admin.
// MF-053 (Matt, Nov 11 notes; confirmed Nov 12 8:47 AM ET and Nov 16 10:45 AM ET, FF-086 item 1):
// File No, Property, Closing Date, then Buyer, Seller, Buyer's Agent, Listing Agent.
// The individual task columns that used to sit to the right are not shown.
// Green check = every live task for that party is done.
// Filled red box = an open task is past its own due date (overdue) (MF-166, replaces MF-078).
// Orange X = an open task's own due date is coming up (due soon).
// Nothing = open and neither color applies. Blank = that party is not on the file.
// MF-057: a buyer or seller task with two or more people stays open until each of them finishes. That result is already in the party mark.
import { html, fmtDate, raw, $, $$ } from '../ui.js?v=202611161500';
import { sortGridFiles } from '../data/task-grid-sort.js?v=202612171040';
import { PARTY_COLUMNS, partyStatusForFile } from '../data/task-grid-parties.js?v=202612171040';
import { isRefi } from '../data/constants.js?v=202612080470';
import { gridSearchIndex, gridMatch } from '../data/task-grid-search.js?v=202612151400';

const FILES = [['Open', 'Open files'], ['On Hold', 'On-hold files'], ['Closed', 'Closed files'], ['All', 'All files']];
const partyProgress = (p) => (p && (p.label || p.remainingLabel))
  ? html`${p.label ? html`<br><span class="muted small" data-party-progress>${p.label}</span>` : ''}${p.remainingLabel ? html`<br><span class="muted small" data-party-remaining>${p.remainingLabel}</span>` : ''}`
  : '';
const partyCell = (p, key, label) => {
  const state = (p && p.state) || 'blank';
  const note = partyProgress(p);
  if (state === 'done') return html`<td class="center" data-party="${key}" data-state="done" title="All ${label} tasks are complete"><span class="ok-text" aria-label="Completed">&#10004;</span>${note}</td>`;
  if (state === 'due-soon') return html`<td class="center" data-party="${key}" data-state="due-soon" title="A ${label} task is due soon (its due date is coming up)"><span class="warn-text" aria-label="Due soon">&#10008;</span>${note}</td>`;
  if (state === 'past-due') return html`<td class="center" data-party="${key}" data-state="past-due" title="A ${label} task is overdue (past its due date)"><span class="overdue-square" role="img" aria-label="Overdue"></span>${note}</td>`;
  if (state === 'open') return html`<td class="center" data-party="${key}" data-state="open" title="${label} tasks are not all done, and none are due soon or overdue">${note}</td>`;
  return html`<td class="center" data-party="${key}" data-state="blank" title="No ${label} on this file">${note}</td>`;
};
const arrows = html`<span class="sort-arrows" aria-hidden="true"><span class="up">&#9650;</span><span class="dn">&#9660;</span></span>`;
const sortTh = (key, label, extra = '') => html`<th data-sort="${key}" class="${extra}"><button type="button" class="th-sort" title="Sort by ${label}">${label} ${arrows}</button></th>`;

export async function render({ api }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || ''); const fs = FILES.some((f) => f[0] === q.get('s')) ? q.get('s') : 'Open';
  const g = await api.getTaskGrid({ fileStatus: fs });
  g.columns.forEach((f) => { f.parties = partyStatusForFile(g.rows, f.id, f.partyRoles); });
  const marks = g.columns.flatMap((f) => PARTY_COLUMNS.map(([key]) => (f.parties[key] && f.parties[key].state) || 'blank'));
  const tally = (s) => marks.filter((x) => x === s).length;
  const head = html`<tr>${sortTh('fileNumber', 'File No')}${sortTh('address', 'Property')}${sortTh('closingDate', 'Closing Date')}${PARTY_COLUMNS.map(([key, label]) => sortTh('party:' + key, label, 'center'))}</tr>`;
  const fileRow = (f) => html`<tr data-file="${f.id}"><th scope="row" class="nowrap"><a href="#/deals/${f.id}/tasks">${f.fileNumber}</a>${isRefi(f) ? html`<br><span class="pill" data-refi-file>Refinance</span>` : ''}</th><td>${f.street}</td>
    <td class="nowrap" data-closing="${f.closingDate || ''}">${f.closingDate ? fmtDate(f.closingDate) : html`<span class="muted">not set</span>`}</td>${PARTY_COLUMNS.map(([key, label]) => partyCell(f.parties[key], key, label))}</tr>`;
  return { title: 'Task grid', crumbs: [['Task Grid']], body: html`
    <div class="page-head" data-task-grid-ready data-file-count="${g.columns.length}"><div><div class="eyebrow">PROCESSOR</div><h2 class="page-title">Task grid</h2>
      <div class="muted">Files down the side. Buyer, Seller, Buyer's Agent and Listing Agent show whether that party's tasks are done. Click a column header to sort (click again to reverse). ${g.columns.length} file(s) &middot; ${tally('done')} done &middot; ${tally('past-due')} overdue &middot; ${tally('due-soon')} due soon &middot; ${tally('open')} still open.</div></div>
      <div><a class="ghost" href="#/tasks">Task list</a></div></div>
    <ul class="nav-tabs">${FILES.map(([k, label]) => html`<li><a class="${k === fs ? 'active' : ''}" href="#/task-grid?s=${encodeURIComponent(k)}" ${k === fs ? raw('aria-current="page"') : ''}>${label}</a></li>`)}</ul>
    <p class="muted small" data-legend>A green check means every task for that party is done. A filled red box means a task is overdue (past its due date). An orange X means a task is due soon (its due date is coming up). An open task that is neither shows nothing. If that party is not on the file, the cell is left blank. A buyer or seller task with two or more people stays open until each of them finishes. <span class="ok-text">&#10004;</span> done &nbsp; <span class="overdue-square" role="img" aria-label="Overdue"></span> overdue &nbsp; <span class="warn-text">&#10008;</span> due soon. Sorting a party column puts overdue first, then due soon, then not yet due, then completed. A blank cell stays last.</p>
    ${g.columns.length ? html`<div class="filter-bar grid-search" data-grid-search-bar><label>Find a file <input type="search" data-grid-search placeholder="File number, address, processor, salesperson, client..." autocomplete="off" aria-describedby="grid-search-count"></label> <span class="muted small" id="grid-search-count" data-grid-search-count aria-live="polite"></span></div>` : ''}
    ${g.columns.length ? html`<div class="grid-scroll"><table class="tbl" data-taskgrid data-orientation="files-down" data-party-columns="${PARTY_COLUMNS.length}"><thead>${head}</thead><tbody>${sortGridFiles(g.columns, g.rows, 'fileNumber', 'asc').map(fileRow)}</tbody></table></div>` : html`<p class="muted" data-grid-empty>No files.</p>`}`,
  mount(root) {
    const tb = $('[data-taskgrid] tbody', root); if (!tb) return; let sort = 'fileNumber'; let dir = 'asc';
    const marks = () => $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === sort; if (on) th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
      $('.up', th).classList.toggle('on', on && dir === 'asc'); $('.dn', th).classList.toggle('on', on && dir === 'desc'); });
    const apply = () => { sortGridFiles(g.columns, g.rows, sort, dir).forEach((f) => { const tr = $(`tr[data-file="${f.id}"]`, tb); if (tr) tb.appendChild(tr); }); marks(); };
    $$('th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort; dir = k === sort ? (dir === 'asc' ? 'desc' : 'asc') : 'asc'; sort = k; apply(); }));
    marks();
    // MF-158: the search box. Names are read once, on the first letter typed, for the files on screen; then every key filters the rows.
    const box = $('[data-grid-search]', root); const count = $('[data-grid-search-count]', root);
    if (box) {
      let index = gridSearchIndex(g.columns, {}); let names = 'idle';
      const run = () => { const qv = box.value; let shown = 0;
        g.columns.forEach((f) => { const tr = $(`tr[data-file="${f.id}"]`, tb); if (!tr) return; const m = gridMatch(index.get(f.id), qv); tr.hidden = !m.ok; if (m.ok) shown += 1;
          let hint = $('[data-grid-hit]', tr); if (m.hits.length) { if (!hint) { hint = document.createElement('span'); hint.className = 'muted small grid-hit'; hint.setAttribute('data-grid-hit', ''); tr.querySelector('th').append(document.createElement('br'), hint); } hint.textContent = m.hits.join(' · '); } else if (hint) { hint.previousSibling && hint.previousSibling.remove(); hint.remove(); } });
        count.textContent = qv.trim() ? `${shown} of ${g.columns.length} file(s)${names === 'loading' ? ' (loading names...)' : ''}` : ''; };
      box.addEventListener('input', () => {
        if (names === 'idle' && typeof api.getTaskGridSearch === 'function') {
          names = 'loading';
          Promise.resolve(api.getTaskGridSearch(g.columns.map((f) => f.id))).catch(() => ({})).then((people) => { index = gridSearchIndex(g.columns, people); names = 'done'; run(); });
        }
        run(); });
    }
  } };
}
