// crm-more.js : CRM pipeline (Kanban + list) and Reports (John, Nov 2; follow-ups moved to CRM Home tasks). Function only, minimal styling.
import { html, raw, toText, $, $$, guard, formData, toast, fmtDate, fmtMoney, modal, closeModal, pill } from '../ui.js?v=202611161500';
import { localDate } from '../data/constants.js?v=202611302300';
import { OPP_STAGES, RELATIONSHIP_STATUSES, crmSort } from '../data/crm.js?v=202612022100';
import { matchesDateWindow } from '../data/crm-date-filter.js?v=202611141300';
import { pageOf, loadPageSize, selectPage, selectionState } from '../data/crm-bulk.js?v=202612041200';
import { filterFromValues, matchBannerState } from '../data/crm-match.js?v=202612041200';
import { schedulePageSizeSave } from '../data/crm-columns.js?v=202612041200';
import { tabs, head, sel, pairs, ownerSel, ctype, money, downloadCsv, pageSizeControl, pageNav, dateOpControl, wireDateOps, changedFields, syncSelects } from './crm-kit.js?v=202612041300';
import { bulkBar, wireBulk } from './crm-bulk.js?v=202612041200';
import { canChangeCrmRecord, CRM_LOCK_NOTE } from '../data/crm-visibility.js?v=202611247100';
import { optionsOf, defaultOption, activeFields } from '../data/crm-config.js?v=202612022100';
import { optSel, cfInputs, cfValue } from './crm-custom.js?v=202612041300';
import { wireCompose } from './crm-templates.js?v=202612041300';

const crumbs = (label) => [['CRM', '#/crm'], [label]];
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');

// ---------------- PIPELINE: opportunities (referral partners being won) or partners (clients by Relationship Status); board or list ----------------
export async function pipelinePage({ api, me, owners, refresh, go, cfg, openCreate = false }) {
  const p = q(); const board = p.get('board') === 'partners' ? 'partners' : 'opps'; const view = p.get('view') === 'list' ? 'list' : 'board'; const owner = p.get('owner') || '';
  // columns = the configured list in its order (CRM Settings). A retired stage / status keeps its column while records still use it; values no longer in the list get one too.
  let items = board === 'opps' ? await api.listCrmOpportunities() : (await api.listCrmContacts()).map((c) => ({ ...c, stage: c.relationshipStatus || '' }));
  const specOf = (field, legacyFrom, legacyTo) => {
    const op = p.get(field + 'Op') || '';
    if (op) return { op, n: p.get(field + 'N') || '', unit: p.get(field + 'Unit') || 'days', value: p.get(field + 'Value') || '', value2: p.get(field + 'Value2') || '' };
    if (legacyFrom || legacyTo) return { op: 'between', value: legacyFrom || legacyTo, value2: legacyTo || legacyFrom };
    return null;
  };
  const createdSpec = specOf('createdAt', p.get('createdFrom') || '', p.get('createdTo') || '');
  const modifiedSpec = specOf('modifiedAt', p.get('modifiedFrom') || '', p.get('modifiedTo') || '');
  const extraField = board === 'opps' ? 'expectedClose' : 'lastActivityAt';
  const extraSpec = specOf(extraField, p.get('extraFrom') || '', p.get('extraTo') || '');
  items = items.filter((i) => !i.archived && (!owner || (owner === 'none' ? !i.ownerId : i.ownerId === owner))
    && (!createdSpec || matchesDateWindow(i.createdAt, createdSpec)) && (!modifiedSpec || matchesDateWindow(i.modifiedAt, modifiedSpec))
    && (!extraSpec || matchesDateWindow(board === 'opps' ? i.expectedClose : (i.lastContactedOn || i.lastActivityAt), extraSpec)));
  const listKey = board === 'opps' ? 'oppStage' : 'relationshipStatus';
  const used = new Set(items.map((i) => i.stage || ''));
  const stages = [...optionsOf(cfg, listKey).filter((o) => !o.retired || used.has(o.value)).map((o) => [o.value, o.retired ? `${o.label} (retired)` : o.label, o.retired]),
    ...[...used].filter((v) => v && !optionsOf(cfg, listKey).some((o) => o.value === v)).map((v) => [v, v, true]), ...(board === 'opps' ? [] : [['', 'Not set', true]])];
  const contacts = board === 'opps' && me.canEdit ? (await api.listCrmContacts()).filter((c) => !c.archived) : []; const accounts = board === 'opps' && me.canEdit ? (await api.listCrmAccounts()).filter((a) => !a.archived) : [];
  const dateQuery = {};
  ['createdAt', 'modifiedAt', extraField].forEach((field) => ['Op', 'N', 'Unit', 'Value', 'Value2'].forEach((suffix) => { const v = p.get(field + suffix); if (v) dateQuery[field + suffix] = v; }));
  const url = (o) => { const n = new URLSearchParams({ board, view, owner, ...dateQuery, ...o }); [...n.keys()].forEach((k) => { if (!n.get(k)) n.delete(k); }); return '#/crm/pipeline?' + n; };
  const mover = (i) => (canChangeCrmRecord(me, i) ? html`<label class="small">Move to <select data-move="${i.id}">${stages.filter(([v, , ret]) => (v && !ret) || v === (i.stage || '')).map(([v, l]) => html`<option value="${v}" ${v === (i.stage || '') ? raw('selected') : ''}>${l}</option>`)}</select></label>` : html`<span class="muted small" data-lock-note>${CRM_LOCK_NOTE}</span>`);
  const cfs = board === 'opps' ? activeFields(cfg, 'opportunity') : [];
  const sub = (i) => (board === 'opps' ? html`${i.accountName || ''}${i.contactName ? html`${i.accountName ? ' · ' : ''}${i.contactName}` : ''}${i.estVolume ? html`<br>Est. ${fmtMoney(i.estVolume)}/yr` : ''}${i.expectedClose ? html` · by ${fmtDate(i.expectedClose)}` : ''}${cfs.filter((f) => (i.custom || {})[f.id] != null && (i.custom || {})[f.id] !== '').map((f) => html`<br><span data-cf-val="${f.id}">${f.label}: ${cfValue(f, i.custom[f.id])}</span>`)}`
    : html`${ctype(i.contactType)}${i.accountName ? html` · ${i.accountName}` : ''}<br>${i.orders} order(s), ${money(i.volume)}`);
  const title = (i) => (board === 'opps' ? html`<strong>${i.name}</strong>` : html`<a href="#/crm/contacts/${i.id}"><strong>${i.name}</strong></a>`);
  const total = (list) => (board === 'opps' ? fmtMoney(list.reduce((n, i) => n + (Number(i.estVolume) || 0), 0)) : `${list.reduce((n, i) => n + i.orders, 0)} orders`);
  const boardHtml = html`<div class="kanban" data-board="${board}">${stages.map(([v, l]) => { const list = crmSort(items.filter((i) => (i.stage || '') === v), 'name');
    return html`<section class="kanban-col" data-stage="${v}"><h4>${l} <span class="muted small">(${list.length} · ${total(list)})</span></h4>
      ${list.map((i) => html`<div class="kanban-card" data-card="${i.id}">${title(i)}<div class="small">${sub(i)}</div><div class="muted small">${i.ownerName || 'Unassigned'}</div>${mover(i)}${board === 'opps' && canChangeCrmRecord(me, i) ? html` <button type="button" class="ghost small" data-edit-opp="${i.id}">Edit</button>` : ''}${board === 'opps' ? html` <button type="button" class="ghost small" data-compose-btn="opportunity:${i.id}" title="Compose email from template">Email</button>` : ''}</div>`)}</section>`; })}</div>`;
  const pipeModule = board === 'opps' ? 'opportunities' : 'pipeline-partners';
  const canPick = board === 'opps';
  const listHtml = html`${canPick ? bulkBar('opportunity') : ''}${canPick ? html`<p class="notice" data-match-banner hidden></p>` : ''}
    <div class="table-tools"><span class="muted" data-count></span> <span data-bulk-pager></span> ${pageSizeControl(loadPageSize(typeof localStorage !== 'undefined' ? localStorage : null, me.id, pipeModule))}</div>
    <table class="tbl" data-pipeline-list><thead><tr>${canPick ? html`<th><input type="checkbox" data-bulk-page aria-label="Select all on this page"></th>` : ''}<th>${board === 'opps' ? 'Opportunity' : 'Partner'}</th><th>Details</th><th>Owner</th><th>Stage</th></tr></thead><tbody data-pipe-rows></tbody></table>`;
  const body = html`${head('CRM: Pipeline', me)}${tabs('pipeline')}
    <div class="filter-bar"><span>Board: <a class="${board === 'opps' ? 'active-link' : ''}" href="${url({ board: 'opps' })}" data-board-link="opps">Opportunities</a> · <a class="${board === 'partners' ? 'active-link' : ''}" href="${url({ board: 'partners' })}" data-board-link="partners">Referral partners (clients by Relationship Status)</a></span>
      <span>View: <a href="${url({ view: 'board' })}" data-view-link="board">Board</a> · <a href="${url({ view: 'list' })}" data-view-link="list">List</a></span>
      <label>Owner<select data-pipe-owner><option value="">Any owner</option><option value="none" ${owner === 'none' ? raw('selected') : ''}>Unassigned</option>${owners.map((o) => html`<option value="${o.id}" ${o.id === owner ? raw('selected') : ''}>${o.name}</option>`)}</select></label>
      ${dateOpControl('createdAt', 'Created Time', createdSpec || {})}
      ${dateOpControl('modifiedAt', 'Modified Time', modifiedSpec || {})}
      ${dateOpControl(extraField, board === 'opps' ? 'Expected close' : 'Last contacted', extraSpec || {})}</div>
    ${view === 'board' ? boardHtml : listHtml}`;
  return { title: 'CRM Pipeline', crumbs: crumbs('Pipeline'), body, mount(root) { wireCompose(root, api, me, refresh);
    if (view === 'list') {
      let storage = null; try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { storage = null; }
      let page = 1; let pageSize = loadPageSize(storage, me.id, pipeModule); let selected = new Set(); let allMatching = false; let pageRows = [];
      const pipeFilter = { ownerId: owner, dates: [createdSpec && { ...createdSpec, field: 'createdAt' }, modifiedSpec && { ...modifiedSpec, field: 'modifiedAt' }, extraSpec && { ...extraSpec, field: extraField }].filter(Boolean) };
      const paint = () => {
        const sorted = crmSort(items, 'name'); const pg = pageOf(sorted, page, pageSize); page = pg.page; pageRows = pg.rows;
        const tb = $('[data-pipe-rows]', root); const span = canPick ? 5 : 4;
        if (tb) tb.innerHTML = toText(pg.rows.length ? pg.rows.map((i) => html`<tr data-card="${i.id}" data-row="${i.id}">${canPick ? html`<td><input type="checkbox" data-bulk-row value="${i.id}" aria-label="Select ${i.name || 'record'}" ${selected.has(i.id) ? raw('checked') : ''}></td>` : ''}<td>${title(i)}</td><td class="small">${sub(i)}</td><td>${i.ownerName || 'Unassigned'}</td><td>${mover(i)}${board === 'opps' && canChangeCrmRecord(me, i) ? html` <button type="button" class="ghost small" data-edit-opp="${i.id}">Edit</button>` : ''}</td></tr>`) : html`<tr><td colspan="${span}" class="muted">Nothing matches.</td></tr>`);
        const count = $('[data-count]', root); if (count) count.textContent = pg.pages > 1 ? `${pg.rows.length} on this page, ${pg.total} shown` : `${pg.total} shown`;
        const nav = $('[data-bulk-pager]', root); if (nav) nav.innerHTML = toText(pageNav(pg));
        const box = $('[data-bulk-page]', root); if (box) { const st = selectionState(selected, pg.rows); box.checked = st.allOnPage; box.indeterminate = st.someOnPage; }
        const banner = $('[data-match-banner]', root); if (banner) { const st = selectionState(selected, pg.rows); const state = matchBannerState({ allOnPage: st.allOnPage, pageCount: pg.rows.length, matchCount: pg.total, allMatching }); banner.hidden = !state; banner.innerHTML = toText(state ? (state.mode === 'all' ? html`All ${state.matchCount} matching records are selected. <button type="button" data-clear-matching>Clear selection</button>` : html`All ${state.pageCount} on this page are selected. <button type="button" data-select-all-matching>Select all ${state.matchCount} matching records</button>`) : html``); }
        const barEl = $('[data-bulk-bar]', root); if (barEl) { const n = allMatching ? pg.total : selected.size; barEl.hidden = n === 0; const label = $('[data-bulk-count]', barEl); if (label) label.textContent = allMatching ? `${n} matching records selected` : `${n} selected`; }
      };
      const sizeSel = $('[data-page-size]', root);
      if (sizeSel) sizeSel.addEventListener('change', () => { pageSize = schedulePageSizeSave({ api, storage, userId: me.id, module: pipeModule, pageSize: sizeSel.value }); page = 1; paint(); });
      root.addEventListener('click', (e) => { const t = e.target; if (!(t && t.matches)) return;
        if (t.matches('[data-select-all-matching]')) { allMatching = true; paint(); return; }
        if (t.matches('[data-clear-matching]')) { allMatching = false; selected = new Set(); paint(); return; }
        if (!(t.matches('[data-bulk-prev]') || t.matches('[data-bulk-next]'))) return; if (t.matches('[data-bulk-prev]')) page -= 1; else page += 1; selected = new Set(); allMatching = false; paint(); });
      if (canPick) {
        root.addEventListener('change', (e) => { const el = e.target; if (!(el && el.matches)) return;
          if (el.matches('[data-bulk-page]')) { if (!el.checked) allMatching = false; selected = selectPage(selected, pageRows, el.checked); paint(); }
          else if (el.matches('[data-bulk-row]')) { if (el.checked) selected.add(el.value); else { selected.delete(el.value); allMatching = false; } paint(); } });
        wireBulk(root, { module: 'opportunity', api, me, owners, getPageRows: () => pageRows.filter((r) => selected.has(r.id)), getMatch: () => ({ all: allMatching, filter: pipeFilter, count: items.length }), clear: () => { selected = new Set(); allMatching = false; paint(); }, refresh });
      }
      paint();
    }
    $('[data-pipe-owner]', root).addEventListener('change', (e) => { location.hash = url({ owner: e.target.value }); });
    wireDateOps(root);
    root.addEventListener('change', (e) => {
      const t = e.target; if (!(t && t.closest && t.closest('[data-date-field]'))) return;
      const grab = (field) => ({ [`${field}Op`]: ($(`[name="${field}Op"]`, root) || {}).value || '', [`${field}N`]: ($(`[name="${field}N"]`, root) || {}).value || '', [`${field}Unit`]: ($(`[name="${field}Unit"]`, root) || {}).value || '', [`${field}Value`]: ($(`[name="${field}Value"]`, root) || {}).value || '', [`${field}Value2`]: ($(`[name="${field}Value2"]`, root) || {}).value || '' });
      location.hash = url({ ...grab('createdAt'), ...grab('modifiedAt'), ...grab(extraField) });
    });
    root.addEventListener('change', (e) => { const s = e.target; if (!(s && s.matches && s.matches('[data-move]'))) return;
      guard(async () => {
        if (board === 'opps') await api.moveCrmOpportunity(s.dataset.move, s.value); else await api.updateCrmContact(s.dataset.move, { relationshipStatus: s.value });
        toast('Moved to ' + (stages.find(([v]) => v === s.value) || [, 'Not set'])[1]); refresh();
      })(); });
    const openOpp = (opp) => {
      const editing = !!(opp && opp.id);
      const v = opp || {};
      const ownerNow = editing ? (v.ownerId || '') : (me.isAdmin ? '' : me.id);
      const m = modal(editing ? 'Edit opportunity' : 'New opportunity', html`<form id="opp-form" class="form-grid" data-opp-edit="${editing ? v.id : ''}"><label class="span2">Name *<input name="name" required maxlength="160" value="${v.name || ''}" placeholder="e.g. Harbor Realty: monthly referrals"></label>
        <label>Client${sel('contactId', contacts.map((c) => [c.id, c.name]), editing ? (v.contactId || '') : '', '(none)', { keepMissing: true, missingLabel: v.contactName || '' })}</label><label>Company${sel('accountId', accounts.map((a) => [a.id, a.name]), editing ? (v.accountId || v.accountName || '') : '', '(none)', { keepMissing: true, missingLabel: v.accountName || '' })}</label>
        <label>Stage${optSel(cfg, 'oppStage', 'stage', editing ? (v.stage || '') : defaultOption(cfg, 'oppStage', 'New'), null)}</label><label>Owner${ownerSel(owners, ownerNow, 'Unassigned', 'ownerId', v.ownerName || '')}</label>
        <label>Estimated yearly volume ($)<input name="estVolume" inputmode="decimal" value="${v.estVolume == null ? '' : v.estVolume}"></label><label>Expected close<input name="expectedClose" type="date" value="${v.expectedClose || ''}"></label>
        ${cfInputs(cfg, 'opportunity', 'info', editing ? v : {})}<p class="err-text span2" data-form-err></p>
        <div class="span2"><button class="m-btn" type="submit">${editing ? 'Save' : 'Create opportunity'}</button> <button class="ghost" type="button" data-close>Cancel</button></div></form>`, { wide: true });
      const f = $('#opp-form', m); syncSelects(f);
      f.addEventListener('submit', guard(async (e) => { e.preventDefault(); const er = $('[data-form-err]', m); er.textContent = '';
        try { if (editing) await api.updateCrmOpportunity(v.id, changedFields(f)); else await api.createCrmOpportunity(formData(f)); } catch (err) { er.textContent = err.message; throw err; } closeModal(); toast(editing ? 'Opportunity saved' : 'Opportunity created'); refresh(); }));
    };
    root.addEventListener('click', (e) => {
      const t = e.target; const b = t && t.closest ? t.closest('[data-edit-opp]') : null; if (!b) return;
      const opp = items.find((i) => i.id === b.getAttribute('data-edit-opp')); if (opp) openOpp(opp);
    });
    if (openCreate && me.canEdit && board === 'opps') openOpp(); } };
}

// ---------------- REPORTS (order open-date range) + CSV export ----------------
const ORDER_COLS = (first) => [['name', first], ['orders', 'Orders'], ['open', 'Open'], ['closed', 'Closed'], ['cancelled', 'Cancelled'], ['volume', 'Volume ($)']];
// Report Export (CSV) is Admin / Super admin only (Janine, video 10); the list-view CSVs are unchanged
export async function reportsPage({ api, me }) {
  const p = q(); const from = p.get('from') || ''; const to = p.get('to') || ''; const r = await api.crmReport({ from, to });
  const tables = [
    ['by-realtor', 'Orders and volume by realtor', [['name', 'Realtor'], ['company', 'Company'], ...ORDER_COLS('').slice(1)], r.byRealtor],
    ['by-lender', 'Orders and volume by lender', [['name', 'Lender'], ['company', 'Company'], ...ORDER_COLS('').slice(1)], r.byLender],
    ['by-brokerage', 'Orders and volume by company (brokerage)', ORDER_COLS('Company'), r.byBrokerage],
    ['by-salesperson', 'Orders and volume by salesperson', ORDER_COLS('Salesperson'), r.bySalesperson],
    ['leads-by-source', 'Leads by Lead Source (created in the range)', [['name', 'Lead Source'], ['leads', 'Leads'], ['converted', 'Converted']], r.leadsBySource],
    ['leads-by-status', 'Leads by Relationship Status (created in the range)', [['name', 'Relationship Status'], ['leads', 'Leads'], ['converted', 'Converted']], r.leadsByStatus]];
  const cell = (k, v) => (k === 'volume' ? fmtMoney(v) : v ?? '');
  const body = html`${head('CRM: Reports', me)}${tabs('reports')}
    <form class="filter-bar" id="rep-form"><label>Order open date from<input type="date" name="from" value="${from}"></label><label>to<input type="date" name="to" value="${to}"></label>
      <button class="m-btn" type="submit">Run</button> <a class="ghost" href="#/crm/reports/summary">All dates</a></form>
    <p data-rep-totals>${from || to ? `Orders opened ${from ? 'from ' + fmtDate(from) : ''} ${to ? 'to ' + fmtDate(to) : ''}` : 'All orders'}: <strong>${r.totals.orders}</strong> (${r.totals.open} open, ${r.totals.closed} closed, ${r.totals.cancelled} cancelled), volume <strong>${fmtMoney(r.totals.volume)}</strong>. Leads: ${r.leadCount}.
      <span class="muted small">Orders = the orders you can see in the portal. Volume = purchase price of orders that are not cancelled. An order counts once for each realtor / lender / company / salesperson on it.</span></p>
    ${tables.map(([id, label, cols, rows]) => html`<div class="card" data-report="${id}"><h3>${label} ${me.canConfigure ? html`<button class="ghost right" data-csv="${id}">Export CSV</button>` : ''}</h3>
      <table class="tbl"><thead><tr>${cols.map(([, l]) => html`<th>${l}</th>`)}</tr></thead><tbody>${rows.length ? rows.map((row) => html`<tr>${cols.map(([k]) => html`<td>${cell(k, row[k])}</td>`)}</tr>`) : html`<tr><td colspan="${cols.length}" class="muted">No data in this range.</td></tr>`}</tbody></table></div>`)}`;
  return { title: 'CRM Reports', crumbs: crumbs('Reports'), body, mount(root) {
    $('#rep-form', root).addEventListener('submit', (e) => { e.preventDefault(); const f = formData(e.target); location.hash = '#/crm/reports/summary?' + new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v))); });
    $$('[data-csv]', root).forEach((b) => b.addEventListener('click', () => { const [id, , cols, rows] = tables.find((t) => t[0] === b.dataset.csv);
      downloadCsv(`crm-${id}${from ? '-from-' + from : ''}${to ? '-to-' + to : ''}.csv`, cols, rows); toast('CSV downloaded'); })); } };
}
