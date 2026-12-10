/* crm-deals.js : DEALS in the CRM (Zoho's Deals module) = the portal's orders you can already see. #/crm/deals[/<id>]. The order itself is run
 * in the portal. A deal has the same related lists as a client (Notes, Open Activities, Closed Activities, Emails, Attachments), saved on this deal. Function only. */
import { html, raw, toText, $, $$, fmtDate, formData, modal, closeModal, guard, toast } from '../ui.js?v=202611161500';
import { crmSort } from '../data/crm.js?v=202612022100';
import { DEAL_COLS } from '../data/crm-deal-cols.js?v=202612021200';
import { display, moduleFields, DEAL_STAGES, dealStageOf, statusForDealStage } from '../data/crm-analytics.js?v=202612022100';
import { runsOrders, fmtPhone } from '../data/constants.js?v=202612080470';
import { crmDealName, beginColumnPrefs, schedulePageSizeSave } from '../data/crm-columns.js?v=202612080470';
import { allListCatalogKeys, allListDefaultKeys, allListFirstPaint } from '../data/crm-all-columns.js?v=202612080470';
import { columnChooserHtml, wireColumnChooser } from './crm-columns.js?v=202612080470';
import { tabs, head, money, wireRowOpen, pageSizeControl, pageNav, dateOpControl, wireDateOps, activityUses, mergeActivityFields, takeList } from './crm-kit.js?v=202612091260';
import { matchesDateWindow } from '../data/crm-date-filter.js?v=202611141300';
import { sendEmailBtn, wireSendEmail, emailsCard, wireEmails } from './crm-compose.js?v=202612091240';
import { relatedHtml, wireRelated } from './crm-forms.js?v=202612091260';
import { recordShell, wireShortcuts } from './crm-shortcuts.js?v=202612041400';
import { viewsBar, wireViewsBar } from './crm-views.js?v=202612091260';
import { sortServed } from '../data/crm-page-criteria.js?v=202612080770';
import { savedFiltersHtml, wireSavedFilters } from './crm-saved-filters.js?v=202611161500';
import { DISBURSEMENT_FIELDS } from '../data/crm-disbursement.js?v=202611070139';
import { pageOf, selectionState, selectPage, loadPageSize } from '../data/crm-bulk.js?v=202612080470';
import { filterFromValues, matchBannerState } from '../data/crm-match.js?v=202612080470';
import { applyOrderFields } from '../data/crm-deal-order-fields.js?v=202612021300';
import { bulkBar, wireBulk } from './crm-bulk.js?v=202612091260';

export async function dealsPage(c) { return c.params.id ? dealPage(c) : dealsList(c); }

// Search covers the same text columns the list can show, including the order fields.
const dealHay = (r) => [r.name, r.fileNumber, r.propertyAddress, r.clientName, r.contactName, r.ownerName, r.salesReps, r.sourceText, r.state, r.lenderName, r.loanOfficerName, r.buyerAgentTcName, r.listingAgentTcName, r.processorName].join(' ').toLowerCase();
const fieldRow = (key, label, value) => html`<tr><th>${label}</th><td data-deal-field="${key}">${value ? value : html`<span class="muted">&mdash;</span>`}</td></tr>`;

// John, Nov 3: SORT (click a column header: up / down arrows, click again to reverse), HIDE COLUMNS (Columns chooser, remembered for this login;
// this browser paints first) and FILTERS. Who sees which deals is the adapter's job (and migration 32's): an Admin / Super admin (and the Processor, read-only, and Sales Team)
// see every deal and filter by Deal Owner and Client; a Sales Person sees ONLY their own deals and filters by Source. Everyone can filter by Status
// (Open by default) and Source, search, sort and hide columns.
const arrows = html`<span class="sort-arrows" aria-hidden="true"><span class="up">&#9650;</span><span class="dn">&#9660;</span></span>`;
async function dealsList(c) {
  const { api, me, cfg = {} } = c;
  const canBulk = me.canEdit || me.isAdmin || ['Processor', 'Preprocessor'].includes(me.role);
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const status = q.get('status') || 'Open';
  const source = q.get('source') || '';
  const ownerQ = q.get('owner') || '';
  const clientQ = q.get('client') || '';
  // Filters, the deal rows (with their order fields) and the views bar do not need each other's answers.
  // Owner and client are sent only once we know this person sees every deal. A salesperson who asks for
  // someone else's deals is refused by the database, and those two filters stay blank for them.
  const swallow = (p) => { if (p && typeof p.catch === 'function') p.catch(() => {}); };
  const filtersP = api.listCrmDealFilters();
  swallow(filtersP);
  const viewsP = viewsBar(api, 'deals');
  swallow(viewsP);
  const watchLater = (p) => {
    const box = { state: p ? 'wait' : 'none', value: null, promise: p || null };
    if (p && typeof p.then === 'function') p.then((v) => { if (box.state === 'wait') { box.state = 'ready'; box.value = v; } }, () => { if (box.state === 'wait') box.state = 'fail'; });
    return box;
  };
  const dealPageSize = loadPageSize(typeof localStorage !== 'undefined' ? localStorage : null, me.id, 'deals');
  const missingFn = (e) => /PGRST202|42883|could not find the function|schema cache/i.test(String(e && e.message || e || ''));
  const packOf = (filters, page) => {
    if (api && typeof api.openCrmDealPage === 'function') {
      try { return api.openCrmDealPage(filters, page || { limit: dealPageSize, offset: 0, sort: 'closingDate', dir: 'desc' }); } catch { /* the full list is the fallback */ }
    }
    let early = null;
    try { if (api && typeof api.openCrmDealList === 'function') early = api.openCrmDealList(filters); } catch { early = null; }
    return takeList(early, () => api.listCrmDeals(filters));
  };
  const open = { status, ownerId: '', clientId: '', source };
  const early = (ownerQ || clientQ) ? null : packOf(open);
  const fl = await filtersP; const all = fl.scope === 'all';
  const cur = { status, ownerId: all ? ownerQ : '', clientId: all ? clientQ : '', source };
  const sameOpen = !!(early && cur.status === open.status && cur.ownerId === open.ownerId && cur.clientId === open.clientId && cur.source === open.source);
  let pack = sameOpen ? early : packOf(cur);
  const pageShape = !!(pack && pack.pack && typeof pack.pack.then === 'function');
  const listShape = !!(pack && pack.rows && typeof pack.rows.then === 'function');
  if (!pageShape && !listShape) pack = takeList(null, () => api.listCrmDeals(cur));
  let stamps = watchLater(pack.stamped);
  let rows;
  let paged = false;
  let serverTotal = 0;
  try {
    if (pack.paged && pack.pack) {
      const got = await pack.pack;
      rows = got.rows;
      serverTotal = got.total;
      paged = true;
    } else rows = await pack.rows;
  }
  catch (e) {
    if (!(pack.paged && missingFn(e))) { swallow(viewsP); throw e; }
    let early = null;
    try { if (api && typeof api.openCrmDealList === 'function') early = api.openCrmDealList(cur); } catch { early = null; }
    const again = takeList(early, () => api.listCrmDeals(cur));
    stamps = watchLater(again.stamped);
    rows = await again.rows;
    paged = false;
  }
  if (stamps.state === 'ready') mergeActivityFields(rows, stamps.value);
  const activityPendingStart = stamps.state === 'wait';
  const bar = await viewsP;
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;
  const cell = { actualRevenue: (r) => money(r.actualRevenue), disbursementDate: (r) => fmtDate(r.disbursementDate), name: (r) => html`<a href="${r._link}" data-open="${r.id}">${crmDealName(r)}</a>`, amount: (r) => money(r.amount), loanAmount: (r) => money(r.loanAmount), closingDate: (r) => fmtDate(r.closingDate), openDate: (r) => fmtDate(r.openDate),
    clientName: (r) => (r._clientLink ? html`<a href="${r._clientLink}">${r.clientName}</a>` : r.clientName), sourceText: (r) => r.sourceText || html`<span class="muted">&mdash;</span>`, propertyAddress: (r) => crmDealName(r) };
  const dealFields = moduleFields('deals', cfg);
  const have = new Set(DEAL_COLS.map(([k]) => k));
  const extra = dealFields.filter((f) => !have.has(f.key) && !(f.labelKey && have.has(f.labelKey))).map((f) => [f.key, f.label]);
  const built = [...DEAL_COLS, ...extra];
  const catalog = allListCatalogKeys('deals', cfg).map((k) => built.find((c) => c[0] === k)).filter(Boolean);
  const known = catalog.map(([k]) => k);
  let visible = allListFirstPaint('deals', cfg, storage, me.id || fl.me.id);
  const useCols = () => visible.map((k) => catalog.find((c) => c[0] === k)).filter(Boolean);
  const sel = (name, label, list, value, blank) => html`<label>${label}<select name="${name}" data-deal-filter="${name}" aria-label="${label}">${blank ? html`<option value="">${blank}</option>` : ''}${list.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value) ? raw('selected') : ''}>${l}</option>`)}</select></label>`;
  // Deals have created_at, open_date, and closing_date. Last activity is the latest crm_activities row. There is no modified_at, so Modified Time is not offered here.
  const body = html`${tabs('deals')}${head('Deals', me)}${bar}<p class="muted small">Deals are the portal's orders${all ? '' : ' you are a salesperson on'}. Run the order itself in the portal.
    ${all ? html`<span data-deal-scope="all">You see every deal owner's deals.</span>` : html`<span data-deal-scope="own">You see only your own deals.</span>`}</p>
    <form class="filter-bar" id="deal-filters" onsubmit="return false">
      <label>Search<input name="q" type="search" placeholder="Deal, file number, address, client" data-crm-search></label>
      ${sel('status', 'Status', fl.statuses.map((s) => [s, s === 'All' ? 'All (incl. closed / cancelled)' : s === 'Open' ? 'Open deals' : s]), cur.status)}
      ${all ? sel('owner', 'Deal Owner / salesperson', [...fl.owners.map((o) => [o.id, `${o.name} (${o.role})`]), ['none', '(no salesperson)']], cur.ownerId, 'All deal owners') : ''}
      ${all && api && typeof api.crmDealClientSearch === 'function' && !(fl.clients && fl.clients.length) ? html`<label>Client<input name="clientQ" data-client-search type="search" placeholder="Type a client name" autocomplete="off" aria-label="Client"></label><input type="hidden" name="client" data-deal-filter="client" value="${cur.clientId}"><div data-client-results hidden></div>` : (all ? sel('client', 'Client', (fl.clients || []).map((x) => [x.id, x.name]), cur.clientId, 'All clients') : '')}
      ${sel('source', 'Source (who sent the deal)', [...fl.sources.map((o) => [o.value, o.label]), ['none', '(not set)']], cur.source, 'All sources')}
      ${dateOpControl('createdAt', 'Created Time')}${dateOpControl('lastActivityAt', 'Last Activity Time')}${dateOpControl('openDate', 'Open Date')}${dateOpControl('closingDate', 'Closing Date')}
      <button type="button" class="ghost" data-crm-reset>Reset</button>
    </form>${savedFiltersHtml('deals')}
    ${canBulk ? bulkBar('deal') : ''}${canBulk ? html`<p class="notice" data-match-banner hidden></p>` : ''}
    <div class="table-tools"><span class="muted" data-count></span> <span data-bulk-pager></span> ${pageSizeControl(loadPageSize(storage, me.id || '', 'deals'))} ${columnChooserHtml('deals', catalog.map(([k, l]) => ({ key: k, label: l })), visible)}</div>
    <p class="muted small" data-activity-note hidden></p>
    <table class="tbl" id="crm-t-deals" data-deals-table><thead></thead><tbody></tbody></table>`;
  function mount(root) {
    const f = $('#deal-filters', root); const tb = $('[data-deals-table] tbody', root); let sort = 'closingDate'; let dir = 'desc';
    let appliedSort = sort; let appliedDir = dir; let activityPending = activityPendingStart;
    let selected = new Set(); let page = 1; let sig = ''; let viewRows = []; let allMatching = false; let matchFilter = {}; let matchCount = 0;
    let pageSize = loadPageSize(storage, me.id || '', 'deals');
    // a changed Status / Owner / Client / Source asks the adapter again (it applies the access rule); the URL keeps them so Back / refresh keep the view
    $$('[data-deal-filter]', f).forEach((s) => s.addEventListener('change', () => { const p = new URLSearchParams(); const v = formData(f);
      if (v.status && v.status !== 'Open') p.set('status', v.status); ['owner', 'client', 'source'].forEach((k) => { if (v[k]) p.set(k, v[k]); });
      const qs = p.toString(); location.hash = '#/crm/deals' + (qs ? '?' + qs : ''); }));
    const ACTIVITY_COLS = new Set(['lastActivityAt', 'lastActivityBy', 'lastActivityByName']);
    const cellShown = (k, r) => { const field = dealFields.find((z) => z.key === k); return cell[k] ? cell[k](r) : field ? (display(field, r, cfg) || '') : (r[k] ?? ''); };
    const paintNote = (v) => {
      const note = $('[data-activity-note]', root); const table = $('[data-deals-table]', root);
      if (table) table.setAttribute('data-activity', activityPending ? 'pending' : 'ready');
      if (!note) return;
      if (!activityPending) { note.hidden = true; note.textContent = ''; return; }
      note.hidden = false;
      note.textContent = activityUses(sort, v).any
        ? 'Last Activity is still loading. Sorting and filtering by it will apply when it arrives.'
        : 'Last Activity is still loading.';
    };
    const patchActivity = () => {
      const cols = useCols().filter(([k]) => ACTIVITY_COLS.has(k));
      if (!cols.length || !tb) return;
      const by = new Map(rows.map((r) => [String(r && r.id), r]));
      $$('tr[data-row]', tb).forEach((tr) => {
        const row = by.get(tr.getAttribute('data-row')); if (!row) return;
        cols.forEach(([k]) => {
          const td = [...tr.querySelectorAll('td[data-col]')].find((el) => el.getAttribute('data-col') === k);
          if (td) td.innerHTML = toText(cellShown(k, row));
        });
      });
    };
    const head = () => { const cols = useCols(); $('[data-deals-table] thead', root).innerHTML = toText(html`<tr>${canBulk ? html`<th><input type="checkbox" data-bulk-page aria-label="Select all on this page"></th>` : ''}${cols.map(([k, l]) => (paged && !sortServed('deals', k) ? html`<th data-col="${k}">${l}</th>` : html`<th data-col="${k}" data-sort="${k}"><button type="button" class="th-sort" title="Sort by ${l}">${l} ${arrows}</button></th>`))}</tr>`);
      $$('th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort; dir = k === sort ? (dir === 'asc' ? 'desc' : 'asc') : 'asc'; sort = k; apply(); })); };
    let loadedSig = JSON.stringify({ q: '', dates: [], sort: 'closingDate', dir: 'desc', page: 1, pageSize });
    let fetchToken = 0;
    const paintServer = (list) => {
      viewRows = list; matchCount = serverTotal;
      const pages = Math.max(1, Math.ceil(serverTotal / pageSize) || 1);
      if (page > pages) page = pages;
      const view = { page, pages, rows: list };
      const cols = useCols(); const span = cols.length + (canBulk ? 1 : 0);
      head();
      tb.innerHTML = toText(list.length ? list.map((r) => html`<tr data-row="${r.id}">${canBulk ? html`<td><input type="checkbox" data-bulk-row value="${r.id}" aria-label="Select ${crmDealName(r) || 'deal'}" ${selected.has(r.id) || allMatching ? raw('checked') : ''}></td>` : ''}${cols.map(([k]) => html`<td data-col="${k}">${cellShown(k, r)}</td>`)}</tr>`) : html`<tr><td colspan="${span}" class="muted">Nothing matches.</td></tr>`);
      $('[data-count]', root).textContent = pages > 1 ? `${list.length} on this page, ${serverTotal} match` : `${serverTotal} shown`;
      const box = $('[data-bulk-page]', root); if (box) { const st = selectionState(selected, list); box.checked = allMatching || st.allOnPage; box.indeterminate = !allMatching && st.someOnPage; }
      const pg = $('[data-bulk-pager]', root); if (pg) pg.innerHTML = toText(pageNav(view));
      const sizeSel = $('[data-page-size]', root); if (sizeSel && String(sizeSel.value) !== String(pageSize)) sizeSel.value = String(pageSize);
      const barEl = $('[data-bulk-bar]', root); if (barEl) { const n = allMatching ? serverTotal : selected.size; barEl.hidden = n === 0; const label = $('[data-bulk-count]', barEl); if (label) label.textContent = allMatching ? `${n} matching records selected` : `${n} selected`; }
      const banner = $('[data-match-banner]', root); if (banner) { const st = selectionState(selected, list); const state = matchBannerState({ allOnPage: allMatching || st.allOnPage, pageCount: list.length, matchCount: serverTotal, allMatching }); banner.hidden = !state; banner.innerHTML = toText(state ? (state.mode === 'all' ? html`All ${state.matchCount} matching records are selected. <button type="button" data-clear-matching>Clear selection</button>` : html`All ${state.pageCount} on this page are selected. <button type="button" data-select-all-matching>Select all ${state.matchCount} matching records</button>`) : html``); }
      $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === sort; if (on) th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
        const up = $('.up', th); const dn = $('.dn', th); if (up) up.classList.toggle('on', on && dir === 'asc'); if (dn) dn.classList.toggle('on', on && dir === 'desc'); });
      paintNote(formData(f));
    };
    const applyServer = () => {
      const v = formData(f);
      matchFilter = filterFromValues({ ...v, ownerId: v.owner || '', clientId: v.client || '', source: v.source || '', status: v.status || '' });
      const sig = JSON.stringify({ q: v.q || '', dates: matchFilter.dates || [], sort, dir, page, pageSize });
      if (sig === loadedSig) { paintServer(rows); return; }
      const mine = ++fetchToken;
      loadedSig = sig;
      const opened = api.openCrmDealPage(cur, { q: v.q || '', dates: matchFilter.dates || [], sort, dir, limit: pageSize, offset: (page - 1) * pageSize });
      opened.pack.then((res) => {
        if (mine !== fetchToken) return;
        rows = res.rows || []; serverTotal = Number(res.total) || 0;
        paintServer(rows);
        if (opened.fields && typeof opened.fields.then === 'function') {
          opened.fields.then((extra) => {
            if (mine !== fetchToken) return;
            const by = new Map((extra || []).map((e) => [e.id, e]));
            rows.forEach((r) => applyOrderFields(r, by.get(r.id)));
            paintServer(rows);
          }).catch(() => {});
        }
        if (opened.stamped && typeof opened.stamped.then === 'function') {
          opened.stamped.then((stamped) => {
            if (mine !== fetchToken) return;
            mergeActivityFields(rows, stamped);
            activityPending = false;
            paintServer(rows);
          }).catch(() => {});
        }
      }).catch((err) => { if (mine === fetchToken && tb) tb.innerHTML = toText(html`<tr><td class="muted">${(err && err.message) || 'The list did not load. Try again.'}</td></tr>`); });
    };
    const apply = (opts) => { if (paged) { if (opts && opts.debounce) { clearTimeout(f._dealQ); f._dealQ = setTimeout(() => applyServer(), 200); return; } applyServer(); return; } const words = String(f.q.value || '').toLowerCase().split(/\s+/).filter(Boolean); const v = formData(f);
      const holdSort = activityPending && ACTIVITY_COLS.has(sort);
      const sortKey = holdSort ? appliedSort : sort;
      const sortDir = holdSort ? appliedDir : dir;
      if (!holdSort && !ACTIVITY_COLS.has(sort)) { appliedSort = sort; appliedDir = dir; }
      const nextSig = JSON.stringify({ ...v, sort, dir }); if (nextSig !== sig) { if (sig) { selected = new Set(); allMatching = false; page = 1; } sig = nextSig; }
      matchFilter = filterFromValues({ ...v, ownerId: v.owner || '', clientId: v.client || '', source: v.source || '', status: v.status || '' }); matchCount = 0;
      const dateRows = activityPending ? (matchFilter.dates || []).filter((d) => d && d.field !== 'lastActivityAt' && d.field !== 'lastActivityBy') : (matchFilter.dates || []);
      matchFilter = { ...matchFilter, dates: dateRows };
      const list = crmSort(rows.filter((r) => { const hay = dealHay(r);
        return words.every((w) => hay.includes(w)) && dateRows.every((d) => matchesDateWindow(r[d.field], d)); }), sortKey, sortDir);
      const view = pageOf(list, page, pageSize); page = view.page; viewRows = view.rows; matchCount = list.length;
      const cols = useCols(); const span = cols.length + (canBulk ? 1 : 0);
      head();
      tb.innerHTML = toText(view.rows.length ? view.rows.map((r) => html`<tr data-row="${r.id}">${canBulk ? html`<td><input type="checkbox" data-bulk-row value="${r.id}" aria-label="Select ${crmDealName(r) || 'deal'}" ${selected.has(r.id) ? raw('checked') : ''}></td>` : ''}${cols.map(([k]) => html`<td data-col="${k}">${cellShown(k, r)}</td>`)}</tr>`) : html`<tr><td colspan="${span}" class="muted">Nothing matches.</td></tr>`);
      $('[data-count]', root).textContent = view.pages > 1 ? `${view.rows.length} on this page, ${list.length} of ${rows.length} match` : `${list.length} of ${rows.length} shown`;
      const box = $('[data-bulk-page]', root); if (box) { const st = selectionState(selected, view.rows); box.checked = st.allOnPage; box.indeterminate = st.someOnPage; }
      const pg = $('[data-bulk-pager]', root); if (pg) pg.innerHTML = toText(pageNav(view));
      const sizeSel = $('[data-page-size]', root); if (sizeSel && String(sizeSel.value) !== String(pageSize)) sizeSel.value = String(pageSize);
      const barEl = $('[data-bulk-bar]', root); if (barEl) { const n = allMatching ? list.length : selected.size; barEl.hidden = n === 0; const label = $('[data-bulk-count]', barEl); if (label) label.textContent = allMatching ? `${n} matching records selected` : `${n} selected`; }
      const banner = $('[data-match-banner]', root); if (banner) { const st = selectionState(selected, view.rows); const state = matchBannerState({ allOnPage: st.allOnPage, pageCount: view.rows.length, matchCount: list.length, allMatching }); banner.hidden = !state; banner.innerHTML = toText(state ? (state.mode === 'all' ? html`All ${state.matchCount} matching records are selected. <button type="button" data-clear-matching>Clear selection</button>` : html`All ${state.pageCount} on this page are selected. <button type="button" data-select-all-matching>Select all ${state.matchCount} matching records</button>`) : html``); }
      $$('th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === sortKey; if (on) th.setAttribute('aria-sort', sortDir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
        const up = $('.up', th); const dn = $('.dn', th); if (up) up.classList.toggle('on', on && sortDir === 'asc'); if (dn) dn.classList.toggle('on', on && sortDir === 'desc'); });
      paintNote(v); };
    const fillActivity = (next) => {
      if (tb && tb.isConnected === false) { activityPending = false; return; }
      if (Array.isArray(next)) mergeActivityFields(rows, next);
      const v = formData(f);
      const needsApply = activityUses(sort, v).any;
      activityPending = false;
      if (needsApply) apply();
      else { patchActivity(); paintNote(v); }
    };
    f.q.addEventListener('input', () => apply(paged ? { debounce: true } : undefined)); f.addEventListener('change', () => apply()); wireDateOps(f);
    const clientSearch = $('[data-client-search]', f);
    if (clientSearch && api && typeof api.crmDealClientSearch === 'function') {
      const box = $('[data-client-results]', root);
      const hidden = f.client;
      clientSearch.addEventListener('input', () => {
        clearTimeout(clientSearch._t);
        clientSearch._t = setTimeout(async () => {
          const q = clientSearch.value.trim();
          if (q.length < 1) { if (box) box.hidden = true; return; }
          let hits = [];
          try { hits = await api.crmDealClientSearch(q); } catch (err) { if (box) { box.hidden = false; box.textContent = (err && err.message) || 'The client search did not load. Try again.'; } return; }
          if (!box) return;
          box.hidden = !hits.length;
          box.innerHTML = toText(hits.map((h) => html`<button type="button" class="ghost" data-client-pick="${h.id}">${h.name}</button>`));
        }, 200);
      });
      root.addEventListener('click', (e) => {
        const t = e.target; if (!(t && t.matches && t.matches('[data-client-pick]'))) return;
        if (hidden) hidden.value = t.getAttribute('data-client-pick');
        clientSearch.value = t.textContent.trim();
        if (box) box.hidden = true;
        if (hidden) hidden.dispatchEvent(new Event('change', { bubbles: true }));
      });
      if (cur.clientId) api.crmDealClientSearch(cur.clientId).then((hits) => { const hit = (hits || [])[0]; if (hit) clientSearch.value = hit.name; }).catch(() => {});
    }
    wireRowOpen(tb, (id) => `#/crm/deals/${id}`);
    const reset = $('[data-crm-reset]', f); if (reset) reset.addEventListener('click', () => {
      const bare = (location.hash || '').split('?')[0] === '#/crm/deals' && !(location.hash || '').includes('?');
      if (!bare) { location.hash = '#/crm/deals'; return; }
      f.q.value = ''; $$('[data-date-op]', f).forEach((el) => { el.value = ''; }); $$('[data-date-n],[data-date-value],[data-date-value2]', f).forEach((el) => { el.value = ''; }); wireDateOps(f);
      const st = f.querySelector('[name=status]'); if (st) st.value = 'Open';
      $$('[data-deal-filter]', f).forEach((el) => { if (el.name !== 'status') el.value = ''; });
      apply();
    });
    wireViewsBar(root, api);
    if (q.get('q')) f.q.value = q.get('q');
    // Janine, Nov 4: saved filters = the search box + the drop-downs; the drop-downs ask the adapter again (URL), the search stays on the screen
    wireSavedFilters(root, api, 'deals', { getValues: () => { const v = formData(f); if (v.status === 'Open') delete v.status; return v; },
      setValues: (o) => { const p = new URLSearchParams(); if (o.status && o.status !== 'Open') p.set('status', o.status); ['owner', 'client', 'source'].forEach((k) => { if (o[k]) p.set(k, o[k]); }); if (o.q) p.set('q', o.q);
        const next = '#/crm/deals' + (p.toString() ? '?' + p.toString() : ''); if (location.hash === next) { f.q.value = o.q || ''; apply(); } else location.hash = next; },
      count: (o) => { const same = (o.status || 'Open') === cur.status && (o.owner || '') === cur.ownerId && (o.client || '') === cur.clientId && (o.source || '') === cur.source;
        if (!same) return '·'; const words = String(o.q || '').toLowerCase().split(/\s+/).filter(Boolean); return rows.filter((r) => { const hay = dealHay(r); return words.every((w) => hay.includes(w)); }).length; } });
    const defaults = allListDefaultKeys('deals', cfg);
    const dealUser = me.id || fl.me.id;
    const wiredCols = wireColumnChooser(root, { module: 'deals', userId: dealUser, fields: catalog.map(([k, l]) => ({ key: k, label: l })), visible, defaults, known, storage, api, onChange: (next) => { visible = next; apply(); } });
    if (api && typeof api.getUserUiPrefs === 'function') {
      const opened = beginColumnPrefs({ api, storage, userId: dealUser, module: 'deals', known, defaults, local: visible });
      opened.ready.then((order) => {
        if (!order || order.join('\n') === visible.join('\n')) return;
        visible = order;
        if (wiredCols && wiredCols.setOrder) wiredCols.setOrder(order);
        apply();
      }).catch(() => {});
      if (opened.pageSizeReady) opened.pageSizeReady.then((n) => { if (!n || n === pageSize) return; pageSize = n; apply(); }).catch(() => {});
    }
    const sizeSel = $('[data-page-size]', root);
    if (sizeSel) sizeSel.addEventListener('change', () => { pageSize = schedulePageSizeSave({ api, storage, userId: dealUser, module: 'deals', pageSize: sizeSel.value }); page = 1; apply(); });
    apply();
    if (paged && pack.fields && typeof pack.fields.then === 'function') pack.fields.then((extra) => {
      if (tb && tb.isConnected === false) return;
      const by = new Map((extra || []).map((e) => [e.id, e]));
      rows.forEach((r) => applyOrderFields(r, by.get(r.id)));
      apply();
    }).catch(() => {});
    if (activityPendingStart && stamps.promise) {
      const live = () => root && root.isConnected !== false;
      stamps.promise.then((stamped) => { if (live()) fillActivity(stamped); }).catch(() => { if (live()) fillActivity(null); });
    }
    if (canBulk) {
      $('[data-deals-table]', root).addEventListener('change', (e) => {
        const el = e.target; if (!el.matches) return;
        if (el.matches('[data-bulk-page]')) { if (!el.checked) allMatching = false; selected = selectPage(selected, viewRows, el.checked); apply(); return; }
        if (!el.matches('[data-bulk-row]')) return; if (el.checked) selected.add(el.value); else selected.delete(el.value); apply();
      });
      wireBulk(root, { module: 'deal', api, me, owners: fl.owners || [], assignees: c.owners || [], getPageRows: () => viewRows.filter((r) => selected.has(r.id)), getMatch: () => ({ all: allMatching, filter: matchFilter, count: matchCount }), clear: () => { selected = new Set(); allMatching = false; apply(); }, refresh: c.refresh });
    }
    root.addEventListener('click', (e) => { const t = e.target; if (!(t && t.matches)) return;
      if (t.matches('[data-select-all-matching]')) { allMatching = true; apply(); return; }
      if (t.matches('[data-clear-matching]')) { allMatching = false; selected = new Set(); apply(); return; }
      if (!(t.matches('[data-bulk-prev]') || t.matches('[data-bulk-next]'))) return; if (t.matches('[data-bulk-prev]')) page -= 1; else page += 1; selected = new Set(); allMatching = false; apply(); });
  }
  return { title: 'Deals', crumbs: [['CRM', '#/crm'], ['Deals']], body, mount };
}

function disbView(x) {
  const raw = x && typeof x === 'object' ? x : {}; const src = raw.values && typeof raw.values === 'object' ? raw.values : raw; const out = {};
  DISBURSEMENT_FIELDS.forEach(([k]) => { out[k] = src[k] == null || src[k] === '' ? null : src[k]; });
  return { ...out, canEdit: !!raw.canEdit, updatedAt: raw.updatedAt || null, updatedByName: raw.updatedByName || '', history: Array.isArray(raw.history) ? raw.history : [] };
}
async function loadDisb(api, id) {
  if (!api || typeof api.getCrmDealDisbursement !== 'function') return disbView(null);
  try { return disbView(await api.getCrmDealDisbursement(id)); } catch { return disbView(null); }
}
async function dealPage(c) {
  const { api, me, params, refresh, cfg = null, assignees = [], owners = [] } = c;
  // Disbursement details only need the deal id, so they start with the deal instead of after it.
  const [d, disb] = await Promise.all([api.getCrmDeal(params.id), loadDisb(api, params.id)]);
  if (typeof api.noteCrmRecent === 'function') { try { const p = api.noteCrmRecent('deal', d.id); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* recent items are optional */ } }
  const people = Array.isArray(d.people) ? d.people : []; const emails = Array.isArray(d.emails) ? d.emails : []; const portal = d._portalLink || `#/deals/${d.id}`;
  const row = (l, v) => html`<tr><th>${l}</th><td>${v}</td></tr>`;
  const dealName = crmDealName(d);
  const stageNow = dealStageOf(d.stage || d.status);
  const stageChoices = DEAL_STAGES.some(([v]) => v === stageNow) ? DEAL_STAGES : [...DEAL_STAGES, [stageNow, stageNow]];
  const canSetStage = runsOrders(me) && typeof api.setDealStatus === 'function';
  const stageField = html`<select data-deal-stage aria-label="Stage" ${canSetStage ? '' : raw('disabled')}>${stageChoices.map(([v, l]) => html`<option value="${v}" ${v === stageNow ? raw('selected') : ''}>${l}</option>`)}</select>`;
  const body = html`${tabs('deals')}${head(dealName, me, html`<span data-record-actions>${sendEmailBtn('deal', d.id, me)} <a class="ghost" href="${portal}" data-open-order>Open the order</a></span>`)}
    ${recordShell(html`<div class="card" data-deal-summary><table class="tbl">${row('Deal Name', dealName)}${row('File Number', d.fileNumber)}${row('Property Address', d.propertyAddress || dealName)}${fieldRow('state', 'State', d.state)}${row('Amount', money(d.amount))}${row('Loan Amount', money(d.loanAmount))}
      ${row('Stage', stageField)}${row('Closing Date', fmtDate(d.closingDate))}${row('Open Date', fmtDate(d.openDate))}${row('Deal Owner', d.ownerName)}${row('Sales Reps', d.salesReps)}${row('Transaction Type', d.transactionType)}
      ${fieldRow('lenderName', 'Lender', d.lenderName)}${fieldRow('loanOfficerName', 'Loan Officer', d.loanOfficerName)}${fieldRow('buyerAgentTcName', 'Buyer Agent TC', d.buyerAgentTcName)}${fieldRow('listingAgentTcName', 'Listing Agent TC', d.listingAgentTcName)}${fieldRow('processorName', 'Processor', d.processorName)}</table></div>
    <div class="card" data-deal-people><h3>People on the file</h3><table class="tbl"><thead><tr><th>Role</th><th>Name</th><th>Email</th><th>Phone</th><th>Company</th></tr></thead><tbody>${people.map((p) => html`<tr><td>${p.role}</td><td>${p.link ? html`<a href="${p.link}">${p.name}</a>` : p.name}</td><td>${p.email}</td><td>${fmtPhone(p.phone)}</td><td>${p.company}</td></tr>`)}</tbody></table></div>
    ${disbCard(disb)}
    ${relatedHtml(d, { entity: 'deal', entityId: d.id, me, cfg })}
    ${emailsCard(emails)}`)}`;
  return { title: dealName, crumbs: [['CRM', '#/crm'], ['Deals', '#/crm/deals'], [d.fileNumber]], body, mount(root) {
    wireShortcuts(root);
    wireRelated(root, api, refresh, { entity: 'deal', entityId: d.id, parentName: dealName, me, assignees, owners, crmUsers: owners, cfg, rec: d });
    wireSendEmail(root, api, me, refresh); wireEmails(root, api, emails); wireDisb(root, api, d.id, disb, refresh);
    const stageSel = $('[data-deal-stage]', root);
    if (stageSel && canSetStage) stageSel.addEventListener('change', guard(async () => {
      const next = stageSel.value; const status = statusForDealStage(next);
      if (!status) { stageSel.value = stageNow; throw new Error('Pick Opened, Closed, On Hold, or Canceled.'); }
      try { await api.setDealStatus(d.id, status); } catch (e) { stageSel.value = stageNow; throw new Error('That stage was not saved. Pick Opened, Closed, On Hold, or Canceled, and try again.'); }
      toast('Stage saved'); refresh();
    }));
  } };
}

// Janine, Nov 4 (video "Disbursement Details - Deals"): Zoho's Disbursement Details section. Typed amounts + a date; Admin / Super admin edit; every change logged.
const cents = (v) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const disbVal = (type, v) => (v == null ? html`<span class="muted">&mdash;</span>` : type === 'date' ? fmtDate(v) : cents(v));
function disbCard(x) {
  const half = Math.ceil(DISBURSEMENT_FIELDS.length / 2); const colA = DISBURSEMENT_FIELDS.slice(0, half); const colB = DISBURSEMENT_FIELDS.slice(half);
  const tbl = (list) => html`<table class="tbl">${list.map(([k, l, t]) => html`<tr><th>${l}</th><td data-disb="${k}">${disbVal(t, x[k])}</td></tr>`)}</table>`;
  return html`<div class="card" data-deal-disbursement><div class="deal-card-head"><h3>Disbursement Details</h3>${x.canEdit ? html`<button class="ghost" type="button" data-disb-edit>Edit</button>` : ''}</div>
    <div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:1;min-width:260px">${tbl(colA)}</div><div style="flex:1;min-width:260px">${tbl(colB)}</div></div>
    <p class="muted small">${x.updatedAt ? `Last changed by ${x.updatedByName} on ${fmtDate(String(x.updatedAt).slice(0, 10))}. ` : 'Not entered yet. '}${x.canEdit ? '' : 'Admins and Super admins enter these.'}${x.history && x.history.length ? ` ${x.history.length} change(s) logged.` : ''}</p></div>`;
}
function wireDisb(root, api, dealId, x, refresh) {
  const b = $('[data-disb-edit]', root); if (!b) return;
  b.addEventListener('click', () => {
    const m = modal('Disbursement Details', html`<form data-disb-form class="form-grid">${DISBURSEMENT_FIELDS.map(([k, l, t]) => html`<label>${l}${t === 'date' ? html`<input type="date" name="${k}" value="${x[k] || ''}">` : html`<input type="number" step="0.01" min="0" name="${k}" value="${x[k] == null ? '' : x[k]}" inputmode="decimal">`}</label>`)}
      <p class="span2 muted small">Leave a field empty if it does not apply. Amounts in dollars.</p><div class="span2"><button type="button" class="ghost" data-close>Cancel</button> <button class="m-btn">Save</button></div></form>`, { wide: true });
    $('[data-disb-form]', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); const v = formData(e.target); await api.saveCrmDealDisbursement(dealId, Object.fromEntries(DISBURSEMENT_FIELDS.map(([k]) => [k, v[k] ?? '']))); closeModal(); toast('Disbursement Details saved'); refresh(); }));
  });
}
