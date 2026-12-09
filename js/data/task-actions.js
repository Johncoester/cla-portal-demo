/* Hosted task rows do not carry mine / canFill / canTick. These helpers add them
 * from the signed-in profile. They do not add tasks, do not return another person's
 * answers, and do not treat Demo view-only as a missing task. */
import { runsOrders, viewOnly, maskAccount } from './constants.js?v=202612080470';
import { fieldsForRole, maskedFields, withAccountHolderAddress } from './templates.js?v=202612080700';

export const HOSTED_TASK_COLUMNS = 'id, deal_id, title, description, assigned_role, status, due_date, completed_at, completed_by, created_by, created_at, kind, participant_id, owner_profile_id, template_id, template_code, template_version, saved_at, saved_by';

export function camelHosted(o) {
  return Array.isArray(o) ? o.map(camelHosted) : o && typeof o === 'object'
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camelHosted(v)])) : o;
}

const TC_AGENT_ROLE = { 'Buyer Agent TC': 'Buyer Agent', 'Listing Agent TC': 'Listing Agent' };

export function shapeListedTask(t, user, opts = {}) {
  if (!t) return t;
  const owner = t.ownerProfileId || t.ownerId || null;
  const roles = (user && (user.roles || [user.role])) || [];
  // Hosted buyers and sellers are Outside user on the account. Client-Buyer is only their role on this file.
  const fileRoles = Array.isArray(opts.fileRoles) ? opts.fileRoles : [];
  const held = new Set([...roles, ...fileRoles].filter(Boolean));
  const mineIds = opts.myParticipantIds || [];
  const ownsCopy = !!(t.participantId && mineIds.includes(t.participantId) && (!owner || owner === user.id));
  const ownMine = !!(user && (owner === user.id || ownsCopy || (!t.participantId && held.has(t.assignedRole))));
  // TC-VIS-1 (John, Nov 20-21): a transaction coordinator on the file sees and works their agent's tasks, open and closed.
  // The database only returns the agent's tasks on the coordinator's side, so the side check here is enough.
  const actsFor = new Set(fileRoles.map((r) => TC_AGENT_ROLE[r]).filter(Boolean));
  const forAgent = !!(user && !ownMine && owner !== user.id && actsFor.has(t.assignedRole));
  const mine = ownMine || forAgent;
  const manager = !!(user && (runsOrders(user) || user.role === 'Transaction Coordinator'));
  const kind = t.kind || (t.templateId ? 'form' : 'simple');
  const readOnly = viewOnly(user);
  const open = t.status !== 'cancelled' && t.status !== 'done';
  const clientTask = t.assignedRole === 'Client-Buyer' || t.assignedRole === 'Client-Seller';
  // V-4: an agent on the file is not the client the task belongs to. Staff and that client can mark it complete.
  const canComplete = !clientTask || manager || mine;
  const canFill = !readOnly && kind === 'form' && t.status !== 'cancelled' && (mine || manager);
  const canTick = !readOnly && kind === 'simple' && t.status !== 'cancelled' && canComplete && (manager || mine) && ['todo', 'in_progress', 'done'].includes(t.status);
  return {
    ...t,
    kind,
    mine,
    forAgent,
    canFill,
    canComplete,
    canTick,
    actionable: canFill || canTick || ((kind === 'sign' || kind === 'agent') && !readOnly && (mine || manager)),
    notYours: !mine && !manager && open,
  };
}

export function taskOpenHref(t) {
  if (!t || !t.dealId || !t.id || t.notYours) return '';
  if (t.kind === 'form' && !t.canFill) return '';
  if (t.kind === 'form' || t.kind === 'sign' || t.kind === 'agent') return `#/deals/${t.dealId}/tasks/${t.id}`;
  return '';
}

export function pendingMine(tasks, statuses = ['todo', 'in_progress', 'blocked']) {
  const seen = new Set();
  return (tasks || []).filter((t) => {
    if (!t || !t.mine || !statuses.includes(t.status) || seen.has(t.id)) return false;
    seen.add(t.id); return true;
  });
}

// Speed (Dec 8 2026, round three): the file's people (deal_contacts) are asked for by the Tasks tab, by the task page's "mine" check and by the task
// read that starts with the page. One read is shared for a few seconds instead of each asking again. It is kept only for the same person in the same
// state (`scope`, built by the data layer from the signed-in person, View-as and the write count) and is dropped on any write or sign-out.
const CONTACTS_TTL_MS = 4000;
let contactsMemo = new Map();
export function dropDealContacts() { contactsMemo = new Map(); }
export function dealContactsRead(sb, dealId, scope = '') {
  const key = String(dealId);
  const hit = contactsMemo.get(key);
  if (scope && hit && hit.sb === sb && hit.scope === scope && Date.now() - hit.at < CONTACTS_TTL_MS) return hit.p;
  const p = Promise.resolve().then(() => sb.rpc('deal_contacts', { p_deal: dealId }));
  if (scope) {
    const entry = { sb, scope, at: Date.now(), p };
    contactsMemo.set(key, entry);
    const forget = () => { if (contactsMemo.get(key) === entry) contactsMemo.delete(key); };
    p.then((r) => { if (!r || r.error) forget(); }, forget);   // a failed read is never kept
  }
  return p;
}

export function viewerFromContacts(res, user) {
  const empty = { participantIds: [], roles: [] };
  if (!res || res.error || !Array.isArray(res.data) || !user || !user.id) return empty;
  const mine = res.data.filter((r) => r && r.profile_id === user.id);
  return {
    participantIds: mine.filter((r) => r.participant_id).map((r) => r.participant_id),
    roles: [...new Set(mine.map((r) => r.role).filter(Boolean))],
  };
}

export async function viewerOnFile(sb, dealId, user, scope = '') {
  const empty = { participantIds: [], roles: [] };
  if (!sb || typeof sb.rpc !== 'function' || !dealId || !user || !user.id) return empty;
  try { return viewerFromContacts(await dealContactsRead(sb, dealId, scope), user); }
  catch (e) { return empty; }
}

export async function viewerParticipantIds(sb, dealId, user) {
  return (await viewerOnFile(sb, dealId, user)).participantIds;
}

export function mapHostedTaskList(rawRows, user, disabledCodes = [], opts = {}) {
  const off = new Set(disabledCodes || []);
  return (rawRows || []).map((raw) => {
    const t = camelHosted(raw) || {};
    delete t.formData;
    const shaped = shapeListedTask({ ...t, switchedOff: !!(t.templateCode && off.has(t.templateCode)) }, user, opts);
    shaped.href = taskOpenHref(shaped);
    return shaped;
  });
}

function maySeeAnswers(t, user) {
  return !!(t.mine || (user && (runsOrders(user) || user.role === 'Transaction Coordinator')));
}

export function assembleHostedTask(rawRow, user, { template = null, formRpc = null, myParticipantIds = [], fileRoles = [] } = {}) {
  const t = mapHostedTaskList([rawRow], user, [], { myParticipantIds, fileRoles })[0];
  if (template && template.id) {
    t.template = { id: template.id, code: template.code, version: template.version, title: template.title };
    t.fields = withAccountHolderAddress(fieldsForRole(template.fields || [], t.assignedRole), template.code);
  } else t.fields = t.fields || [];
  if (t.kind === 'form') {
    if (!maySeeAnswers(t, user)) {
      t.formData = {}; t.formHidden = true; t.formError = false; t.canFill = false;
    } else if (!formRpc || formRpc.error) {
      t.formData = {}; t.formError = true; t.formHidden = false; t.canFill = false;
    } else {
      const data = { ...(formRpc.data || {}) };
      const masked = maskedFields(template);
      if (user && user.role === 'Transaction Coordinator' && !runsOrders(user) && masked.length) {
        masked.forEach((k) => { if (data[k]) data[k] = maskAccount(data[k]); });
        t.maskedAnswers = true; t.canFill = false;
      }
      t.formData = data; t.formHidden = false; t.formError = false;
    }
  }
  t.href = taskOpenHref(t);
  return t;
}

export async function fetchHostedTaskRows(sb, dealId) {
  const res = await sb.from('tasks').select(HOSTED_TASK_COLUMNS).eq('deal_id', dealId).order('created_at');
  if (res.error) throw new Error(res.error.message);
  const rows = res.data || [];
  let off = [];
  if (rows.some((t) => t.template_code)) {
    const sw = await sb.from('task_template_switches').select('code').eq('enabled', false);
    if (sw.error) throw new Error(sw.error.message);
    off = (sw.data || []).map((r) => r.code);
  }
  return { rows, off };
}

export async function fetchHostedTaskList(sb, dealId, user) {
  const got = await fetchHostedTaskRows(sb, dealId);
  const onFile = await viewerOnFile(sb, dealId, user);
  return mapHostedTaskList(got.rows, user, got.off, { myParticipantIds: onFile.participantIds, fileRoles: onFile.roles });
}

/* Phase one of a task read: everything that needs only the task id (no signed-in person). The task row first; then the file's people, the template
 * and the saved answers together. `onHead` gets the task row as soon as it arrives, so the data layer can start the reads a task of that kind needs
 * (Agent fees, the agent's note) at once. The data layer starts this when a task route is chosen, before the page asks for the task. */
export async function readHostedTaskParts(sb, id, { onHead = null, scope = '', hint = null } = {}) {
  // Round nine: when the file's task list is already held (the person came from the Tasks tab), that row has the same columns, so the file's people,
  // the template and the saved answers start together with the fresh task read instead of after it (two round trips in a row became one).
  // The fresh row still decides: if its template, kind or file differ from the held row, those reads are started again for the fresh row.
  const rowP = Promise.resolve().then(() => sb.from('tasks').select(HOSTED_TASK_COLUMNS).eq('id', id).single());
  const second = (h, dealId) => {
    const kind = h.kind || (h.templateId ? 'form' : 'simple');
    const run = (fn) => { const p = Promise.resolve().then(fn); p.catch(() => {}); return p; };
    return {
      key: [dealId || '', h.templateId || '', kind].join('|'),
      contacts: typeof sb.rpc === 'function' && dealId ? dealContactsRead(sb, dealId, scope).catch(() => null) : null,
      tp: h.templateId ? run(() => sb.from('task_templates').select('id, code, version, title, fields').eq('id', h.templateId).maybeSingle()) : null,
      form: kind === 'form' ? run(() => sb.rpc('get_task_form', { p_task: id })) : null,
    };
  };
  let early = null;
  if (hint) {
    let held = null;
    try { held = await Promise.race([Promise.resolve(hint).catch(() => null), new Promise((r) => setTimeout(() => r(null), 0))]); } catch (e) { held = null; }
    const row = held && Array.isArray(held.rows) ? held.rows.find((r) => r && r.id === id) : null;
    if (row) { const h = camelHosted(row) || {}; if (onHead) { try { onHead(h); } catch (e) { /* a hint only */ } } early = second(h, row.deal_id); }
  }
  const res = await rowP;
  if (res.error) throw new Error(res.error.message);
  const head = camelHosted(res.data) || {};
  const fresh = [res.data.deal_id || '', head.templateId || '', head.kind || (head.templateId ? 'form' : 'simple')].join('|');
  let parts = early && early.key === fresh ? early : null;
  if (!parts) { if (onHead) { try { onHead(head); } catch (e) { /* a hint only */ } } parts = second(head, res.data.deal_id); }
  const [contacts, tp, formRpc0] = await Promise.all([parts.contacts, parts.tp, parts.form]);
  return { row: res.data, head, contacts, tp, formRpc0 };
}

export async function fetchHostedTask(sb, id, user, parts = null) {
  const { row, contacts, tp, formRpc0 } = parts || await readHostedTaskParts(sb, id);
  const onFile = viewerFromContacts(contacts, user);
  const res = { data: row };
  const preview = mapHostedTaskList([res.data], user, [], { myParticipantIds: onFile.participantIds, fileRoles: onFile.roles })[0];
  let template = null;
  if (preview.templateId) {
    if (tp.error) throw new Error(tp.error.message);
    template = tp.data || null;
  }
  // The list shows tasks.template_version. The detail needs the field definitions. If row security hides
  // task_templates, get_task_template still returns them for a task this person can already open.
  if (preview.kind === 'form' && (!template || !Array.isArray(template.fields) || !template.fields.length) && sb.rpc) {
    const rpc = await sb.rpc('get_task_template', { p_task: id });
    if (rpc && !rpc.error && rpc.data && rpc.data.id) template = rpc.data;
  }
  const formRpc = preview.kind === 'form' ? formRpc0 : null;
  return assembleHostedTask(res.data, user, { template, formRpc, myParticipantIds: onFile.participantIds, fileRoles: onFile.roles });
}
