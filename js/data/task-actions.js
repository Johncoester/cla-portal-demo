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

export async function viewerOnFile(sb, dealId, user) {
  const empty = { participantIds: [], roles: [] };
  if (!sb || typeof sb.rpc !== 'function' || !dealId || !user || !user.id) return empty;
  try {
    const res = await sb.rpc('deal_contacts', { p_deal: dealId });
    if (!res || res.error || !Array.isArray(res.data)) return empty;
    const mine = res.data.filter((r) => r && r.profile_id === user.id);
    return {
      participantIds: mine.filter((r) => r.participant_id).map((r) => r.participant_id),
      roles: [...new Set(mine.map((r) => r.role).filter(Boolean))],
    };
  } catch (e) { return empty; }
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

export async function fetchHostedTask(sb, id, user) {
  const res = await sb.from('tasks').select(HOSTED_TASK_COLUMNS).eq('id', id).single();
  if (res.error) throw new Error(res.error.message);
  // Speed (Dec 8 2026, round two): the file's people, the template and the saved answers need only the task row, not each other,
  // so they are read together (four requests in a row became two). The kind and the template id are on the row itself.
  const head = camelHosted(res.data) || {};
  const rowKind = head.kind || (head.templateId ? 'form' : 'simple');
  const [onFile, tp, formRpc0] = await Promise.all([
    viewerOnFile(sb, res.data.deal_id, user),
    head.templateId ? sb.from('task_templates').select('id, code, version, title, fields').eq('id', head.templateId).maybeSingle() : null,
    rowKind === 'form' ? sb.rpc('get_task_form', { p_task: id }) : null,
  ]);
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
