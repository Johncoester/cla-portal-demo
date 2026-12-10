// crm-kit.js : shared CRM screen pieces (John, Nov 2): section tabs, list views (search / filters / sort), selects, activities panel, CSV download.
// Function first, minimal styling. Every rule is enforced by the adapter (and RLS in migration 22), not by these screens.
import { html, raw, toText, $, $$, guard, formData, toast, fmtDate, fmtMoney, pill } from '../ui.js?v=202611161500';
import { CONTACT_TYPES, contactTypeLabel, AGENT_TC_TYPE_NOTE } from '../data/constants.js?v=202612080470';
import { crmFilter, crmSort, toCsv, crmReadOnly } from '../data/crm.js?v=202612022100';
import { modOn, modBeta, BETA_LABEL } from '../data/modules.js?v=202612080470';   // module switches: Deals hidden when not Live (beta badge for Admins)
import { columnChooserHtml, columnState, wireColumnChooser } from './crm-columns.js?v=202612080470';
import { beginColumnPrefs, schedulePageSizeSave } from '../data/crm-columns.js?v=202612080470';
import { savedFiltersHtml, wireSavedFilters } from './crm-saved-filters.js?v=202611161500';
import { pageOf, selectionState, selectPage, loadPageSize, normalizePageSize, PAGE_SIZE_OPTIONS } from '../data/crm-bulk.js?v=202612080470';
import { filterFromValues, matchBannerState } from '../data/crm-match.js?v=202612080470';
import { DATE_OPS, DATE_UNITS, matchesDateWindow } from '../data/crm-date-filter.js?v=202611141300';
import { bulkBar, wireBulk } from './crm-bulk.js?v=202612091260';
import { canChangeCrmRecord, CRM_LOCK_NOTE, CRM_READONLY_NOTE } from '../data/crm-visibility.js?v=202612091250';
import { sortServed } from '../data/crm-page-criteria.js?v=202612080770';

// A click on the row (not on a link, button, or checkbox) opens the record. The name link still navigates on its own.
export function wireRowOpen(tb, hrefFor) {
  if (!tb || !tb.addEventListener) return;
  tb.addEventListener('click', (e) => {
    const t = e.target; const el = t && typeof t.closest === 'function' ? t : (t && t.parentElement);
    if (!el || typeof el.closest !== 'function') return;
    if (el.closest('a, button, input, select, textarea, label, summary')) return;
    const tr = el.closest('tr[data-row]'); if (!tr || !tr.dataset || !tr.dataset.row) return;
    const href = hrefFor(tr.dataset.row); if (href) location.hash = href;
  });
}

// Nov 2 (Zoho): Home is the CRM landing page; Contacts are shown as Clients and Accounts as Companies (routes keep their internal names); My follow-ups -> Home tasks
// Janine, Feedback 36 (Nov 20 2026): Tasks, Meetings, and Calls sit with the modules already on this row.
// Existing tabs keep their order. Tasks, Meetings, and Calls are added after Deals: Tasks, then Meetings, then Calls.
// Tasks opens the paged list of every task this person can see. Meetings has no list yet.
export const SECTIONS = [['home', 'Home'], ['leads', 'Leads'], ['contacts', 'Clients'], ['accounts', 'Companies'], ['deals', 'Deals'], ['tasks', 'Tasks'], ['meetings', 'Meetings'], ['calls', 'Calls'], ['pipeline', 'Pipeline'], ['dashboards', 'Dashboards'], ['reports', 'Reports'], ['templates', 'Templates']];   // Nov 3 (b): Deals (the portal's orders), Dashboards (video 9);   // Nov 3: Templates (email templates, every CRM user; Processor read-only)
// Settings tab: Admin / Super admin only (crm.js calls setCrmAdmin on every CRM page load; the adapter refuses everyone else anyway)
let ADMIN = false; export const setCrmAdmin = (v) => { ADMIN = !!v; };
const TAB_MODULE = { deals: 'crm-deals', calls: 'calls' };
const TAB_HREF = { tasks: '#/crm/tasks' };   // paged list; Home stays My Open Tasks
const TAB_SOON = new Set(['meetings']);
const TAB_SOON_CSS = `.nav-tabs .crm-tab-soon { display: block; padding: 9px 14px; font-weight: 600; font-size: var(--fs-sm); color: var(--ink-4); cursor: default; border-bottom: 2px solid transparent; margin-bottom: -1px; border-radius: var(--r-sm) var(--r-sm) 0 0; }
.nav-tabs .crm-tab-soon:hover { color: var(--ink-4); background: transparent; }`;
// Janine, Nov 5: the "+" Create New menu sits in the global header, beside Search CRM. The tab row no longer repeats it.
let ME = null; export const setCrmMe = (me) => { ME = me || null; };
const tabItem = (k, l, cur) => {
  if (TAB_SOON.has(k)) return html`<li><span class="crm-tab-soon" data-crm-tab="${k}" title="Coming soon" aria-disabled="true">${l}</span></li>`;
  const href = TAB_HREF[k] || `#/crm/${k}`;
  const badge = TAB_MODULE[k] && modBeta(TAB_MODULE[k]) ? html` <span class="beta-badge" data-beta-badge="${TAB_MODULE[k]}" title="${BETA_LABEL}">Beta</span>` : '';
  return html`<li><a class="${k === cur ? 'active' : ''}" href="${href}" data-crm-tab="${k}">${l}${badge}</a></li>`;
};
export const tabs = (cur) => html`<div class="crm-tabs-row" data-crm-user="${(ME && ME.id) || ''}"><ul class="nav-tabs" data-crm-tabs>${[...SECTIONS, ...(ADMIN ? [['settings', 'Settings']] : [])].filter(([k]) => !TAB_MODULE[k] || modOn(TAB_MODULE[k])).map(([k, l]) => tabItem(k, l, cur))}</ul></div><style id="crm-tab-soon-css">${raw(TAB_SOON_CSS)}</style>`;
export const head = (title, me, extra = '') => html`<div class="box-title crm-page-head"><h2><span class="h-ico"></span>${title}</h2><div class="crm-head-actions">${extra}</div></div>
  ${me.canEdit ? '' : html`<p class="muted" data-readonly>You can change a record you own. Only the owner or an admin can change any other record.</p>`}`;
// Ids from the database and ids on a saved record can differ only by letter case (uuid text).
// A stored company can also be the company's name while the option value is its id.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function sameLookup(a, b) {
  const x = String(a == null ? '' : a).trim();
  const y = String(b == null ? '' : b).trim();
  if (x === y) return true;
  if (!x || !y) return false;
  return x.toLowerCase() === y.toLowerCase();
}
const plainLabel = (label) => String(label == null ? '' : label).replace(/\s*\([^)]*\)\s*$/, '').trim();
// keepMissing: the record's current id stays selected even when it is not in the loaded list
// (the owner was saved before they were removed from the picker, or the list has not loaded yet).
export const sel = (name, list, cur, blank, extra) => {
  const opt = extra && typeof extra === 'object' ? extra : {};
  const rows = [];
  (list || []).forEach((pair) => { if (pair && pair.length) rows.push([pair[0] == null ? '' : pair[0], pair[1]]); });
  const curStr = String(cur == null ? '' : cur).trim();
  let selected = '';
  if (curStr) {
    const byId = rows.find(([v]) => sameLookup(v, curStr));
    if (byId) selected = String(byId[0]);
    else if (!UUID_RE.test(curStr)) {
      const byLabel = rows.find(([, l]) => sameLookup(l, curStr) || sameLookup(plainLabel(l), curStr));
      if (byLabel) selected = String(byLabel[0]);
    }
    if (!selected && opt.keepMissing !== false) {
      rows.push([curStr, opt.missingLabel || curStr]);
      selected = curStr;
    }
  }
  const original = opt.original != null ? String(opt.original) : selected;
  let marked = false;
  return html`<select name="${name}" data-original="${original}" ${opt.disabled ? raw('disabled') : ''}>${blank != null ? html`<option value="">${blank}</option>` : ''}${rows.map(([v, l]) => {
    const on = !marked && selected !== '' && sameLookup(v, selected);
    if (on) marked = true;
    return html`<option value="${v}" ${on ? raw('selected') : ''}>${l}</option>`;
  })}</select>`;
};
// A select the user did not touch is left out of the save. A blank choice is also left out when the
// record's value is not among the options yet (the list loaded late, or the id never matched).
export function changedFields(form) {
  const now = formData(form);
  const out = {};
  Object.entries(now).forEach(([key, value]) => {
    let el = null;
    try { el = form.querySelector(`[name="${key}"]`); } catch (e) { el = null; }
    if (el && String(el.tagName).toUpperCase() === 'SELECT' && el.hasAttribute('data-original')) {
      const original = el.getAttribute('data-original') || '';
      if (sameLookup(value, original)) return;
      const blank = String(value || '') === '';
      const loaded = [...el.options].some((o) => o.getAttribute('value') && sameLookup(o.getAttribute('value'), original));
      if (blank && original && !loaded) return;
    }
    out[key] = value;
  });
  return out;
}
// The option marked selected is the value that was saved. Do not assign select.value:
// a stand-in DOM clears the mark when that assignment does not stick, and the save would send a blank.
export function syncSelects(form) {
  if (!form || !form.querySelectorAll) return;
  form.querySelectorAll('select').forEach((box) => {
    const marked = [...box.options].find((o) => o.hasAttribute('selected'));
    if (!marked) return;
    [...box.options].forEach((o) => { if (o !== marked) o.removeAttribute('selected'); });
  });
}
export const pairs = (list) => list.map((v) => [v, v]);
export const ctypeSel = (cur, name = 'contactType') => html`${sel(name, CONTACT_TYPES, cur, '(not set)')}<span class="field-hint">${AGENT_TC_TYPE_NOTE}</span>`;
export const ownerSel = (owners, cur, blank = 'Unassigned', name = 'ownerId', missingLabel = '') => {
  const id = cur && typeof cur === 'object' ? (cur.id || '') : cur;
  const label = missingLabel || (cur && typeof cur === 'object' ? `${cur.name || ''}`.trim() : '');
  return sel(name, (owners || []).map((o) => [o.id, `${o.name} (${o.role})`]), id, blank == null ? undefined : blank, { keepMissing: true, missingLabel: label });
};
export const ctype = (c) => contactTypeLabel(c) || html`<span class="muted">&mdash;</span>`;
export const money = (n) => (n == null || n === '' ? '' : fmtMoney(n));
export const dis = (me) => (me.canEdit ? '' : raw('disabled'));

// LIST VIEW. cols: [key, label, (row) => cell, (row) => csv text]. filters: [name, label, [[value, label]], blankLabel]. sorts: [[key, label]].
// csv: file name -> an "Export CSV" button that downloads the rows currently shown (filters + sort), with the columns shown.
// exporter(cols, rows) -> { name, csv }: the adapter builds the file and refuses anyone but an Admin / Super admin (John, Nov 3: Clients, Leads, Companies)
// Janine, Nov 4: bar = the custom-view tabs (crm-views.js viewsBar) shown above the filters; saved = { api, listKey } adds Saved Filters chips
const N_OPS = new Set(['age_in', 'due_in', 'prev_n', 'next_n']);
const ONE_OPS = new Set(['on', 'before', 'after']);
const TWO_OPS = new Set(['between', 'not_between']);
// Same up / down marks as the Deals list. A click sorts that column; a second click reverses it.
const arrows = html`<span class="sort-arrows" aria-hidden="true"><span class="up">&#9650;</span><span class="dn">&#9660;</span></span>`;
const listPrefRows = new Map();
const prefRowKey = (userId, module) => `${userId || ''}:${module}`;
// A login row may already store a sort (the old menu value "field:dir", or sortField / sortDir). Anything else stays on the default.
export function savedListSort(row, allowed) {
  const p = row && row.prefs && typeof row.prefs === 'object' ? row.prefs : row;
  if (!p || typeof p !== 'object') return null;
  let field = ''; let dir = '';
  if (typeof p.sort === 'string') { const i = p.sort.indexOf(':'); field = (i < 0 ? p.sort : p.sort.slice(0, i)).trim(); dir = i < 0 ? 'asc' : p.sort.slice(i + 1).trim(); }
  else if (p.sort && typeof p.sort === 'object') { field = String(p.sort.field || p.sort.key || '').trim(); dir = String(p.sort.dir || ''); }
  else if (p.sortField) { field = String(p.sortField).trim(); dir = String(p.sortDir || ''); }
  else return null;
  if (!field || field.length > 80 || (allowed && !allowed.has(field))) return null;
  return { field, dir: dir === 'desc' ? 'desc' : 'asc' };
}
export function dateOpControl(field, label, cur = {}) {
  const op = cur.op || '';
  return html`<fieldset class="date-op" data-date-field="${field}"><legend>${label}</legend>
    <select name="${field}Op" data-date-op="${field}" aria-label="${label}">${DATE_OPS.map(([k, l]) => html`<option value="${k}" ${k === op ? raw('selected') : ''}>${l}</option>`)}</select>
    <label data-date-n-label="${field}" ${N_OPS.has(op) ? '' : raw('hidden')}>Number<input name="${field}N" data-date-n="${field}" type="number" min="1" step="1" value="${cur.n || ''}"></label>
    <label data-date-unit-label="${field}" ${N_OPS.has(op) ? '' : raw('hidden')}>Unit<select name="${field}Unit" data-date-unit="${field}">${DATE_UNITS.map(([k, l]) => html`<option value="${k}" ${(cur.unit || 'days') === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
    <label data-date-value-label="${field}" ${ONE_OPS.has(op) || TWO_OPS.has(op) ? '' : raw('hidden')}>Date<input name="${field}Value" data-date-value="${field}" type="date" value="${cur.value || ''}"></label>
    <label data-date-value2-label="${field}" ${TWO_OPS.has(op) ? '' : raw('hidden')}>And<input name="${field}Value2" data-date-value2="${field}" type="date" value="${cur.value2 || ''}"></label>
  </fieldset>`;
}
export function wireDateOps(root) {
  const sync = (field) => {
    const opEl = $(`[data-date-op="${field}"]`, root); const op = opEl ? opEl.value : '';
    const set = (name, on) => { const el = $(`[data-date-${name}-label="${field}"]`, root); if (el) el.hidden = !on; };
    set('n', N_OPS.has(op)); set('unit', N_OPS.has(op)); set('value', ONE_OPS.has(op) || TWO_OPS.has(op)); set('value2', TWO_OPS.has(op));
  };
  $$('[data-date-op]', root).forEach((el) => sync(el.getAttribute('data-date-op')));
  root.addEventListener('change', (e) => { const t = e.target; if (t && t.matches && t.matches('[data-date-op]')) sync(t.getAttribute('data-date-op')); });
}
// Last Activity is filled from crm_activities after the list rows are already on screen.
const ACTIVITY_FIELDS = new Set(['lastActivityAt', 'lastActivityBy', 'lastActivityByName']);
export function activityUses(sortKey, values) {
  const v = values || {};
  const sort = ACTIVITY_FIELDS.has(String(sortKey || ''));
  const filter = !!(v.lastActivityAtOp || v.activityFrom || v.activityTo);
  return { sort, filter, any: sort || filter };
}
// Copy the stamp fields onto the rows already painted. The row objects stay put, so a sort that
// does not use Last Activity does not move them.
export function mergeActivityFields(rows, next) {
  if (!Array.isArray(rows) || !Array.isArray(next)) return rows || [];
  const by = new Map();
  next.forEach((r) => { if (r && r.id != null && r.id !== '') by.set(String(r.id), r); });
  rows.forEach((r) => {
    if (!r || r.id == null || !by.has(String(r.id))) return;
    const n = by.get(String(r.id));
    r.lastActivityAt = n.lastActivityAt == null || n.lastActivityAt === '' ? null : n.lastActivityAt;
    r.lastActivityBy = n.lastActivityBy == null || n.lastActivityBy === '' ? null : n.lastActivityBy;
    if (Object.prototype.hasOwnProperty.call(n, 'lastActivityByName')) r.lastActivityByName = n.lastActivityByName || '';
  });
  return rows;
}
// A real list hands back { rows, stamped }. A stand-in that answers every call with the rows
// (or a promise of the rows) is not that shape, so the page paints those rows and does not wait.
export function takeList(opened, fallback) {
  if (opened && opened.rows && typeof opened.rows.then === 'function') {
    const stamped = opened.stamped && typeof opened.stamped.then === 'function' ? opened.stamped : null;
    return { rows: opened.rows, stamped };
  }
  if (opened && typeof opened.then === 'function') return { rows: opened, stamped: null };
  if (Array.isArray(opened)) return { rows: Promise.resolve(opened), stamped: null };
  return { rows: Promise.resolve().then(fallback), stamped: null };
}
const datesForList = (dates, pending) => {
  const list = dates || [];
  if (!pending) return list;
  return list.filter((d) => d && d.field !== 'lastActivityAt' && d.field !== 'lastActivityBy');
};
export function listView({ key, rows, cols, catalog = null, userId = '', filters = [], sorts = [], fields, dflt = {}, sortDefault = 'name:asc', csv = '', exporter = null, bar = '', saved = null, dates = false, bulk = null, headerSort = false, activityPending: activityPendingArg = false, server = null }) {
  const all = catalog && catalog.length ? catalog : cols;
  const known = all.map(([k]) => k);
  const defaults = cols.map(([k]) => k).filter((k) => known.includes(k));
  let visible = columnState(null, userId, key, known, defaults);
  const active = () => visible.map((k) => all.find((c) => c[0] === k)).filter(Boolean);
  const fieldMeta = all.map(([k, l]) => ({ key: k, label: l }));
  const cfType = (k) => (server && server.cfTypes && server.cfTypes[k]) || '';
  const canSort = (k) => !server || sortServed(key, k, { type: cfType(k) });
  const headCell = ([k, l]) => (headerSort && canSort(k) ? html`<th data-col="${k}" data-sort="${k}"><button type="button" class="th-sort" title="Sort by ${l}">${l} ${arrows}</button></th>` : html`<th data-col="${k}">${l}</th>`);
  const headRow = () => html`<tr>${bulk ? html`<th><input type="checkbox" data-bulk-page aria-label="Select all on this page"></th>` : ''}${active().map(headCell)}</tr>`;
  const body = html`${bar}<form class="filter-bar" id="crm-f-${key}" onsubmit="return false">
      <label>Search<input name="q" type="search" placeholder="Name, email, company, county, tag" data-crm-search></label>
      ${filters.map(([name, label, opts, blank]) => html`<label>${label}${sel(name, opts, dflt[name] || '', blank)}</label>`)}
      ${dates ? html`${dateOpControl('createdAt', 'Created Time')}${dateOpControl('modifiedAt', 'Modified Time')}${dateOpControl('lastActivityAt', 'Last Activity Time')}` : ''}
      ${headerSort ? '' : html`<label>Sort<select name="sort">${sorts.flatMap(([k, l]) => [html`<option value="${k}:asc" ${sortDefault === k + ':asc' ? raw('selected') : ''}>${l} &uarr;</option>`, html`<option value="${k}:desc" ${sortDefault === k + ':desc' ? raw('selected') : ''}>${l} &darr;</option>`])}</select></label>`}
      <button type="button" class="ghost" data-crm-reset>Reset</button>
    </form>${saved ? savedFiltersHtml(saved.listKey) : ''}
    ${bulk ? bulkBar(bulk.module) : ''}${bulk ? html`<p class="notice" data-match-banner hidden></p>` : ''}
    <div class="table-tools"><span class="muted" data-count></span> <span data-bulk-pager></span> ${pageSizeControl(loadPageSize(typeof localStorage !== 'undefined' ? localStorage : null, userId, key))}${columnChooserHtml(key, fieldMeta, visible)}${csv ? html` <button class="ghost" type="button" data-list-csv="${key}">Export CSV</button>` : exporter ? html` <span class="muted small" data-csv-admin-only>CSV download: Admins only</span>` : ''}</div>
    <p class="muted small" data-activity-note hidden></p>
    <table class="tbl" id="crm-t-${key}"><thead>${headRow()}</thead><tbody></tbody></table>`;
  let queuedBefore;
  let sendRows = (next) => { queuedBefore = next; };
  function mountPaged(root) {
    const f = $(`#crm-f-${key}`, root); const tb = $(`#crm-t-${key} tbody`, root); const thead = $(`#crm-t-${key} thead`, root);
    let storage = null; try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { storage = null; }
    let pageRows = rows.slice(); let total = Number(server.total) || pageRows.length;
    let selected = new Set(); let page = 1; let pageSize = loadPageSize(storage, userId, key); let allMatching = false; let matchFilter = {};
    const openedSort = String(sortDefault || 'name:asc').split(':');
    let sort = openedSort[0] || 'name'; let dir = openedSort[1] === 'desc' ? 'desc' : 'asc';
    let activityPending = !!activityPendingArg;
    let token = 0;
    const askedSort = () => {
      const v = formData(f);
      const askedKey = headerSort ? sort : String(v.sort || sortDefault).split(':')[0];
      const askedDir = headerSort ? dir : (String(v.sort || sortDefault).split(':')[1] === 'desc' ? 'desc' : 'asc');
      return { v, askedKey, askedDir };
    };
    const paintNote = (v, askedKey) => {
      const note = $('[data-activity-note]', root); const table = $(`#crm-t-${key}`, root);
      if (table) table.setAttribute('data-activity', activityPending ? 'pending' : 'ready');
      if (!note) return;
      if (!activityPending) { note.hidden = true; note.textContent = ''; return; }
      note.hidden = false;
      note.textContent = activityUses(askedKey, v).any ? 'Last Activity is still loading. Sorting and filtering by it will apply when it arrives.' : 'Last Activity is still loading.';
    };
    const paintHead = () => { if (thead) thead.innerHTML = toText(headRow()); if (!headerSort) return;
      $$('th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort; dir = k === sort ? (dir === 'asc' ? 'desc' : 'asc') : 'asc'; sort = k; page = 1; load(); })); };
    const paint = () => {
      const { v, askedKey, askedDir } = askedSort();
      matchFilter = filterFromValues(v);
      if (server.criteria) { matchFilter.criteria = server.criteria; matchFilter.logic = server.logic || 'and'; }
      if (server.cfSearch) matchFilter.cfSearch = server.cfSearch;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      if (page > pages) page = pages;
      const view = { page, pages, rows: pageRows };
      const use = active(); const span = use.length + (bulk ? 1 : 0);
      paintHead();
      tb.innerHTML = toText(pageRows.length ? pageRows.map((r) => html`<tr data-row="${r.id}">${bulk ? html`<td><input type="checkbox" data-bulk-row value="${r.id}" aria-label="Select ${r.name || 'record'}" ${selected.has(r.id) || allMatching ? raw('checked') : ''}></td>` : ''}${use.map(([c, , fn]) => html`<td data-col="${c}">${fn ? fn(r) : r[c] ?? ''}</td>`)}</tr>`) : html`<tr><td colspan="${span}" class="muted">Nothing matches.</td></tr>`);
      if (headerSort) $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === askedKey; if (on) th.setAttribute('aria-sort', askedDir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
        const up = $('.up', th); const dn = $('.dn', th); if (up) up.classList.toggle('on', on && askedDir === 'asc'); if (dn) dn.classList.toggle('on', on && askedDir === 'desc'); });
      paintNote(v, askedKey);
      $('[data-count]', root).textContent = pages > 1 ? `${pageRows.length} on this page, ${total} match` : `${total} shown`;
      const box = $('[data-bulk-page]', root); if (box) { const st = selectionState(selected, pageRows); box.checked = allMatching || st.allOnPage; box.indeterminate = !allMatching && st.someOnPage; }
      const pg = $('[data-bulk-pager]', root); if (pg) pg.innerHTML = toText(pageNav(view));
      const sizeSel = $('[data-page-size]', root); if (sizeSel && String(sizeSel.value) !== String(pageSize)) sizeSel.value = String(pageSize);
      const banner = $('[data-match-banner]', root);
      if (banner) { const st = selectionState(selected, pageRows); const state = matchBannerState({ allOnPage: allMatching || st.allOnPage, pageCount: pageRows.length, matchCount: total, allMatching });
        banner.hidden = !state; banner.innerHTML = toText(state ? (state.mode === 'all' ? html`All ${state.matchCount} matching records are selected. <button type="button" data-clear-matching>Clear selection</button>` : html`All ${state.pageCount} on this page are selected. <button type="button" data-select-all-matching>Select all ${state.matchCount} matching records</button>`) : html``); }
      const barEl = $('[data-bulk-bar]', root); if (barEl) { const n = allMatching ? total : selected.size; barEl.hidden = n === 0; const label = $('[data-bulk-count]', barEl); if (label) label.textContent = allMatching ? `${n} matching records selected` : `${n} selected`; }
    };
    const load = async () => {
      const mine = ++token;
      const { v, askedKey, askedDir } = askedSort();
      matchFilter = filterFromValues(v);
      if (server.criteria) { matchFilter.criteria = server.criteria; matchFilter.logic = server.logic || 'and'; }
      if (server.cfSearch) matchFilter.cfSearch = server.cfSearch;
      try {
        const res = await server.load({ filter: matchFilter, sort: askedKey, dir: askedDir, page, pageSize });
        if (mine !== token || (tb && tb.isConnected === false)) return;
        pageRows = (res.rows || []).map((r) => ({ ...r, modifiedAt: r.modifiedAt || r.createdAt || null }));
        total = Number(res.total) || 0;
        rows.length = 0; pageRows.forEach((r) => rows.push(r));
        activityPending = !!(res.stamped);
        paint();
        if (res.stamped && typeof res.stamped.then === 'function') {
          res.stamped.then((stamped) => { if (mine !== token) return; mergeActivityFields(pageRows, stamped); activityPending = false; paint(); }).catch(() => { if (mine === token) { activityPending = false; paint(); } });
        }
      } catch (err) {
        if (mine !== token) return;
        tb.innerHTML = toText(html`<tr><td class="muted">${err && err.message ? err.message : 'The list did not load. Try again.'}</td></tr>`);
      }
    };
    f.addEventListener('input', (e) => { if (e.target && e.target.name === 'q') { clearTimeout(f._q); f._q = setTimeout(() => { page = 1; selected = new Set(); allMatching = false; load(); }, 200); return; } page = 1; selected = new Set(); allMatching = false; load(); });
    f.addEventListener('change', () => { page = 1; selected = new Set(); allMatching = false; load(); });
    wireDateOps(f);
    const prefsApi = saved && saved.api;
    wireColumnChooser(root, { module: key, userId, fields: fieldMeta, visible, defaults, known, api: prefsApi, onChange: (next) => { visible = next; paint(); } });
    const sizeSel = $('[data-page-size]', root);
    if (sizeSel) sizeSel.addEventListener('change', () => { pageSize = schedulePageSizeSave({ api: prefsApi, storage, userId, module: key, pageSize: sizeSel.value }); page = 1; selected = new Set(); allMatching = false; load(); });
    wireRowOpen(tb, (id) => `#/crm/${key}/${id}`);
    const resetBtn = $('[data-crm-reset]', f); if (resetBtn) resetBtn.addEventListener('click', () => {
      [...f.elements].forEach((el) => { if (!el.name) return; el.value = el.name === 'sort' ? sortDefault : (dflt[el.name] || ''); });
      page = 1; selected = new Set(); allMatching = false; load();
    });
    paint();
    if (bulk) {
      $(`#crm-t-${key}`, root).addEventListener('change', (e) => {
        const el = e.target; if (!el.matches) return;
        if (el.matches('[data-bulk-page]')) { if (!el.checked) allMatching = false; selected = selectPage(selected, pageRows, el.checked); paint(); return; }
        if (!el.matches('[data-bulk-row]')) return; if (el.checked) selected.add(el.value); else { selected.delete(el.value); allMatching = false; } paint();
      });
      wireBulk(root, { ...bulk, getPageRows: () => pageRows.filter((r) => selected.has(r.id)), getMatch: () => ({ all: allMatching, filter: matchFilter, count: total }), clear: () => { selected = new Set(); allMatching = false; paint(); } });
    }
    root.addEventListener('click', (e) => { const t = e.target; if (!(t && t.matches)) return;
      if (t.matches('[data-select-all-matching]')) { allMatching = true; paint(); return; }
      if (t.matches('[data-clear-matching]')) { allMatching = false; selected = new Set(); paint(); return; }
      if (!(t.matches('[data-bulk-prev]') || t.matches('[data-bulk-next]'))) return; if (t.matches('[data-bulk-prev]')) page -= 1; else page += 1; selected = new Set(); allMatching = false; load(); });
    const cb = $(`[data-list-csv="${key}"]`, root); if (cb) cb.addEventListener('click', guard(async () => {
      const { v, askedKey, askedDir } = askedSort();
      const filter = filterFromValues(v);
      if (server.criteria) { filter.criteria = server.criteria; filter.logic = server.logic || 'and'; }
      if (server.cfSearch) filter.cfSearch = server.cfSearch;
      const all = [];
      const batch = 500;
      let offset = 0;
      let full = 1;
      while (offset < full && all.length <= 200000) {
        const res = await server.load({ filter, sort: askedKey, dir: askedDir, page: Math.floor(offset / batch) + 1, pageSize: batch });
        full = Number(res.total) || 0;
        const chunk = res.rows || [];
        if (!chunk.length) break;
        let ready = chunk;
        if (res.stamped && typeof res.stamped.then === 'function') { try { ready = await res.stamped; } catch { ready = chunk; } }
        all.push(...ready);
        offset += chunk.length;
      }
      const text = (c, r) => { const [k, , fn, csvFn] = c; if (csvFn) return csvFn(r); const val = r[k]; if (fn && (val == null || typeof val === 'object')) return toText(fn(r)).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim(); return val; };
      const use = active();
      const out = all.map((r) => Object.fromEntries(use.map((c) => [c[0], text(c, r)])));
      if (exporter) { const r = await exporter(use.map(([k2, l]) => [k2, l]), all.map((row, i) => ({ id: row.id, ...out[i] }))); downloadText(r.name || csv, r.csv); }
      else downloadCsv(csv, use.map(([k2, l]) => [k2, l]), out);
      toast('CSV downloaded');
    }));
    // The full-list mount wires Save filter. The paged list used to return before that, so Clients drew the button and never heard the click.
    if (saved) wireSavedFilters(root, saved.api, saved.listKey, {
      getValues: () => { const v = formData(f); delete v.sort; return v; },
      setValues: (o) => { [...f.elements].forEach((el) => { if (!el.name || el.name === 'sort') return; el.value = o[el.name] != null ? o[el.name] : ''; }); page = 1; selected = new Set(); allMatching = false; load(); },
      count: (o) => { const v = formData(f); delete v.sort; const keys = new Set([...Object.keys(o || {}), ...Object.keys(v)]); const same = [...keys].every((k) => String((o && o[k]) || '') === String(v[k] || '')); return same ? total : '·'; },
    });
    sendRows = (next) => { if (Array.isArray(next)) mergeActivityFields(pageRows, next); activityPending = false; paint(); };
  }
  function mount(root) {
    if (server && typeof server.load === 'function') { mountPaged(root); return; }
    const f = $(`#crm-f-${key}`, root); const tb = $(`#crm-t-${key} tbody`, root); const thead = $(`#crm-t-${key} thead`, root); let shown = rows;
    let storage = null; try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { storage = null; }
    let selected = new Set(); let page = 1; let sig = ''; let pageSize = loadPageSize(storage, userId, key); let allMatching = false; let matchFilter = {};
    const openedSort = String(sortDefault || 'name:asc').split(':');
    let sort = openedSort[0] || 'name'; let dir = openedSort[1] === 'desc' ? 'desc' : 'asc';
    // A list that opens already sorted by Last Activity stays in name order until the stamps arrive.
    let appliedSort = ACTIVITY_FIELDS.has(sort) ? 'name' : sort;
    let appliedDir = ACTIVITY_FIELDS.has(sort) ? 'asc' : dir;
    let activityPending = !!activityPendingArg;
    let markReady = () => {};
    const activityReady = activityPending ? new Promise((resolve) => { markReady = resolve; }) : Promise.resolve();
    const sortAllowed = new Set([...(sorts || []).map(([k]) => k), ...known]);
    const askedSort = () => {
      const v = formData(f);
      const askedKey = headerSort ? sort : String(v.sort || sortDefault).split(':')[0];
      const askedDir = headerSort ? dir : (String(v.sort || sortDefault).split(':')[1] === 'desc' ? 'desc' : 'asc');
      return { v, askedKey, askedDir };
    };
    const paintNote = (v, askedKey) => {
      const note = $('[data-activity-note]', root);
      const table = $(`#crm-t-${key}`, root);
      if (table) table.setAttribute('data-activity', activityPending ? 'pending' : 'ready');
      if (!note) return;
      if (!activityPending) { note.hidden = true; note.textContent = ''; return; }
      note.hidden = false;
      note.textContent = activityUses(askedKey, v).any
        ? 'Last Activity is still loading. Sorting and filtering by it will apply when it arrives.'
        : 'Last Activity is still loading.';
    };
    const patchActivity = () => {
      const use = active().filter(([k]) => ACTIVITY_FIELDS.has(k));
      if (!use.length || !tb) return;
      const by = new Map(rows.map((r) => [String(r && r.id), r]));
      $$('tr[data-row]', tb).forEach((tr) => {
        const row = by.get(tr.getAttribute('data-row'));
        if (!row) return;
        use.forEach(([c, , fn]) => {
          const td = [...tr.querySelectorAll('td[data-col]')].find((cell) => cell.getAttribute('data-col') === c);
          if (td) td.innerHTML = toText(fn ? fn(row) : (row[c] ?? ''));
        });
      });
    };
    const paintBar = () => { const barEl = $('[data-bulk-bar]', root); if (!barEl) return; const n = allMatching ? shown.length : selected.size; barEl.hidden = n === 0; const label = $('[data-bulk-count]', barEl); if (label) label.textContent = allMatching ? `${n} matching records selected` : `${n} selected`; };
    const paintHead = () => { if (thead) thead.innerHTML = toText(headRow()); if (!headerSort) return;
      $$('th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort; dir = k === sort ? (dir === 'asc' ? 'desc' : 'asc') : 'asc'; sort = k; apply(); })); };
    const apply = () => { const { v, askedKey, askedDir } = askedSort();
      const holdSort = activityPending && ACTIVITY_FIELDS.has(askedKey);
      const sortKey = holdSort ? appliedSort : askedKey;
      const sortDir = holdSort ? appliedDir : askedDir;
      if (!holdSort && !ACTIVITY_FIELDS.has(askedKey)) { appliedSort = askedKey; appliedDir = askedDir; }
      const nextSig = JSON.stringify(headerSort ? { ...v, sort: askedKey, dir: askedDir } : v); if (nextSig !== sig) { if (sig) { selected = new Set(); allMatching = false; page = 1; } sig = nextSig; }
      matchFilter = filterFromValues(v);
      const dateRows = datesForList(matchFilter.dates, activityPending);
      matchFilter = { ...matchFilter, dates: dateRows };
      let list = crmSort(crmFilter(rows, v, fields), sortKey, sortDir);
      list = list.filter((r) => dateRows.every((d) => matchesDateWindow(r[d.field], d))); shown = list;
      const view = pageOf(list, page, pageSize); page = view.page;
      const use = active(); const span = use.length + (bulk ? 1 : 0);
      paintHead();
      tb.innerHTML = toText(view.rows.length ? view.rows.map((r) => html`<tr data-row="${r.id}">${bulk ? html`<td><input type="checkbox" data-bulk-row value="${r.id}" aria-label="Select ${r.name || 'record'}" ${selected.has(r.id) ? raw('checked') : ''}></td>` : ''}${use.map(([c, , fn]) => html`<td data-col="${c}">${fn ? fn(r) : r[c] ?? ''}</td>`)}</tr>`) : html`<tr><td colspan="${span}" class="muted">Nothing matches.</td></tr>`);
      if (headerSort) $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === sortKey; if (on) th.setAttribute('aria-sort', sortDir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
        const up = $('.up', th); const dn = $('.dn', th); if (up) up.classList.toggle('on', on && sortDir === 'asc'); if (dn) dn.classList.toggle('on', on && sortDir === 'desc'); });
      paintNote(v, askedKey);
      $('[data-count]', root).textContent = view.pages > 1 ? `${view.rows.length} on this page, ${list.length} of ${rows.length} match` : `${list.length} of ${rows.length} shown`;
      const box = $('[data-bulk-page]', root); if (box) { const st = selectionState(selected, view.rows); box.checked = st.allOnPage; box.indeterminate = st.someOnPage; }
      const pg = $('[data-bulk-pager]', root); if (pg) pg.innerHTML = toText(pageNav(view));
      const sizeSel = $('[data-page-size]', root); if (sizeSel && String(sizeSel.value) !== String(pageSize)) sizeSel.value = String(pageSize);
      const banner = $('[data-match-banner]', root);
      if (banner) { const st = selectionState(selected, view.rows); const state = matchBannerState({ allOnPage: st.allOnPage, pageCount: view.rows.length, matchCount: list.length, allMatching });
        banner.hidden = !state; banner.innerHTML = toText(state ? (state.mode === 'all' ? html`All ${state.matchCount} matching records are selected. <button type="button" data-clear-matching>Clear selection</button>` : html`All ${state.pageCount} on this page are selected. <button type="button" data-select-all-matching>Select all ${state.matchCount} matching records</button>`) : html``); }
      paintBar(); };
    f.addEventListener('input', apply); f.addEventListener('change', apply); wireDateOps(f);
    const prefsApi = saved && saved.api;
    const wiredCols = wireColumnChooser(root, { module: key, userId, fields: fieldMeta, visible, defaults, known, api: prefsApi, onChange: (next) => { visible = next; apply(); } });
    const rowKey = prefRowKey(userId, key);
    const prefsForList = prefsApi && typeof prefsApi.getUserUiPrefs === 'function' ? { getUserUiPrefs: async (module) => { const row = await prefsApi.getUserUiPrefs(module); listPrefRows.set(prefRowKey(userId, module), row || null); return row; } } : prefsApi;
    if (prefsApi && typeof prefsApi.getUserUiPrefs === 'function') {
      const opened = beginColumnPrefs({ api: prefsForList, userId, module: key, known, defaults, local: visible });
      opened.ready.then((order) => {
        let changed = false;
        if (order && order.join('\n') !== visible.join('\n')) { visible = order; if (wiredCols && wiredCols.setOrder) wiredCols.setOrder(order); changed = true; }
        if (headerSort) { const s = savedListSort(listPrefRows.get(rowKey), sortAllowed); if (s && (s.field !== sort || s.dir !== dir)) { sort = s.field; dir = s.dir; changed = true; } }
        if (changed) apply();
      }).catch(() => {});
      if (opened.pageSizeReady) opened.pageSizeReady.then((n) => { if (!n || n === pageSize) return; pageSize = n; apply(); }).catch(() => {});
    }
    const sizeSel = $('[data-page-size]', root);
    if (sizeSel) sizeSel.addEventListener('change', () => { pageSize = schedulePageSizeSave({ api: prefsApi, storage, userId, module: key, pageSize: sizeSel.value }); page = 1; apply(); });
    wireRowOpen(tb, (id) => `#/crm/${key}/${id}`);
    const resetBtn = $('[data-crm-reset]', f); if (resetBtn) resetBtn.addEventListener('click', () => {
      [...f.elements].forEach((el) => { if (!el.name) return; el.value = el.name === 'sort' ? sortDefault : (dflt[el.name] || ''); });
      apply();
    });
    const finish = (next) => {
      if (tb && tb.isConnected === false) { activityPending = false; markReady(); return; }
      if (Array.isArray(next)) mergeActivityFields(rows, next);
      const { v, askedKey } = askedSort();
      const needsApply = activityUses(askedKey, v).any;
      activityPending = false;
      if (needsApply) apply();
      else { patchActivity(); paintNote(v, askedKey); }
      markReady();
    };
    sendRows = (next) => finish(next);
    apply();
    if (queuedBefore !== undefined) { const waiting = queuedBefore; queuedBefore = undefined; finish(waiting); }
    if (bulk) {
      $(`#crm-t-${key}`, root).addEventListener('change', (e) => {
        const el = e.target; if (!el.matches) return;
        if (el.matches('[data-bulk-page]')) { if (!el.checked) allMatching = false; selected = selectPage(selected, pageOf(shown, page, pageSize).rows, el.checked); apply(); return; }
        if (!el.matches('[data-bulk-row]')) return; if (el.checked) selected.add(el.value); else selected.delete(el.value);
        const box = $('[data-bulk-page]', root); const st = selectionState(selected, pageOf(shown, page, pageSize).rows); if (box) { box.checked = st.allOnPage; box.indeterminate = st.someOnPage; } paintBar();
      });
      wireBulk(root, { ...bulk, getPageRows: () => pageOf(shown, page, pageSize).rows.filter((r) => selected.has(r.id)), getMatch: () => ({ all: allMatching, filter: matchFilter, count: shown.length }), clear: () => { selected = new Set(); allMatching = false; apply(); } });
    }
    root.addEventListener('click', (e) => { const t = e.target; if (!(t && t.matches)) return;
      if (t.matches('[data-select-all-matching]')) { allMatching = true; apply(); return; }
      if (t.matches('[data-clear-matching]')) { allMatching = false; selected = new Set(); apply(); return; }
      if (!(t.matches('[data-bulk-prev]') || t.matches('[data-bulk-next]'))) return; if (t.matches('[data-bulk-prev]')) page -= 1; else page += 1; selected = new Set(); allMatching = false; apply(); });
    if (saved) wireSavedFilters(root, saved.api, saved.listKey, { getValues: () => { const v = formData(f); delete v.sort; return v; },
      setValues: (o) => { [...f.elements].forEach((el) => { if (!el.name || el.name === 'sort') return; el.value = o[el.name] != null ? o[el.name] : ''; }); apply(); },
      count: (o) => crmFilter(rows, o, fields).length });
    const cb = $(`[data-list-csv="${key}"]`, root); if (cb) cb.addEventListener('click', guard(async () => {
      const { v, askedKey } = askedSort();
      const showsActivity = active().some(([k]) => ACTIVITY_FIELDS.has(k));
      if (activityPending && (showsActivity || activityUses(askedKey, v).any)) await activityReady;
      const text = (c, r) => { const [k, , fn, csvFn] = c; if (csvFn) return csvFn(r); const v = r[k]; if (fn && (v == null || typeof v === 'object')) return toText(fn(r)).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim(); return v; };
      const use = active();
      const out = shown.map((r) => Object.fromEntries(use.map((c) => [c[0], text(c, r)])));
      if (exporter) { const r = await exporter(use.map(([k2, l]) => [k2, l]), shown.map((row, i) => ({ id: row.id, ...out[i] }))); downloadText(r.name || csv, r.csv); }
      else downloadCsv(csv, use.map(([k2, l]) => [k2, l]), out);
      toast('CSV downloaded'); }));
  }
  return { body, mount, updateRows: (next) => sendRows(next) };
}

// orders linked to a contact / account (from the portal), with totals
export function ordersCard(orders, totals, showPeople = false) {
  return html`<div class="card" data-crm-orders><h3>Orders in the portal</h3>
    <p data-order-totals><strong>${totals.orders}</strong> order(s): ${totals.open} open, ${totals.closed} closed${totals.cancelled ? `, ${totals.cancelled} cancelled` : ''}. Volume (purchase price, not cancelled): <strong>${fmtMoney(totals.volume)}</strong></p>
    <table class="tbl"><thead><tr><th>File</th><th>Address</th><th>${showPeople ? 'People and roles' : 'Role on the file'}</th><th>Open date</th><th>Status</th><th>Purchase price</th></tr></thead>
    <tbody>${orders.length ? orders.map((o) => html`<tr data-order="${o.dealId}"><td>${o.canOpen ? html`<a href="#/deals/${o.dealId}">${o.fileNumber}</a>` : o.fileNumber}</td><td>${o.address}</td>
      <td data-order-role>${showPeople ? o.people.join('; ') : o.roles.join(', ')}</td><td>${fmtDate(o.openDate)}</td><td>${o.status}</td><td>${money(o.purchasePrice)}</td></tr>`) : html`<tr><td colspan="6" class="muted">No orders yet.</td></tr>`}</tbody></table>
    <p class="muted small">File links open only for orders you can already see in the portal.</p></div>`;
}
export function downloadText(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function downloadCsv(name, cols, rows) {
  const blob = new Blob([toCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function pageSizeControl(size) {
  const n = normalizePageSize(size);
  return html`<label>Records per page<select data-page-size aria-label="Records per page">${PAGE_SIZE_OPTIONS.map((s) => html`<option value="${s}" ${s === n ? raw('selected') : ''}>${s}</option>`)}</select></label>`;
}
export function pageNav(view) {
  if (!view || view.pages <= 1) return html``;
  return html`<button type="button" class="ghost" data-bulk-prev ${view.page <= 1 ? raw('disabled') : ''}>Previous</button> Page ${view.page} of ${view.pages} <button type="button" class="ghost" data-bulk-next ${view.page >= view.pages ? raw('disabled') : ''}>Next</button>`;
}
export const archiveBtn = (me, entity, id, archived) => (me.canEdit ? html`<button class="ghost" data-archive="${entity}:${id}:${archived ? '0' : '1'}">${archived ? 'Restore from archive' : 'Archive'}</button>` : '');
const greyBtn = (label, attr) => html`<button class="ghost" type="button" disabled ${attr} style="opacity:.45">${label}</button>`;
export function editControl(me, record, dataAttr) {
  if (canChangeCrmRecord(me, record)) return html`<button class="ghost" ${raw(dataAttr)}>Edit</button>`;
  return greyBtn('Edit', raw('data-locked-edit'));
}
export function archiveControl(me, record, entity, id, archived) {
  if (canChangeCrmRecord(me, record)) return archiveBtn({ ...me, canEdit: true }, entity, id, archived);
  return greyBtn(archived ? 'Restore from archive' : 'Archive', raw('data-locked-archive'));
}
export function lockNote(me, record) {
  if (canChangeCrmRecord(me, record)) return '';
  return html`<span class="muted" data-lock-note>${crmReadOnly(me) ? CRM_READONLY_NOTE : CRM_LOCK_NOTE}</span>`;
}
export function wireArchive(root, api, refresh) {
  $$('[data-archive]', root).forEach((b) => b.addEventListener('click', guard(async () => { const [e, id, on] = b.dataset.archive.split(':');
    if (on === '1' && !confirm('Archive this record? It is hidden from lists but never deleted; you can restore it.')) return;
    await api.archiveCrmRecord(e, id, on === '1'); toast(on === '1' ? 'Archived' : 'Restored'); refresh(); })));
}
