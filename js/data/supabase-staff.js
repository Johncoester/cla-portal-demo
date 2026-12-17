/* Staff screens that were still throwing "not implemented yet" in supabase mode.
 * Reads and writes go through the existing tables and RLS. This file does not create logins
 * and does not contain a service-role key. Nothing is emailed. */
import { uploadBytes as blobOf, uploadFileName, storageKeyName } from './upload-bytes.js?v=202612151120';
import { assertUploadSize, mapUploadError } from './upload-limit.js?v=202611312900';
import { MAX_UPLOAD_BYTES } from './constants.js?v=202612080470';
import { idUploadStoredName } from './id-upload-name.js?v=202612151120';
import { SALES_PICK_ROLES, tidyPersonName } from './place-order.js?v=202612080470';
import { parseMilestones, toggleMilestone, derivedStage, MILESTONE_COUNT } from './milestones.js?v=202612170630';
import { shapeTeams } from './admin-overview.js?v=202612080470';
const day = (d) => new Date(d).toISOString().slice(0, 10);
const plusDays = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const full = (p) => tidyPersonName(p).name;
const safeName = (n, mime) => uploadFileName(n, mime);
const sideOf = (role) => ({ 'Buyer Agent': 'buyer', 'Client-Buyer': 'buyer', 'Listing Agent': 'seller', 'Client-Seller': 'seller' }[role] || 'staff');
// A client task upload is buyer or seller. Staff and library uploads stay staff. 'all' is never sent from a task.
export function taskUploadVisibility(role) {
  const side = sideOf(role);
  if (side === 'buyer' || side === 'seller') return side;
  if (/Seller/.test(role || '')) return 'seller';
  if (/Buyer|Client/.test(role || '')) return 'buyer';
  return 'staff';
}
export const LOGIN_CLOSED = 'Creating a login is closed here. Add the employee in HR and copy the invite link (#/hr/add). Agents use Agent Invites (#/agent-invites). Nothing is emailed.';

export function staffSupabase({ sb, ok, camel, me, api, sharedStaffRows = null }) {
  const uid = async () => { const u = await me(); if (!u) throw new Error('Please sign in.'); return u; };
  const needAdmin = async () => { const u = await uid(); if (!u.isAdmin) throw new Error('User management is for Admins only.'); return u; };
  const uploadDoc = async ({ dealId, folderId, file, visibility }) => {
    const u = await uid();
    const id = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
    if (!id) throw new Error('This browser cannot mint a document id.');
    const name = safeName(file.name, file.mimeType);
    const key = storageKeyName(name);   // MF-149: a safe storage key; the name people see is unchanged
    const path = dealId ? `${dealId}/${id}/${key}` : `library/${folderId}/${id}/${key}`;
    const body = await blobOf(file);
    assertUploadSize(Number(file && file.size) || body.size || 0, MAX_UPLOAD_BYTES);
    const up = await sb.storage.from('deal-documents').upload(path, body, { contentType: file.mimeType || 'application/octet-stream', upsert: false });
    if (up.error) throw new Error(mapUploadError(up.error, MAX_UPLOAD_BYTES));
    const row = { id, deal_id: dealId || null, folder_id: folderId || null, name, description: file.description || '', mime_type: file.mimeType || 'application/octet-stream', size_bytes: file.size || 0, storage_path: path, visibility: visibility || 'all', uploaded_by: u.id, doc_type: file.docType || '', wire_instructions: file.wireInstructions === true };
    // Insert without RETURNING. documents_select is `id in (readable_document_ids())`,
    // and that function is STABLE, so it cannot see the row this statement is still inserting.
    // Postgres then reports "new row violates row-level security policy" and rolls the insert
    // back. The storage object is already uploaded. The browser already knows the id.
    // On MD-26-97215 the buyer ID task (Closing Locations Flyer - CLA Title.jpg) failed this way.
    const ins = await sb.from('documents').insert(row);
    if (ins.error) throw new Error(ins.error.message || 'The document was not saved.');
    return { id, name, dealId: dealId || null, visibility: row.visibility };
  };
  const directory = async () => {
    await needAdmin();
    // Dashboard reload speed (Dec 4 2026): the seven reads do not depend on each other, so they are sent together (they ran one after the other).
    // Each answer is checked in the same order as before, so the same error is the one thrown.
    const [profilesRes, contactsRes, partsRes, dealsRes, linksRes, membersRes, teamsRes] = await Promise.all([
      sb.from('profiles').select('id, email, first_name, last_name, phone, role, is_admin, status, can_own_crm').order('last_name'),
      sb.from('contacts').select('id, profile_id, contact_type'),
      sb.from('deal_participants').select('deal_id, contact_id, role'),
      sb.from('deals').select('id, file_number'),
      sb.from('client_sales_reps').select('client_id, sales_id, created_at'),
      sb.from('team_members').select('team_id, profile_id'),
      sb.from('teams').select('id, name'),
    ]);
    const profiles = camel(ok(profilesRes)) || [];
    const contacts = camel(ok(contactsRes)) || [];
    const parts = camel(ok(partsRes)) || [];
    const deals = camel(ok(dealsRes)) || [];
    const links = camel(ok(linksRes)) || [];
    const members = camel(ok(membersRes)) || [];
    const teams = camel(ok(teamsRes)) || [];
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const dealNo = new Map(deals.map((d) => [d.id, d.fileNumber]));
    const contactOf = new Map(contacts.filter((c) => c.profileId).map((c) => [c.profileId, c]));
    const person = (id) => { const p = byId.get(id) || {}; return { id, name: full(p), role: p.role || '', status: p.status || '' }; };
    return profiles.map((p) => {
      const c = contactOf.get(p.id);
      const files = p.role === 'Outside user' && c ? parts.filter((z) => z.contactId === c.id).map((z) => ({ dealId: z.dealId, fileNumber: dealNo.get(z.dealId) || '', role: z.role })) : [];
      return { ...p, contactType: (c && c.contactType) || null, files, isClient: p.role === 'Outside user' && (files.length > 0 || links.some((l) => l.clientId === p.id)),
        salesReps: links.filter((l) => l.clientId === p.id).map((l) => ({ ...person(l.salesId), createdAt: l.createdAt })),
        clients: links.filter((l) => l.salesId === p.id).map((l) => person(l.clientId)),
        teams: members.filter((m) => m.profileId === p.id).map((m) => (teams.find((t) => t.id === m.teamId) || {}).name).filter(Boolean) };
    });
  };
  return {
    async listSalesStaff() {
      const u = await uid();
      // Speed (Dec 8 2026, round three): Place Order asks for the staff logins five ways; they share one read (the adapter's sharedStaffRows), and this keeps the sales roles.
      const shared = sharedStaffRows ? await sharedStaffRows((p) => SALES_PICK_ROLES.includes(p.role)) : null;
      const rows = camel(shared ? shared.data : ok(await sb.from('profiles').select('id, first_name, last_name, email, role, status, is_demo').in('role', SALES_PICK_ROLES).eq('status', 'active').order('first_name'))) || [];
      return rows.filter((p) => !!p.isDemo === !!u.isDemo).map((p) => {
        const n = tidyPersonName(p);
        return { ...p, firstName: n.firstName, lastName: n.lastName, name: n.name };
      });
    },
    async adminListUsers() { return directory(); },
    async adminGetUser(id) { const row = (await directory()).find((u) => u.id === id); if (!row) throw new Error('User not found.'); return row; },
    async adminCreateUser() { throw new Error(LOGIN_CLOSED); },
    async adminUpdateUser(id, patch = {}) {
      const actor = await needAdmin();
      const row = {};
      if (patch.firstName != null) row.first_name = String(patch.firstName);
      if (patch.lastName != null) row.last_name = String(patch.lastName);
      if (patch.phone != null) row.phone = String(patch.phone);
      if (patch.role != null) row.role = patch.role;
      if (patch.status != null) row.status = patch.status;
      if (patch.isAdmin != null) row.is_admin = patch.isAdmin === true || patch.isAdmin === 'on' || patch.isAdmin === 'true';
      if (patch.canOwnCrm != null) {
        if (actor.role !== 'Admin' && actor.role !== 'Super admin') throw new Error('Only an Admin or Super admin can change who can own CRM records.');
        row.can_own_crm = patch.canOwnCrm === true || patch.canOwnCrm === 'on' || patch.canOwnCrm === 'true';
      }
      if (Object.keys(row).length) ok(await sb.from('profiles').update(row).eq('id', id).select('id').single());
      if (patch.contactType !== undefined) {
        const c = (camel(ok(await sb.from('contacts').select('id, profile_id').eq('profile_id', id))) || [])[0];
        if (c) ok(await sb.from('contacts').update({ contact_type: patch.contactType || null }).eq('id', c.id));
      }
      if (patch.salesIds != null) ok(await sb.rpc('admin_set_sales_reps', { p_client: id, p_sales: [].concat(patch.salesIds) }));
      return this.adminGetUser(id);
    },
    async listTeams() {
      await uid();
      // Dashboard reload speed (Dec 4 2026): the three reads are independent, so they are sent together. Same answers, same order of checks.
      const [teamsRes, membersRes, profilesRes] = await Promise.all([
        sb.from('teams').select('*').order('name'),
        sb.from('team_members').select('*'),
        sb.from('profiles').select('id, first_name, last_name, role'),
      ]);
      const teams = camel(ok(teamsRes)) || [];
      const members = camel(ok(membersRes)) || [];
      const profiles = camel(ok(profilesRes)) || [];
      return shapeTeams(teams, members, profiles);
    },
    async createTeam(name) {
      const u = await uid(); const n = String(name || '').trim(); if (!n) throw new Error('Team name is required.');
      const t = camel(ok(await sb.from('teams').insert({ name: n, created_by: u.id }).select().single()));
      return { ...t, members: [] };
    },
    async renameTeam(teamId, name) {
      const n = String(name || '').trim(); if (!n) throw new Error('Team name is required.');
      ok(await sb.from('teams').update({ name: n }).eq('id', teamId).select('id').single());
      return (await this.listTeams()).find((t) => t.id === teamId);
    },
    async addTeamMember(teamId, profileId, memberRole) {
      const u = await uid();
      let role = memberRole;
      if (!role) { const p = camel(ok(await sb.from('profiles').select('role').eq('id', profileId).single())); role = p.role === 'Transaction Coordinator' ? 'coordinator' : 'agent'; }
      ok(await sb.from('team_members').insert({ team_id: teamId, profile_id: profileId, member_role: role, added_by: u.id }).select().single());
      return true;
    },
    async removeTeamMember(teamId, profileId) {
      await uid();
      const r = await sb.from('team_members').delete().eq('team_id', teamId).eq('profile_id', profileId);
      if (r.error) throw new Error(r.error.message);
      return true;
    },
    async createTask(dealId, input = {}) {
      const u = await uid();
      const title = String(input.title || '').trim(); if (!title) throw new Error('Task title is required.');
      const audiences = Array.isArray(input.audiences) ? input.audiences.filter(Boolean) : (input.audiences ? [input.audiences] : []);
      return camel(ok(await sb.from('tasks').insert({ deal_id: dealId, title, description: input.description || '', assigned_role: input.assignedRole || 'Processor', status: 'todo', due_date: input.dueDate || null, audiences: audiences.length ? audiences : null, kind: 'simple', created_by: u.id }).select('id, deal_id, title, description, assigned_role, status, due_date, audiences, kind, created_by').single()));
    },
    async listTaskTemplates() {
      await uid();
      const rows = camel(ok(await sb.from('task_templates').select('*').order('code').order('version', { ascending: false }))) || [];
      const used = camel(ok(await sb.from('tasks').select('template_id'))) || [];
      const n = {}; for (const t of used) if (t.templateId) n[t.templateId] = (n[t.templateId] || 0) + 1;
      return rows.map((t) => ({ ...t, agentRoles: t.agentRoles || [], locked: !!t.clientOnly, copies: n[t.id] || 0, publishedByName: '', fields: t.fields || [] }));
    },
    async setStage(id, stage) {
      const s = Number(stage); if (!Number.isInteger(s) || s < 0 || s >= MILESTONE_COUNT) throw new Error('Unknown stage.');
      const cur = camel(ok(await sb.from('deals').select('status,stage,milestones_done').eq('id', id).single()));
      const next = toggleMilestone(parseMilestones(cur.milestonesDone, cur.stage, cur.status), s);
      const row = { stage: derivedStage(next), milestones_done: next };
      if (s === MILESTONE_COUNT - 1 && next[s] && cur.status === 'Open') row.status = 'Closed';
      ok(await sb.from('deals').update(row).eq('id', id));
      return api.getDeal(id);
    },
    async setDealStatus(id, status) {
      if (!['Open', 'Closed', 'On Hold', 'Cancelled'].includes(status)) throw new Error('Unknown status.');
      ok(await sb.from('deals').update({ status }).eq('id', id));
      return api.getDeal(id);
    },
    async removeParticipant(dealId, participantId) {
      await uid();
      const tasks = camel(ok(await sb.from('tasks').select('id, status').eq('participant_id', participantId))) || [];
      for (const t of tasks) if (['todo', 'in_progress', 'blocked'].includes(t.status)) ok(await sb.from('tasks').update({ status: 'cancelled' }).eq('id', t.id));
      const r = await sb.from('deal_participants').delete().eq('id', participantId).eq('deal_id', dealId);
      if (r.error) throw new Error(r.error.message);
      return true;
    },
    async getWorkQueue(already = null) {
      const deals = already && already.deals ? already.deals : await api.listDeals({ status: 'All' });
      const open = deals.filter((d) => d.status === 'Open');
      const ids = open.map((d) => d.id);
      const tasks = ids.length ? camel(ok(await sb.from('tasks').select('id, deal_id, status, due_date, assigned_role').in('deal_id', ids))) || [] : [];
      const today = day(new Date()); const soon = plusDays(21);
      const openTask = (t) => ['todo', 'in_progress', 'blocked'].includes(t.status);
      const clientWait = (t) => ['todo', 'in_progress'].includes(t.status) && /^Client/.test(t.assignedRole || '');
      const attention = open.map((q) => ({ deal: q, overdue: tasks.filter((t) => t.dealId === q.id && openTask(t) && t.dueDate && t.dueDate < today).length,
        blocked: tasks.filter((t) => t.dealId === q.id && t.status === 'blocked').length, waitingOnClients: tasks.filter((t) => t.dealId === q.id && clientWait(t)).length }))
        .filter((r) => r.overdue || r.blocked || r.waitingOnClients);
      return { assigned: open.length, totalAssigned: deals.length, blockedOnClients: tasks.filter(clientWait).length,
        overdueTasks: tasks.filter((t) => openTask(t) && t.dueDate && t.dueDate < today).length, closingsToday: open.filter((q) => q.closingDate === today).length,
        closingSoon: open.filter((q) => q.closingDate && q.closingDate >= today && q.closingDate <= soon).sort((a, b) => a.closingDate.localeCompare(b.closingDate)),
        needsAttention: attention, unreadMessages: await this.unreadCount() };
    },
    async unreadCount() {
      const u = await uid();
      const parts = camel(ok(await sb.from('thread_participants').select('thread_id, last_read_at').eq('profile_id', u.id))) || [];
      if (!parts.length) return 0;
      const msgs = camel(ok(await sb.from('messages').select('thread_id, created_at, author_id').in('thread_id', parts.map((p) => p.threadId)))) || [];
      return msgs.filter((m) => { if (m.authorId === u.id) return false; const p = parts.find((x) => x.threadId === m.threadId); return p && (!p.lastReadAt || m.createdAt > p.lastReadAt); }).length;
    },
    async listLibrary() {
      await uid();
      const folders = camel(ok(await sb.from('folders').select('*').eq('scope', 'library').order('name'))) || [];
      const docs = camel(ok(await sb.from('documents').select('*').is('deal_id', null))) || [];
      return folders.map((f) => ({ ...f, documents: docs.filter((d) => d.folderId === f.id).sort((a, b) => a.name.localeCompare(b.name)) }));
    },
    // Documents speed (Dec 3 2026): the folder names only (All files / Received / Sent show each row's folder, not the numbers).
    async listDealFolderNames(dealId) {
      await uid();
      return camel(ok(await sb.from('folders').select('*').eq('scope', 'deal').eq('deal_id', dealId))) || [];
    },
    async listDealFolders(dealId) {
      await uid();
      const folderRead = Promise.resolve().then(() => sb.from('folders').select('*').eq('scope', 'deal').eq('deal_id', dealId)).then((r) => camel(ok(r)) || []);
      // Documents speed (Dec 3 2026): each folder's number is a count query (same table, file and RLS as the list), read together once the
      // folders are known. Reading every row to count them was slow on a big file and wrong past the API's 1,000-row limit.
      // A server that sends no count (or a failed count) falls back to counting the file's document rows, as before.
      if (api && typeof api.readDocumentCount === 'function') {
        const unfiledP = Promise.resolve().then(() => api.readDocumentCount(dealId, '')).catch(() => null);
        const folders = await folderRead;
        const counts = await Promise.all(folders.map((f) => Promise.resolve().then(() => api.readDocumentCount(dealId, f.id)).catch(() => null)));
        const unfiled = await unfiledP;
        if (unfiled != null && counts.every((n) => typeof n === 'number')) {
          return [...folders.map((f, i) => ({ ...f, count: counts[i] })), { id: '', name: 'Unfiled', scope: 'deal', dealId, virtual: true, count: unfiled }];
        }
        const docs = (await (typeof api.readDealDocRows === 'function' ? api.readDealDocRows(dealId) : sb.from('documents').select('id, folder_id').eq('deal_id', dealId).then((r) => camel(ok(r))))) || [];
        return [...folders.map((f) => ({ ...f, count: docs.filter((d) => d.folderId === f.id).length })), { id: '', name: 'Unfiled', scope: 'deal', dealId, virtual: true, count: docs.filter((d) => !d.folderId).length }];
      }
      // Tab speed (Dec 3 2026): the folders and the file's documents are read together. The documents come from the same carried read the
      // Documents list uses (same table, same deal, same RLS), so the folder counts no longer cost a second documents read.
      const docsRead = Promise.resolve().then(() => (api && typeof api.readDealDocRows === 'function'
        ? api.readDealDocRows(dealId)
        : sb.from('documents').select('id, folder_id').eq('deal_id', dealId).then((r) => camel(ok(r))))).then((rows) => rows || []);
      const [folders, docs] = await Promise.all([folderRead, docsRead]);
      return [...folders.map((f) => ({ ...f, count: docs.filter((d) => d.folderId === f.id).length })), { id: '', name: 'Unfiled', scope: 'deal', dealId, virtual: true, count: docs.filter((d) => !d.folderId).length }];
    },
    async createFolder({ scope, dealId, name, staffOnly } = {}) {
      const u = await uid(); const n = String(name || '').trim(); if (!n) throw new Error('Folder name is required.');
      if (scope !== 'library' && scope !== 'deal') throw new Error('Unknown folder type.');
      return camel(ok(await sb.from('folders').insert({ scope, deal_id: scope === 'library' ? null : dealId, name: n, staff_only: scope === 'library' && !!staffOnly, created_by: u.id }).select().single()));
    },
    async renameFolder(id, name) {
      const n = String(name || '').trim(); if (!n) throw new Error('Folder name is required.');
      return camel(ok(await sb.from('folders').update({ name: n }).eq('id', id).select().single()));
    },
    async addLibraryDocument(folderId, file) {
      const f = camel(ok(await sb.from('folders').select('id, scope, staff_only').eq('id', folderId).single()));
      if (!f || f.scope !== 'library') throw new Error('Pick a Library folder.');
      return uploadDoc({ folderId, file, visibility: 'all' });
    },
    async updateDocumentMeta(id, patch = {}) {
      const row = {};
      if (patch.description != null) row.description = patch.description;
      if (patch.visibility != null) row.visibility = patch.visibility;
      if (patch.docType != null) row.doc_type = patch.docType;
      if (patch.wireInstructions != null) row.wire_instructions = patch.wireInstructions === true || patch.wireInstructions === 'on' || patch.wireInstructions === 'true';
      if (Object.keys(row).length) ok(await sb.from('documents').update(row).eq('id', id));
      return true;
    },
    async renameDocument(id, name) {
      const n = String(name || '').trim();
      if (!n) throw new Error('Enter a document name.');
      ok(await sb.rpc('rename_document', { p_document: id, p_name: n }));
      return true;
    },
    async moveDocument(id, folderId) { ok(await sb.from('documents').update({ folder_id: folderId || null }).eq('id', id)); return true; },
    async uploadForTask(taskId, file) {
      const t = camel(ok(await sb.from('tasks').select('id, deal_id, title, assigned_role, template_code, participant_id').eq('id', taskId).single()));
      const folders = camel(ok(await sb.from('folders').select('id, name').eq('deal_id', t.dealId).eq('name', 'IDs & personal'))) || [];
      let upload = file;
      if (t.templateCode === 'id_upload' && file && (file.field === 'id_front' || file.field === 'id_back')) {
        let personName = '';
        if (t.participantId) {
          const part = camel(ok(await sb.from('deal_participants').select('id, contact_id').eq('id', t.participantId).single()));
          if (part && part.contactId) {
            const c = camel(ok(await sb.from('contacts').select('first_name, last_name').eq('id', part.contactId).single()));
            personName = c ? `${c.firstName || ''} ${c.lastName || ''}`.trim() : '';
          }
        }
        upload = { ...file, name: idUploadStoredName({ field: file.field, personName, originalName: file.name, mimeType: file.mimeType }) };
      }
      const doc = await uploadDoc({ dealId: t.dealId, folderId: folders[0] ? folders[0].id : null, file: upload, visibility: taskUploadVisibility(t.assignedRole) });
      return { id: doc.id, name: doc.name };
    },
    async listSettlements(dealId) {
      const rows = camel(ok(await sb.from('settlements').select('id, deal_id, status, round, slots, location, note, confirmed_slot, history, created_by, created_at, confirmed_at').eq('deal_id', dealId).order('created_at', { ascending: false }))) || [];
      const ids = rows.map((r) => r.id);
      const resp = ids.length ? camel(ok(await sb.from('settlement_responses').select('*').in('settlement_id', ids))) || [] : [];
      const who = camel(ok(await sb.from('profiles').select('id, first_name, last_name'))) || [];
      const name = (id) => { const p = who.find((x) => x.id === id); return p ? full(p) : ''; };
      return rows.map((s) => ({ ...s, confirmedSlot: s.confirmedSlot == null ? null : s.confirmedSlot - 1, createdByName: name(s.createdBy),
        tokens: { buyer: '', seller: '' }, myLink: null, history: s.history || [],
        responses: resp.filter((r) => r.settlementId === s.id && r.round === s.round).map((r) => ({ ...r, picks: (r.picks || []).map((n) => n - 1) })) }));
    },
  };
}
