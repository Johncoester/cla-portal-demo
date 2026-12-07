/* crm-bulk.js : mass actions on the rows currently shown. Nothing is deleted. Email is a draft only.
 * Each write still goes through the existing record method, so a refused row is reported and the rest continue. */
import { ACCOUNT_KINDS, LEAD_SOURCES, OPP_STAGES, ROLES_IN_COMPANY } from './crm.js?v=202612022100';
import { US_STATES } from './constants.js?v=202611302300';
import { activeOptions, defaultSettings } from './crm-config.js?v=202612022100';
export const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];
export const DEFAULT_PAGE_SIZE = 100;
export const BULK_PAGE_SIZE = DEFAULT_PAGE_SIZE;

export function normalizePageSize(value) {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.includes(n) ? n : DEFAULT_PAGE_SIZE;
}

export const pageSizeKey = (userId, module) => `cla-portal-new:crm-pagesize:v1:${userId || 'anon'}:${module}`;

export function loadPageSize(storage, userId, module) {
  try {
    const raw = storage && storage.getItem(pageSizeKey(userId, module));
    if (raw == null || raw === '') return DEFAULT_PAGE_SIZE;
    return normalizePageSize(raw);
  } catch (e) { return DEFAULT_PAGE_SIZE; }
}

export function savePageSize(storage, userId, module, size) {
  const n = normalizePageSize(size);
  try { if (storage) storage.setItem(pageSizeKey(userId, module), String(n)); } catch (e) { /* private mode: this visit only */ }
  return n;
}

const text = (key, label) => ({ key, label, type: 'text' });
const num = (key, label) => ({ key, label, type: 'number' });
const date = (key, label) => ({ key, label, type: 'date' });
const pick = (key, label, options) => ({ key, label, type: 'picklist', options });
const choice = (cfg, key) => activeOptions(cfg || defaultSettings(), key).map((o) => ({ value: o.value, label: o.label }));
const NOTES = { key: 'notes', label: 'Notes', type: 'text', append: true };
const PERSON = [
  text('firstName', 'First name'), text('lastName', 'Last name'), text('company', 'Company'),
  text('phone', 'Phone'), text('mobile', 'Mobile'), text('title', 'Title'),
  pick('roleInCompany', 'Role in company', ROLES_IN_COMPANY), text('assistant', 'Assistant'), text('asstPhone', 'Assistant phone'),
  text('licenseNo', 'License number'), num('agentSplit', 'Agent split'), num('salesVolumeLastYear', 'Sales volume last year'),
  num('dealsClosedLastYear', 'Deals closed last year'), text('street', 'Street'), text('city', 'City'),
  pick('state', 'State', US_STATES), text('zip', 'ZIP'), text('county', 'County'),
];
export const BULK_FIELDS = {
  lead: [NOTES, pick('relationshipStatus', 'Relationship status', choice(null, 'leadRelationshipStatus')), pick('leadSource', 'Lead source', LEAD_SOURCES), ...PERSON, { key: 'ownerId', label: 'Lead Owner', type: 'owner' }],
  contact: [NOTES, pick('relationshipStatus', 'Relationship status', choice(null, 'relationshipStatus')), ...PERSON, { key: 'ownerId', label: 'Client Owner', type: 'owner' }],
  account: [NOTES, text('name', 'Company name'), pick('kind', 'Company type', ACCOUNT_KINDS.map(([, label]) => label).length ? ACCOUNT_KINDS.map(([value, label]) => value) : []), text('phone', 'Phone'), text('website', 'Website'), text('city', 'City'), pick('state', 'State', US_STATES), { key: 'ownerId', label: 'Company Owner', type: 'owner' }],
  opportunity: [NOTES, text('name', 'Name'), pick('stage', 'Stage', OPP_STAGES), num('estVolume', 'Estimated volume'), date('expectedClose', 'Expected close')],
  deal: [NOTES, text('lenderName', 'Lender')],
};
// Company type options are [code, label]. Rebuild that entry so the value saved is the code.
BULK_FIELDS.account[2] = pick('kind', 'Company type', ACCOUNT_KINDS.map(([value]) => value));

/* Leads and clients each use their own configured list. Retired options are left off. */
export function bulkFieldsFor(module, cfg) {
  const rows = (BULK_FIELDS[module] || []).map((f) => ({ ...f, options: f.options ? f.options.slice() : f.options }));
  const use = (key, listKey) => {
    const i = rows.findIndex((f) => f.key === key);
    if (i >= 0) rows[i] = pick(key, rows[i].label, choice(cfg, listKey));
  };
  if (module === 'lead' || module === 'contact') {
    use('relationshipStatus', module === 'lead' ? 'leadRelationshipStatus' : 'relationshipStatus');
    use('roleInCompany', 'roleInCompany');
    use('leadSource', 'leadSource');
  }
  return rows;
}
const optionValue = (o) => (o && typeof o === 'object' ? String(o.value) : String(o));

export const BULK_TASK_ENTITIES = ['lead', 'contact', 'account', 'opportunity', 'deal'];
export const EMAIL_DRAFT_ENTITIES = ['lead', 'contact', 'account', 'deal'];

export function pageOf(rows, page, size = BULK_PAGE_SIZE) {
  const list = rows || [];
  const pages = Math.max(1, Math.ceil(list.length / size));
  const n = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = (n - 1) * size;
  return { page: n, pages, rows: list.slice(start, start + size), start, total: list.length };
}

export function selectPage(selected, pageRows, on) {
  const next = new Set(selected || []);
  (pageRows || []).forEach((r) => { if (on) next.add(r.id); else next.delete(r.id); });
  return next;
}

export function selectionState(selected, pageRows) {
  const ids = (pageRows || []).map((r) => r.id);
  const on = ids.filter((id) => selected && selected.has(id));
  return { count: selected ? selected.size : 0, pageCount: ids.length, pageOn: on.length, allOnPage: ids.length > 0 && on.length === ids.length, someOnPage: on.length > 0 && on.length < ids.length };
}

export function planRelatedEmails(module, people) {
  const rows = people || [];
  const skipped = [];
  const ready = [];
  rows.forEach((r) => {
    const email = String(r.email || '').trim().toLowerCase();
    if (module === 'opportunity') {
      if (r.contactId && email) ready.push({ id: r.contactId, name: r.name || r.id, email, storeEntity: 'contact', storeId: r.contactId });
      else skipped.push({ id: r.id, name: r.name || r.id, reason: 'This opportunity has no client with an email.' });
      return;
    }
    if (!email) { skipped.push({ id: r.id, name: r.name || r.id, reason: module === 'deal' ? 'No person on this deal has an email you are allowed to use.' : module === 'account' ? 'No client linked to this company has an email you can use.' : 'No email address on this record.' }); return; }
    ready.push({ id: r.id, name: r.name || r.id, email, storeEntity: module, storeId: r.id });
  });
  const plan = dedupeRecipients(ready);
  plan.skipped = [...skipped, ...plan.skipped];
  plan.recipients = plan.recipients.map((r) => { const src = ready.find((z) => z.id === r.id && z.email === r.email) || {}; return { ...r, storeEntity: src.storeEntity || module, storeId: src.storeId || r.id }; });
  return plan;
}

export function dedupeRecipients(rows) {
  const seen = new Map();
  const skipped = [];
  (rows || []).forEach((r) => {
    const email = String(r.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) { skipped.push({ id: r.id, name: r.name || r.id, reason: 'No email address on this record.' }); return; }
    if (seen.has(email)) { skipped.push({ id: r.id, name: r.name || r.id, reason: `Same address as another selected record (${email}). One draft only.` }); return; }
    seen.set(email, { id: r.id, name: r.name || r.id, email });
  });
  return { recipients: [...seen.values()], skipped };
}

export function ownerAllowed(ownerId, owners) {
  return (owners || []).some((o) => o.id === ownerId);
}

/* Mass update appends Notes. One expression on the row already being updated: the old text stays, then a separator, the date and author, and the new text. */
export function noteStamp({ author = '', at = new Date() } = {}) {
  const when = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }).format(at);
  const who = String(author || '').trim() || 'CLA Title';
  return `${when} — ${who}`;
}

export function appendCrmNote(existing, addition, stamp) {
  const next = String(addition == null ? '' : addition).trim();
  if (!next) throw new Error('Enter the new value.');
  const block = `${String(stamp || '').trim()}\n${next}`.trim();
  const prev = String(existing == null ? '' : existing).trim();
  return prev ? `${prev}\n\n---\n${block}` : block;
}

/* Selected Notes never use the list row. The list for Deals has no notes field, so the
 * addition and the ids go to crm_mass_update, which appends the text already stored. */
export async function updateSelectedNotes(api, { module, rows, value } = {}) {
  fieldPatch(module, 'notes', value);
  if (!api || typeof api.crmMassUpdate !== 'function') throw new Error('This list cannot be updated in bulk.');
  const ids = (rows || []).map((r) => r && r.id).filter(Boolean);
  if (!ids.length) throw new Error('Select at least one record on this page.');
  if (ids.length > 100) throw new Error('Select at most one page of records.');
  return api.crmMassUpdate({ module, ids, field: 'notes', value });
}

export function bulkField(module, key, cfg) {
  return bulkFieldsFor(module, cfg).find((f) => f.key === key) || null;
}

export function fieldPatch(module, field, value, cfg) {
  const spec = bulkField(module, field, cfg);
  if (!spec) throw new Error('That field cannot be changed for every selected record.');
  const v = String(value == null ? '' : value).trim();
  if (spec.type === 'picklist') {
    if (!(spec.options || []).map(optionValue).includes(v)) throw new Error('Choose a value from the list.');
  } else if (spec.type === 'number') {
    if (!v || Number.isNaN(Number(v.replace(/[$,\s%]/g, '')))) throw new Error('Enter a number.');
  } else if (spec.type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Enter a date.');
  } else if (spec.key === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error('Enter an email address.');
  } else if (spec.type === 'owner') {
    if (!v) throw new Error('Choose an owner from the list.');
  } else if (!v) throw new Error('Enter the new value.');
  if (field === 'leadSource') return { source: v, leadSource: v };
  if (field === 'relationshipStatus') return { status: v, relationshipStatus: v };
  return { [field]: v };
}

export async function runEach(rows, fn) {
  const ok = []; const failed = [];
  for (const r of rows || []) {
    try { await fn(r); ok.push({ id: r.id, name: r.name || r.id }); }
    catch (e) { failed.push({ id: r.id, name: r.name || r.id, reason: e && e.message ? e.message : 'Could not update this record.' }); }
  }
  return { ok, failed };
}
