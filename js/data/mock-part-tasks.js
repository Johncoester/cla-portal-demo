/* mock adapter: tasks. Templates (versioned definitions) are separate from each participant's task COPY; a copy records templateId + templateVersion.
 * Intake forms: save partial work, validate, mark complete. Reminders are QUEUED in an outbox only and never sent. Tasks are cancelled, never deleted. */
import { validateForm, fieldActive, delegationLocked, AGENT_ROLES, maskedFields, fieldsForRole, fieldsForFile, withAccountHolderAddress, ENTITY_DOCS, entityPrefill, totalCommissionAmount, formatCommissionMoney, moneyAmountOrZero } from './templates.js?v=202612222000';
import { idUploadStoredName } from './id-upload-name.js?v=202612151120';
import { ssnDigits, ssnGrouped, ssnMask, ssnStaff, withoutSsn } from './buyer-ssn.js?v=202611120200';
import { senderFor } from './email-senders.js?v=202612080470';
import { taskEnabled, taskSwitchedOff } from './task-switches.js?v=202612222000';   // Task switch OFF: no new copy (existing copies kept)
import { templateGenerates, audienceAllowsRole, TASK_AUDIENCES } from './nov5-rules.js?v=202612171215';
import { maskAccount } from './constants.js?v=202612080470';
import { cleanAgentNote } from './agent-task-note.js?v=202612222000';
import { closingAlertChange, closingAlertTitle } from './closing-attendance-alert.js?v=202612180705';   // NG-11
import { taskDueDate } from './due-date.js?v=202611110300';
import { COMMISSION_TASK_REFUSED, AGENT_ROLE_SIDE } from './agent-fees.js?v=202611246500';
export function tasksAndForms(x) {
  const { load, save, nid, needUser, needAdmin, isManager, dealOr404, onDeal, fileRole, fileRoles, holds, dealsFor, log, prof, nameOf, ownerOf, taskVisible, agentCanFill, formDataVisible, notify, dealProfileIds, folderOf, clone, now, fail, str, dateOrNull, localDate, localDayOf, C } = x;
  const OPEN = ['todo', 'in_progress', 'blocked'];
  const tpl = (id) => load().taskTemplates.find((t) => t.id === id);
  // Matt, Nov 3: a copy's fields = the template's fields for that copy's role (e.g. settlement type is on SELLER copies only)
  const fieldsOf = (t, tp = tpl(t.templateId)) => (tp ? withAccountHolderAddress(fieldsForFile(fieldsForRole(tp.fields, t.assignedRole), load().deals.find((z) => z.id === t.dealId)), tp.code) : []);
  const taskOr404 = (u, id) => { const t = load().tasks.find((z) => z.id === id) || fail('Task not found.'); u = onDeal(u, t.dealId); if (!taskVisible(u, t)) fail('Task not found.'); return t; };
  const audiencesOf = (input) => {
    if (!input || input.audiences == null || input.audiences === '') return null;
    const raw = Array.isArray(input.audiences) ? input.audiences : String(input.audiences).split(',');
    const list = [...new Set(raw.map((a) => String(a || '').trim()).filter(Boolean))];
    if (!list.length) return null;
    const bad = list.filter((a) => !TASK_AUDIENCES.includes(a));
    if (bad.length) fail(`Unknown task audience: ${bad.join(', ')}.`);
    return list;
  };
  // Bank details (seller proceeds): only the owner and the PROCESSOR see them in full or change them; the coordinator / Admin see the last 4 digits.
  const masked = (t) => (t.templateId ? maskedFields(tpl(t.templateId)) : []);
  const fullView = (u, t) => ownerOf(t) === u.id || C.runsOrders(u);
  const canFill = (u, t) => t.kind === 'form' && t.status !== 'cancelled' && (ownerOf(t) === u.id || (isManager(u) && (!masked(t).length || C.runsOrders(u))) || agentCanFill(u, t));
  // role = what they are ON THIS FILE. A self-represented person (client + their side's agent) is shown in the CAPACITY they acted in:
  // their own copy -> as the client; anything else -> as the agent, e.g. "Alex Agent-Buyer (as Client-Buyer; also Buyer Agent on this file)".
  const who = (id, dealId, cap) => { if (!id) return ''; const rs = fileRoles(id, dealId); const as = cap && rs.includes(cap) ? cap : rs[0] || 'unknown role';
    const other = rs.length > 1 ? rs.filter((r) => r !== as) : []; return `${nameOf(id)} (${other.length ? `as ${as}; also ${other.join(', ')} on this file` : as})`; };
  const capOf = (byId, ownerId, t) => (byId && byId === ownerId ? t.assignedRole : undefined);   // acting on your own copy = as that copy's role
  // "Completed by Bianca Buyer-Agent (Buyer Agent) on behalf of Ben Buyer" - shown on the task, in the log and to staff.
  const byLine = (byId, ownerId, dealId, t) => {
    const behalf = ownerId && x.tcForAgent && x.tcForAgent(byId, ownerId, dealId, t && t.assignedRole);
    if (behalf) return `${nameOf(byId)} (${behalf.roleLabel}) on behalf of ${nameOf(behalf.agentProfileId)}`;
    return `${who(byId, dealId, t && capOf(byId, ownerId, t))}${ownerId && byId && byId !== ownerId ? ` on behalf of ${nameOf(ownerId)}` : ''}`;
  };
  const out = (u, t) => { const o = clone(t); o.ownerId = ownerOf(t); o.ownerName = o.ownerId ? nameOf(o.ownerId) : '';
    const behalf = o.ownerId && x.tcForAgent && x.tcForAgent(u.id, o.ownerId, t.dealId, t.assignedRole);
    o.mine = o.ownerId === u.id || (!t.participantId && holds(u, t.assignedRole)) || !!behalf;
    o.canFill = canFill(u, t); o.forClient = !o.mine && agentCanFill(u, t);
    const clientTask = t.assignedRole === 'Client-Buyer' || t.assignedRole === 'Client-Seller';
    o.canComplete = !clientTask || isManager(u) || o.mine;
    o.canTick = t.kind === 'simple' && t.status !== 'cancelled' && o.canComplete && (isManager(u) || (!t.participantId && holds(u, t.assignedRole) && ['todo', 'done'].includes(t.status)));
    o.switchedOff = taskSwitchedOff(load(), t);   // TASK SWITCHES: only Admin / Super admin ever get such a row (taskVisible); shown marked "Switched off"
    const tp = t.templateId ? tpl(t.templateId) : null; o.agentRoles = tp && !delegationLocked(tp) ? (tp.agentRoles || []) : [];
    o.completedByLabel = t.status === 'done' && t.completedBy ? `Completed by ${byLine(t.completedBy, o.ownerId, t.dealId, t)}` : '';
    o.savedByLabel = t.savedBy ? `Last saved by ${byLine(t.savedBy, o.ownerId, t.dealId, t)}` : '';
    if (!formDataVisible(u, t)) { o.formData = {}; o.formHidden = true; } else if (!fullView(u, t)) masked(t).forEach((k) => { if (o.formData[k]) { o.formData[k] = maskAccount(o.formData[k]); o.maskedAnswers = true; } });
    return o; };
  x.taskOut = out;   // cross-file task list (mock-part-nov2.js) uses the same per-viewer shape as listTasks
  // Copy the CURRENT version of every template that applies to this participant's role. Never duplicates an open copy.
  x.makeCopies = (dealId, p, actorId) => {
    const d = load(); let n = 0;
    d.taskTemplates.filter((t) => templateGenerates(t, taskEnabled(d, t.code)) && t.roles.includes(p.role) && audienceAllowsRole(t, p.role)).forEach((t) => {
      if (d.tasks.some((z) => z.participantId === p.id && z.templateCode === t.code && z.status !== 'cancelled')) return;
      const deal = d.deals.find((z) => z.id === dealId);
      d.tasks.push({ id: nid('t'), dealId, participantId: p.id, templateId: t.id, templateCode: t.code, templateVersion: t.version, kind: 'form', title: t.title, description: t.description,
        assignedRole: p.role, status: 'todo', dueDate: taskDueDate({ dueAnchor: t.dueAnchor, dueDays: t.dueDays, openDate: deal && deal.openDate, contractDate: deal && deal.contractDate, closingDate: deal && deal.closingDate }), dueOverridden: false, formData: (p.entity && entityPrefill(p.entity, fieldsForRole(t.fields, p.role))) || {}, savedAt: null, savedBy: null, completedAt: null, completedBy: null, createdBy: actorId, createdAt: now(),
        lane: t.lane || null, audiences: t.audiences ? [...t.audiences] : null }); n++;
    });
    if (n) { const c = d.contacts.find((z) => z.id === p.contactId); if (c && c.profileId) notify([c.profileId], { kind: 'task', dealId, title: `${n} new task(s) for you on this order`, link: `#/deals/${dealId}/tasks` }, actorId); }
    return n;
  };
  function queueReminder(u, t) {
    if (!OPEN.includes(t.status)) return 0;   // received / done (or cancelled): nobody is reminded any more
    const d = load(); const deal = d.deals.find((z) => z.id === t.dealId); const today = localDate();
    let to = t.participantId ? [ownerOf(t)] : dealProfileIds(t.dealId).filter((pid) => fileRoles(pid, t.dealId).includes(t.assignedRole));
    to = to.filter((pid) => pid && prof(pid) && prof(pid).status === 'active');
    let n = 0;
    to.forEach((pid) => {
      if (d.outbox.some((o) => o.taskId === t.id && o.toProfileId === pid && localDayOf(o.createdAt) === today)) return;   // one per task/person/day
      const p = prof(pid);
      // EMD RECEIPT (John, Nov 4): the task is hidden from the buyer, but the buyer is still reminded while CLA Title has NOT received the deposit
      // (the task is open). The reminder speaks about the deposit, not a task they cannot open, and links to their Overview. Closed task = no reminder (OPEN check above).
      const emd = x.EMD_RECEIPT.test(t.title || '') && x.pureBuyer(x.scopeTo(p, t.dealId));
      const ob = { id: nid('ob'), channel: 'email', status: 'queued', toProfileId: pid, toEmail: p.email, subject: emd ? `Reminder: earnest money deposit not received yet (${deal.fileNumber})` : `Reminder: ${t.title} (${deal.fileNumber})`,
        body: emd ? `Hi ${p.firstName}, CLA Title & Escrow has not received your earnest money deposit (EMD) for ${deal.street}, ${deal.city} yet.${t.dueDate ? ' It was due ' + t.dueDate + '.' : ''} Once it arrives, CLA Title sends you the receipt and these reminders stop.`
          : `Hi ${p.firstName}, this is a reminder about "${t.title}" for ${deal.street}, ${deal.city}.${t.dueDate ? ' Due ' + t.dueDate + '.' : ''} Please sign in to the portal to finish it.`,
        taskId: t.id, dealId: t.dealId, createdBy: u.id, createdAt: now(), sentAt: null, ...(emd ? { emdReminder: true } : {}) };
      Object.assign(ob, senderFor(d, 'processor', t.dealId)); d.outbox.push(ob);
      notify([pid], emd ? { kind: 'reminder', dealId: t.dealId, title: 'Reminder: CLA Title has not received your earnest money deposit yet', link: `#/deals/${t.dealId}` }
        : { kind: 'reminder', dealId: t.dealId, title: `Reminder: ${t.title}`, link: `#/deals/${t.dealId}/tasks` }, u.id); n++;
    });
    if (n) log(t.dealId, u.id, 'reminder.queued', 'task', t.id, `Reminder queued for ${t.title} (${n} recipient(s); not sent - outbox only)`);
    return n;
  }
  return {
    async listTasks(dealId) {
      let u = needUser(); u = onDeal(u, dealId);
      return load().tasks.filter((t) => t.dealId === dealId && taskVisible(u, t)).map((t) => out(u, t))
        .sort((a, b) => ((a.status === 'done' || a.status === 'cancelled') - (b.status === 'done' || b.status === 'cancelled')) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    },
    async getTask(id) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId); const o = out(u, t); const tp = t.templateId ? tpl(t.templateId) : null;
      o.fields = tp ? clone(fieldsOf(t, tp)) : []; o.template = tp ? { id: tp.id, code: tp.code, version: tp.version, title: tp.title } : null;
      if (t.kind === 'sign') o.signature = x.signInfo(u, t);
      if (!o.formHidden) { o.documents = load().documents.filter((z) => z.dealId === t.dealId && o.fields.some((f) => f.type === 'doc' && t.formData[f.k] === z.id)).map((z) => ({ id: z.id, name: z.name })); }
      // FF-101b: Commission ($) on this form is the Agent fees amount for this side (read-only); total updates with broker fee.
      if (t.templateCode === 'commissions' && o.fields.some((f) => f.k === 'broker_fee') && !o.formHidden) {
        const side = AGENT_ROLE_SIDE[t.assignedRole];
        const fee = side ? (load().agentFees || []).find((z) => z.dealId === t.dealId && z.side === side && z.kind === 'commission') : null;
        o.commissionFromFees = fee && fee.amount != null ? fee.amount : null;
        if (o.canFill) {
          o.formData = { ...o.formData, commission_shown: formatCommissionMoney(moneyAmountOrZero(o.commissionFromFees)),
            total_commission: totalCommissionAmount(o.commissionFromFees, o.formData.broker_fee) };
        }
      }
      return o;
    },
    async createTask(dealId, input) {
      let u = needUser(); u = onDeal(u, dealId); if (!isManager(u)) fail('Only the processor or transaction coordinator can add tasks.');
      const role = C.DEAL_ROLES.includes(input.assignedRole) ? input.assignedRole : 'Processor';
      const t = { id: nid('t'), dealId, participantId: null, templateId: null, templateCode: null, templateVersion: null, kind: 'simple', title: str(input.title, 200) || fail('Task title is required.'),
        description: str(input.description, 1000), assignedRole: role, status: 'todo', dueDate: dateOrNull(input.dueDate, 'Due date'), dueOverridden: false, audiences: audiencesOf(input), formData: {}, savedAt: null, completedAt: null, completedBy: null, createdBy: u.id, createdAt: now() };
      load().tasks.push(t); log(dealId, u.id, 'task.created', 'task', t.id, `Task added: ${t.title}`);
      notify(dealProfileIds(dealId).filter((pid) => fileRoles(pid, dealId).includes(role)), { kind: 'task', dealId, title: `New task: ${t.title}`, link: `#/deals/${dealId}/tasks` }, u.id);
      save(); return clone(t);
    },
    async updateTask(id, patch) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId);
      if (!isManager(u)) {   // everyone else may only tick/untick a simple task assigned to their own role; intake forms are completed with saveTaskForm
        if (t.kind !== 'simple' || t.participantId || Object.keys(patch).some((k) => k !== 'status') || !holds(u, t.assignedRole) || !['todo', 'done'].includes(patch.status)) fail('You can only complete tasks assigned to you.');
      }
      if (patch.title != null) t.title = str(patch.title, 200) || fail('Task title is required.');
      if (patch.description != null) t.description = str(patch.description, 1000);
      if (patch.audiences !== undefined) t.audiences = audiencesOf(patch);
      if (patch.dueDate !== undefined) { t.dueDate = dateOrNull(patch.dueDate, 'Due date'); t.dueOverridden = true; }
      if (patch.assignedRole != null && patch.assignedRole !== t.assignedRole) { if (t.participantId) fail('A participant task stays with that participant.'); if (!C.DEAL_ROLES.includes(patch.assignedRole)) fail('Unknown role.'); t.assignedRole = patch.assignedRole; }
      if (patch.status != null && patch.status !== t.status) {
        if (!C.TASK_STATUSES.includes(patch.status)) fail('Unknown task status.');
        if (t.kind === 'sign' && patch.status !== 'cancelled') fail('A signature task is completed by the signer signing it (or cancel the request).');
        if (t.kind === 'form' && patch.status === 'done') { const r = validateForm(fieldsOf(t), t.formData, true); if (r.errors.length) fail('The form is not complete yet: ' + r.errors[0].msg); }
        t.status = patch.status; t.completedAt = patch.status === 'done' ? now() : null; t.completedBy = patch.status === 'done' ? u.id : null;
        log(t.dealId, u.id, 'task.status', 'task', t.id, `${t.title}: ${patch.status}${!isManager(u) && (u.roles || []).length > 1 ? ` by ${who(u.id, t.dealId, t.assignedRole)}` : ''}`);
      }
      save(); return clone(t);
    },
    // Intake forms. complete=false saves partial work (only filled values are checked). complete=true validates required fields and marks the task done.
    async saveTaskForm(id, input, { complete = false } = {}) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId); if (!canFill(u, t)) fail('You cannot fill in this task.');
      if (complete && ownerOf(t) && ownerOf(t) !== u.id && agentCanFill(u, t)) fail('You can only complete tasks assigned to you.');
      const tp = tpl(t.templateId) || fail('Task template missing.');
      const fields = fieldsOf(t, tp); const r = validateForm(fields, withoutSsn(input), complete);
      for (const f of fields.filter((z) => z.type === 'doc' && r.data[z.k] && fieldActive(z, r.data))) {
        const doc = load().documents.find((z) => z.id === r.data[f.k]); if (!doc || doc.dealId !== t.dealId) r.errors.push({ k: f.k, msg: `${f.label}: upload the file again.` });
      }
      if (r.errors.length) { const e = new Error(r.errors.map((z) => z.msg).join(' ')); e.fieldErrors = r.errors; throw e; }
      const owner = ownerOf(t); const prevBy = t.savedBy || t.completedBy; const forClient = !!owner && owner !== u.id && agentCanFill(u, t);
      // AF-8: an old page can't put a commission back on the Commission information task (it is an Agent fee)
      if (t.templateCode === 'commissions' && String(r.data.commission_amount || '').trim() && r.data.commission_amount !== (t.formData || {}).commission_amount) fail(COMMISSION_TASK_REFUSED);
      // FF-101b: Total commission = Agent fees commission (already includes any additional amount) + broker fee. Read-only fields are rewritten here.
      if (t.templateCode === 'commissions' && fields.some((f) => f.k === 'broker_fee')) {
        const side = AGENT_ROLE_SIDE[t.assignedRole];
        const fee = side ? (load().agentFees || []).find((z) => z.dealId === t.dealId && z.side === side && z.kind === 'commission') : null;
        const commission = fee ? fee.amount : 0;
        r.data.commission_shown = formatCommissionMoney(moneyAmountOrZero(commission));
        r.data.total_commission = totalCommissionAmount(commission, r.data.broker_fee);
      }
      const prevForm = t.formData || {};   // NG-11: answers before this save
      t.formData = r.data; t.savedAt = now(); t.savedBy = u.id;
      // who did it: agent on behalf of the client, or the client correcting answers an agent entered
      const selfRep = fileRoles(u.id, t.dealId).length > 1;   // self-represented: always record the capacity, even on their own copy
      const note = forClient ? ` by ${byLine(u.id, owner, t.dealId, t)}` : owner === u.id && prevBy && prevBy !== u.id && C.isAgent(fileRole(prevBy, t.dealId)) ? ` by ${selfRep ? who(u.id, t.dealId, t.assignedRole) : nameOf(u.id)} (changed answers entered by ${who(prevBy, t.dealId)})`
        : owner && owner !== u.id ? ` by ${who(u.id, t.dealId)}` : selfRep ? ` by ${who(u.id, t.dealId, owner === u.id ? t.assignedRole : undefined)}` : '';
      const link = `#/deals/${t.dealId}/tasks/${t.id}`;
      if (forClient) { log(t.dealId, u.id, 'task.saved', 'task', t.id, `${t.title}: progress saved${note}`); }
      else if (complete) { t.status = 'done'; t.completedAt = now(); t.completedBy = u.id; log(t.dealId, u.id, 'task.completed', 'task', t.id, `${t.title}: completed${note}`);
        const deal = load().deals.find((z) => z.id === t.dealId); notify([deal.processorId], { kind: 'task', dealId: t.dealId, title: `${nameOf(u.id)} completed ${t.title}${forClient ? ` for ${nameOf(owner)}` : ''}`, link }, u.id); }
      else { if (t.status !== 'blocked') t.status = 'in_progress'; t.completedAt = null; t.completedBy = null; log(t.dealId, u.id, 'task.saved', 'task', t.id, `${t.title}: progress saved${note}`); }
      if (forClient) notify([owner], { kind: 'task', dealId: t.dealId, title: `${nameOf(u.id)} ${complete ? 'completed' : 'started'} ${t.title} for you - please check the answers`, link }, u.id);
      // NG-11: the buyer or seller answered "Attending the closing?" No, or picked Online settlement: tell the file's processor (and preprocessor).
      const closingAlert = closingAlertChange(t.templateCode, t.assignedRole, prevForm, t.formData);
      if (closingAlert) {
        const deal = load().deals.find((z) => z.id === t.dealId) || {};
        const part = t.participantId ? load().participants.find((z) => z.id === t.participantId) : null;
        const contact = part ? load().contacts.find((c) => c.id === part.contactId) : null;
        const clientName = (owner && nameOf(owner) !== 'Unknown' ? nameOf(owner) : '') || (contact ? `${contact.firstName || ''} ${contact.lastName || ''}`.trim() : '') || String(t.formData.full_name || '');
        notify([deal.processorId, deal.preprocessorUserId].filter(Boolean), { kind: 'task', dealId: t.dealId,
          title: closingAlertTitle({ name: clientName, role: t.assignedRole, fileNumber: deal.fileNumber, ...closingAlert }), link }, u.id);
      }
      save(); return clone(out(u, t));
    },
    // MF-122: a private note on an agent task. The task's agent writes it; they and CLA staff on the file read it. Mirrors public.get_agent_task_note / save_agent_task_note (migration 20261208060000).
    async getAgentTaskNote(id) {
      const u = needUser(); const t = load().tasks.find((z) => z.id === id);
      if (!t || !AGENT_ROLES.includes(t.assignedRole)) return null;
      try { onDeal(u, t.dealId); } catch (e) { return null; }
      if (!(ownerOf(t) === u.id || isManager(u))) return null;
      const n = (load().agentTaskNotes || {})[id]; return { note: n ? n.note : '', updatedAt: n ? n.updatedAt : null };
    },
    async saveAgentTaskNote(id, text) {
      const u = needUser(); const t = load().tasks.find((z) => z.id === id);
      if (!t || !AGENT_ROLES.includes(t.assignedRole) || t.status === 'cancelled' || ownerOf(t) !== u.id) fail('Not available.');
      try { onDeal(u, t.dealId); } catch (e) { fail('Not available.'); }
      const txt = cleanAgentNote(text); const d = load(); d.agentTaskNotes = d.agentTaskNotes || {};
      if (!txt) delete d.agentTaskNotes[id]; else d.agentTaskNotes[id] = { note: txt, updatedBy: u.id, updatedAt: now() };
      log(t.dealId, u.id, 'task.agent_note', 'task', t.id, 'Agent note updated'); save();
    },
    // Full SSN stays out of formData, notifications, and the activity detail. Staff read the whole number; the buyer reads the last 4.
    async saveBuyerSsn(id, raw, subject = 'self') { return this.savePartySsn(id, subject, raw); },
    async readBuyerSsn(id, subject = 'self') { return this.readPartySsn(id, subject); },
    async savePartySsn(id, subject, raw) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId);
      const who = subject === 'spouse' ? 'spouse' : 'self';
      if (t.templateCode !== 'personal_info' || !['Client-Buyer', 'Client-Seller'].includes(t.assignedRole)) fail('Not available.');
      const owner = ownerOf(t); const staff = ssnStaff(u);
      if (owner !== u.id && !staff) fail('Not available.');
      const digits = ssnDigits(raw);
      const d = load(); d.buyerSsn = d.buyerSsn || [];
      let row = d.buyerSsn.find((z) => z.taskId === id && (z.subject || 'self') === who);
      if (!row) { row = { taskId: id, subject: who }; d.buyerSsn.push(row); }
      row.digits = digits; row.last4 = digits.slice(-4); row.subject = who;
      log(t.dealId, u.id, 'task.ssn', 'task', t.id, who === 'spouse' ? 'Spouse Social Security number saved' : 'Social Security number saved');
      save();
    },
    async readPartySsn(id, subject = 'self') {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId);
      const who = subject === 'spouse' ? 'spouse' : 'self';
      if (t.templateCode !== 'personal_info' || !['Client-Buyer', 'Client-Seller'].includes(t.assignedRole)) fail('Not available.');
      const row = (load().buyerSsn || []).find((z) => z.taskId === id && (z.subject || 'self') === who);
      if (!row) return '';
      if (ssnStaff(u)) return ssnGrouped(row.digits);
      if (ownerOf(t) === u.id) return ssnMask(row.digits);
      fail('Not available.');
    },
    async getSpouse(dealId) {
      let u = needUser(); u = onDeal(u, dealId);
      const staff = ssnStaff(u);
      const d = load();
      const mine = d.participants.filter((p) => p.dealId === dealId && ['Client-Buyer', 'Client-Seller'].includes(p.role));
      const visible = staff ? mine : mine.filter((p) => ownerOf({ participantId: p.id }) === u.id);
      if (!staff && !visible.length) fail('Not available.');
      return clone(visible.map((p) => {
        const info = (d.spouseInfo || []).find((z) => z.participantId === p.id) || {};
        const task = d.tasks.find((t) => t.participantId === p.id && t.templateCode === 'personal_info' && t.status !== 'cancelled');
        const row = task && (d.buyerSsn || []).find((z) => z.taskId === task.id && z.subject === 'spouse');
        const ssn = !row ? '' : staff ? ssnGrouped(row.digits) : ssnMask(row.digits);
        return { participantId: p.id, role: p.role, taskId: task ? task.id : null, fullName: info.fullName || '', citizenship: info.citizenship || '', gender: info.gender || '', maritalStatus: info.maritalStatus || '', cellPhone: info.cellPhone || '', homePhone: info.homePhone || '', workPhone: info.workPhone || '', email: info.email || '', dateOfBirth: info.dateOfBirth || '', poaGiven: info.poaGiven || '', ssn };
      }));
    },
    async saveSpouse(dealId, participantId, input) {
      let u = needUser(); u = onDeal(u, dealId);
      const d = load(); const p = d.participants.find((z) => z.id === participantId && z.dealId === dealId) || fail('Not available.');
      if (!['Client-Buyer', 'Client-Seller'].includes(p.role)) fail('Not available.');
      if (ownerOf({ participantId: p.id }) !== u.id && !ssnStaff(u)) fail('Not available.');
      const keep = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      const row = { participantId: p.id, dealId, fullName: keep(input.fullName, 200), citizenship: keep(input.citizenship, 80), gender: keep(input.gender, 40), maritalStatus: keep(input.maritalStatus, 40), cellPhone: keep(input.cellPhone, 40), homePhone: keep(input.homePhone, 40), workPhone: keep(input.workPhone, 40), email: keep(input.email, 200), dateOfBirth: keep(input.dateOfBirth, 20), poaGiven: input.poaGiven === 'Yes' || input.poaGiven === 'No' ? input.poaGiven : '' };
      d.spouseInfo = d.spouseInfo || [];
      const at = d.spouseInfo.findIndex((z) => z.participantId === p.id);
      if (at < 0) d.spouseInfo.push(row); else d.spouseInfo[at] = row;
      log(dealId, u.id, 'spouse.saved', 'participant', p.id, 'Spouse information saved');
      save();
      return clone(row);
    },
    // Upload a file for a form field (e.g. photo ID). Filed under "IDs & personal", visible to the owner's side only.
    async uploadForTask(id, file) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId); if (!canFill(u, t)) fail('You cannot fill in this task.');
      const side = C.sideOf(t.assignedRole);
      let upload = file;
      if (t.templateCode === 'id_upload' && file && (file.field === 'id_front' || file.field === 'id_back')) {
        const d0 = load();
        const part = t.participantId ? d0.participants.find((z) => z.id === t.participantId) : null;
        const c = part && d0.contacts.find((z) => z.id === part.contactId);
        const personName = c ? `${c.firstName || ''} ${c.lastName || ''}`.trim() : (ownerOf(t) ? nameOf(ownerOf(t)) : '');
        upload = { ...file, name: idUploadStoredName({ field: file.field, personName, originalName: file.name, mimeType: file.mimeType }) };
      }
      const doc = x.newDoc(u, { ...upload, visibility: side || 'staff' }); doc.dealId = t.dealId; if (t.templateCode === 'id_upload') doc.docType = 'Photo ID';
      const ff = file && file.field ? fieldsOf(t).find((z) => z.k === file.field && z.type === 'doc') : null; if (ff && ff.docType) doc.docType = ff.docType;   // Matt, Nov 3: entity documents get their type
      const f = load().folders.find((z) => z.dealId === t.dealId && z.name === 'IDs & personal'); doc.folderId = f ? f.id : null;
      await x.keepFile(doc); load().documents.push(doc); log(t.dealId, u.id, 'document.uploaded', 'document', doc.id, `Uploaded ${doc.name} for ${t.title}`); save(); return { id: doc.id, name: doc.name };
    },
    // Matt, Nov 3: ENTITY DOCUMENTS REQUESTED. For every buyer / seller whose personal info says they act as an entity ("+ Add entity"): the entity
    // answers and, per requested document, the attached file or "not yet attached". Same people who may see intake answers: the person themself,
    // the processor, the coordinator and Admin (agents and sales roles get nothing). Mirrored by public.entity_doc_requests(deal) in SQL (migration 26).
    async listEntityDocRequests(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const d = load();
      return d.tasks.filter((t) => t.dealId === dealId && t.kind === 'form' && t.status !== 'cancelled' && t.formData && t.formData.is_entity === true && taskVisible(u, t) && formDataVisible(u, t))
        .map((t) => { const fd = t.formData; const keys = new Set(fieldsOf(t).map((f) => f.k)); const owner = ownerOf(t);
          return { taskId: t.id, taskTitle: t.title, taskStatus: t.status, ownerId: owner, ownerName: owner ? nameOf(owner) : '', role: t.assignedRole, entityName: fd.entity_name || '', entityType: fd.entity_type || '',
            entityState: fd.entity_state || '', signerName: fd.entity_signer_name || '', signerTitle: fd.entity_signer_title || '',
            documents: ENTITY_DOCS.filter(([k]) => keys.has(k)).map(([k, label]) => { const doc = fd[k] ? d.documents.find((z) => z.id === fd[k] && z.dealId === dealId) : null;
              return { key: k, label, optional: k === 'entity_doc_amendments', attached: !!doc, docId: doc ? doc.id : null, docName: doc ? doc.name : '' }; }) }; });
    },
    // ---------- Templates ----------
    async listTaskTemplates() {
      let u = needUser(); if (!(u.isAdmin || isManager(u))) fail('Task templates are for staff.');
      const d = load(); return clone(d.taskTemplates.map((t) => ({ ...t, agentRoles: t.agentRoles || [], locked: delegationLocked(t), copies: d.tasks.filter((z) => z.templateId === t.id).length, publishedByName: nameOf(t.publishedBy) }))
        .sort((a, b) => a.code.localeCompare(b.code) || b.version - a.version));
    },
    // Which agent roles may complete a CLIENT's copy for them. Admin or Processor. Applies to every version of the template (it is a policy, not form content).
    async setTemplateAgentRoles(code, roles) {
      let u = needUser(); if (!u.isAdmin) fail('Only an Admin or Super admin can change who may complete a task.');
      const d = load(); const vs = d.taskTemplates.filter((t) => t.code === code); if (!vs.length) fail('Template not found.');
      const list = [...new Set(Array.isArray(roles) ? roles : [])]; if (list.some((r) => !AGENT_ROLES.includes(r))) fail('Only Buyer Agent or Listing Agent can be allowed.');
      if (list.length && !vs.some((t) => t.roles.some((r) => C.isClient(r)))) fail('Only client tasks can be completed by an agent.');
      if (list.length && vs.some((t) => delegationLocked(t))) fail('This is a personal item (ID, identity, signatures, banking or SSN). Only the client can complete it.');
      vs.forEach((t) => { t.agentRoles = list; });
      log(null, u.id, 'template.delegation', 'template', vs[0].id, `${vs[0].title}: agents who may complete it for their client: ${list.join(', ') || 'none'}`); save(); return { code, agentRoles: list };
    },
    async publishTemplateVersion(code, patch) {   // Admin: new version; existing copies keep the version they were made from
      const u = needAdmin(); const d = load(); const cur = d.taskTemplates.filter((t) => t.code === code).sort((a, b) => b.version - a.version)[0] || fail('Template not found.');
      const nv = { ...clone(cur), id: `tt-${code}-v${cur.version + 1}`, version: cur.version + 1, title: str(patch.title, 200) || cur.title, description: patch.description != null ? str(patch.description, 1000) : cur.description,
        dueDays: patch.dueDays ? Math.max(1, Math.min(90, Number(patch.dueDays) || cur.dueDays)) : cur.dueDays, active: true, publishedBy: u.id, publishedAt: now() };
      d.taskTemplates.filter((t) => t.code === code).forEach((t) => { t.active = false; }); d.taskTemplates.push(nv);
      log(null, u.id, 'template.published', 'template', nv.id, `Published ${nv.title} v${nv.version}`); save(); return clone(nv);
    },
    // ---------- Reminders: QUEUED ONLY. Nothing is ever sent from this build. ----------
    async sendTaskReminder(id) {
      let u = needUser(); const t = taskOr404(u, id); u = onDeal(u, t.dealId); if (!isManager(u)) fail('Only the processor or coordinator can queue reminders.');
      if (!OPEN.includes(t.status)) fail('Only open tasks get reminders.'); const n = queueReminder(u, t); save(); return { queued: n };
    },
    async queueOverdueReminders() {
      let u = needUser(); if (!isManager(u)) fail('Only the processor or coordinator can queue reminders.');
      const today = localDate(); const ids = new Set(dealsFor(u).filter((q) => q.status === 'Open').map((q) => q.id)); let n = 0;
      load().tasks.filter((t) => ids.has(t.dealId) && OPEN.includes(t.status) && t.dueDate && t.dueDate < today).forEach((t) => { n += queueReminder(u, t); });
      save(); return { queued: n };
    },
    async listOutbox() {
      let u = needUser(); if (!(u.isAdmin || isManager(u))) fail('The outbox is for staff.');
      const ids = new Set(dealsFor(u).map((q) => q.id));
      return clone(load().outbox.filter((o) => u.isAdmin || ids.has(o.dealId)).map((o) => ({ ...o, toName: o.toProfileId ? nameOf(o.toProfileId) : (o.toName || o.toEmail || ''), fileNumber: (load().deals.find((q) => q.id === o.dealId) || {}).fileNumber })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
  };
}
