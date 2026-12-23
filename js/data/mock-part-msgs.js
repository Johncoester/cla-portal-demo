/* mock adapter: messages (with notifications) and the activity log (with filters). User admin lives in mock-part-admin.js (Admin flag only). */
import { withFileInbox } from './portal-threads.js?v=202612022000';
export function messagesActivity(x) {
  const { load, save, nid, needUser, notViewOnly, dealOr404, onDeal, fileRole, dealsFor, log, nameOf, roleOf, threadVisible, unreadIn, participantsOf, notify, clone, now, fail, str, docVisible, taskVisible, localDayOf, C } = x;
  const withPeople = (t) => ({ ...t, participants: withFileInbox(t, t.participantIds.map((id) => ({ id, name: nameOf(id), role: x.fileRoleText(id, t.dealId), wireOk: x.wireAllowed(id, t.dealId) }))) });
  // MF-111: CLA staff who can read a file inbox conversation join it when they reply (hosted: join_file_inbox_thread).
  // FF-137 (Francis, Dec 22 2026): a Preprocessor who replies in a conversation they can read but are not on joins it (hosted: preprocessor_reply).
  // Only when replying; reading never adds them. Mirrors public.preprocessor_reply.
  x.joinPreprocessorOnReply = (u, t) => { if (t && u && u.role === 'Preprocessor' && u.status !== 'disabled' && !t.participantIds.includes(u.id)) t.participantIds.push(u.id); };
  x.joinFileInbox = (u, t) => { if (t && t.fileInbox && x.isStaffView(u) && !t.participantIds.includes(u.id)) t.participantIds.push(u.id); };
  // MF-111: a Processor who is assigned to the file joins its inbox conversations (hosted: trigger deals_file_inbox_processor).
  x.joinProcessorToFileInbox = (dealId, profileId) => { if (!profileId) return; for (const t of load().threads) if (t.dealId === dealId && t.fileInbox && !t.participantIds.includes(profileId)) t.participantIds.push(profileId); };
  // WIRE INSTRUCTIONS (John, Nov 3): text that carries wire details never goes into a conversation that includes anyone who may not get them (an agent,
  // the seller side ...). Staff start a conversation with the buyer alone instead. Mirrored by the messages_wire_guard trigger (migration 29).
  x.wireTextGuard = (ids, dealId, text) => { if (!x.looksLikeWireDetails(text)) return; const no = [...new Set(ids)].filter((id) => !x.wireAllowed(id, dealId));
    if (no.length) fail(`${x.WIRE_BUYER_ONLY} This conversation includes ${no.map((id) => `${nameOf(id)} (${x.fileRoleText(id, dealId)})`).join(', ')}. Start a conversation with the buyer alone to send wire details.`); };
  // FF-133 (Francis, Dec 17 2026): when a buyer, seller or agent (or an agent's TC) starts a conversation, the file's Preprocessor is
  // added to it automatically (CC), unless none is assigned, it is the same person as the Processor, or they are already on it.
  // Being on the conversation is what lets them see it as a participant, reply, and get the new-message notifications. Same rule as the hosted trigger.
  const FF133_STARTERS = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC'];
  x.ff133AddPreprocessor = (t, u) => {
    if (!t || !u) return;
    const d = load(); const deal = d.deals.find((z) => z.id === t.dealId); const pre = deal && deal.preprocessorUserId;
    if (!pre || pre === deal.processorId || pre === u.id || t.participantIds.includes(pre)) return;
    const prof = d.profiles.find((z) => z.id === pre); if (!prof || prof.status !== 'active') return;
    if (x.isStaffView(u)) return;
    if (!x.fileRoles(u.id, t.dealId).some((r) => FF133_STARTERS.includes(r))) return;
    t.participantIds.push(pre);
  };
  const api = {
    // { wire: true }: only the people who may receive WIRE INSTRUCTIONS (CLA staff + the buyer clients on this file; never an agent). Every row says wireOk.
    async listMessageRecipients(dealId, { wire = false } = {}) {
      let u = needUser(); u = onDeal(u, dealId); const staff = x.isStaffView(u); const seen = new Set(); const rows = [];
      const profOf = (id) => load().profiles.find((p) => p.id === id) || {};
      const loginFor = (email, roles) => { const em = String(email || '').trim().toLowerCase(); if (!em) return null;
        return (load().profiles || []).find((p) => p.status === 'active' && String(p.email || '').toLowerCase() === em && roles.includes(p.role)) || null; };
      const add = (id, firstName, lastName, role, email) => { if (!id || id === u.id || seen.has(id)) return; if (!staff && String(id).startsWith('contact:')) return;
        if (!String(id).startsWith('contact:') && !x.canMessage(u, id, dealId)) return; if (wire && (String(id).startsWith('contact:') || !x.wireAllowed(id, dealId))) return;
        const who = String(id).startsWith('contact:') ? {} : profOf(id);
        const mail = String(email || who.email || '').trim();
        const staffRole = role === 'Processor' || role === 'Preprocessor' || (!String(id).startsWith('contact:') && (who.role === 'Processor' || who.role === 'Preprocessor'));
        if (!mail && (staffRole || String(id).startsWith('contact:'))) return;
        seen.add(id); rows.push({ id, firstName: firstName || who.firstName || '', lastName: lastName || who.lastName || '', email: mail, role: role || x.fileRoleText(id, dealId), side: String(id).startsWith('contact:') ? null : x.personSide(id, dealId), wireOk: String(id).startsWith('contact:') ? false : x.wireAllowed(id, dealId) }); };
      for (const p of participantsOf(dealId, u)) { if (p.removed || !p.contact) continue; const c = p.contact;
        let pid = c.profileId || null; let email = c.email || '';
        if (!pid && (p.role === 'Processor' || p.role === 'Preprocessor')) { const hit = loginFor(c.email, ['Processor', 'Preprocessor']); if (hit) { pid = hit.id; email = hit.email; } }
        add(pid || (staff ? `contact:${c.id}` : null), pid ? '' : c.firstName, pid ? '' : c.lastName, p.role, email); }
      const deal = load().deals.find((z) => z.id === dealId);
      if (deal) { add(deal.processorId, '', '', 'Processor', profOf(deal.processorId).email);
        add(deal.preprocessorUserId, '', '', 'Preprocessor', profOf(deal.preprocessorUserId).email);
        add(deal.tcUserId, '', '', 'Transaction Coordinator', profOf(deal.tcUserId).email); }
      for (const s of load().dealSalesPeople || []) if (s.dealId === dealId) { const p = load().profiles.find((z) => z.id === s.salesId); if (p) add(p.id, p.firstName, p.lastName, p.role); }
      if (u.role === 'Transaction Coordinator') add(u.id, u.firstName, u.lastName, u.role);
      let out = rows.filter((r) => r.id !== u.id);
      const onFile = x.fileRoles(u.id, dealId);
      const agentHere = onFile.some((r) => /Agent$/.test(r));
      const pureBuyer = !staff && onFile.includes('Client-Buyer') && !agentHere;
      const pureSeller = !staff && onFile.includes('Client-Seller') && !onFile.includes('Client-Buyer') && !agentHere;
      if (pureBuyer || pureSeller) {
        const agentRole = pureBuyer ? 'Buyer Agent' : 'Listing Agent';
        const d = load();
        const agentIds = new Set(d.participants.filter((p) => p.dealId === dealId && p.role === agentRole).map((p) => { const c = d.contacts.find((z) => z.id === p.contactId); return c && c.profileId; }).filter(Boolean));
        const sideTeams = new Set((d.teamMembers || []).filter((m) => m.memberRole === 'agent' && agentIds.has(m.profileId)).map((m) => m.teamId));
        const sideTcs = new Set((d.teamMembers || []).filter((m) => m.memberRole === 'coordinator' && sideTeams.has(m.teamId)).map((m) => m.profileId));
        out = out.filter((r) => r.email && (r.role === 'Processor' || r.role === agentRole || (r.role === 'Transaction Coordinator' && sideTcs.has(r.id))));
      }
      return clone(out);
    },
    async listThreads(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const d = load();
      return clone(d.threads.filter((t) => t.dealId === dealId && threadVisible(u, t)).map((t) => {
        const ms = d.messages.filter((m) => m.threadId === t.id); const last = ms[ms.length - 1];
        return { ...withPeople(t), count: ms.length, lastAt: last ? last.createdAt : t.createdAt, lastBody: last ? last.body : '', lastFrom: last ? nameOf(last.authorId) : '', hasFiles: ms.some((m) => (m.attachmentIds || []).some((id) => { const z = d.documents.find((q) => q.id === id); return z && docVisible(u, z); })), taskId: t.taskId || null, unread: unreadIn(u, t) };
      }).sort((a, b) => b.lastAt.localeCompare(a.lastAt)));
    },
    async getThread(id) {
      let u = needUser(); const d = load(); const t = d.threads.find((z) => z.id === id) || fail('Conversation not found.'); u = onDeal(u, t.dealId); if (!threadVisible(u, t)) fail('Conversation not found.');
      return clone({ ...withPeople(t), messages: d.messages.filter((m) => m.threadId === id).map((m) => ({ ...m, authorName: nameOf(m.authorId), mine: m.authorId === u.id })) });
    },
    async createThread(dealId, opts) { return api.createThreadChoice(dealId, opts, false); },
    // FF-137 (Francis, Dec 21 2026): a buyer or seller starts a conversation without the file's Preprocessor (they unticked the checkbox).
    // Same as createThread in every other way. Mirrors public.create_thread_without_preprocessor.
    async createThreadWithoutPreprocessor(dealId, opts) { return api.createThreadChoice(dealId, opts, true); },
    async createThreadChoice(dealId, { subject, participantIds, body }, skipPre) {
      let u = needUser(); u = onDeal(u, dealId); notViewOnly(u); const d = load();
      const allowed = new Set((await api.listMessageRecipients(dealId)).map((p) => p.id)); const ids = [...new Set((participantIds || []).filter((i) => allowed.has(i)))];
      if ((participantIds || []).some((i) => !allowed.has(i) && i !== u.id)) fail('You can message CLA Title staff and people on your own side of this order only.');
      if (!ids.length) fail('Pick at least one recipient on this order.'); if (!str(body, 4000)) fail('Write a message first.');
      const profiles = ids.filter((i) => !String(i).startsWith('contact:')); const externals = ids.filter((i) => String(i).startsWith('contact:'));
      if (externals.length && !x.isStaffView(u)) fail('You can message CLA Title staff and people on your own side of this order only.');
      if (profiles.length && x.mixedSides([u.id, ...profiles], dealId)) fail('A conversation can include CLA Title staff and ONE side of the order (buyer side or seller side), not both. Start a separate conversation for each side.');
      x.wireTextGuard([u.id, ...profiles], dealId, `${str(subject, 150)}\n${str(body, 4000)}`);
      if (externals.length) { for (const id of externals) { const c = d.contacts.find((z) => z.id === id.slice(8)); if (!c) fail('That contact is not on this order.');
        d.outbox.push({ id: nid('ob'), channel: 'email', status: 'queued', toEmail: c.email || '', toName: `${c.firstName} ${c.lastName}`.trim(), subject: str(subject, 150) || 'New conversation', body: str(body, 4000), dealId, createdBy: u.id, createdAt: now(), sentAt: null }); } }
      // FF-137: only a buyer or seller can leave the Preprocessor out; agents and their TCs keep the FF-133 automatic CC.
      const clientHere = !x.isStaffView(u) && x.fileRoles(u.id, dealId).some((r) => r === 'Client-Buyer' || r === 'Client-Seller');
      // Review note on PR 701: when the buyer or seller leaves the Preprocessor out, drop them even if they were listed as a recipient
      // (unless the Preprocessor is also the Processor, who the conversation goes to).
      const qd = d.deals.find((z) => z.id === dealId); const preOut = skipPre && clientHere && qd && qd.preprocessorUserId && qd.preprocessorUserId !== qd.processorId ? qd.preprocessorUserId : null;
      const kept = preOut ? profiles.filter((i) => i !== preOut) : profiles;
      if (profiles.length && !kept.length && !externals.length) fail('Pick at least one recipient on this order.');
      const t = { id: nid('th'), dealId, subject: str(subject, 150) || 'New conversation', createdBy: u.id, createdAt: now(), participantIds: [u.id, ...kept] };
      if (!(skipPre && clientHere)) x.ff133AddPreprocessor(t, u);   // FF-133
      d.threads.push(t); d.messages.push({ id: nid('m'), threadId: t.id, authorId: u.id, body: str(body, 4000), createdAt: now() }); d.reads.push({ threadId: t.id, profileId: u.id, at: now() });
      log(dealId, u.id, 'message.thread', 'thread', t.id, `Started conversation: ${t.subject}`);
      notify(t.participantIds, { kind: 'message', dealId, title: `New conversation from ${nameOf(u.id)}: ${t.subject}`, link: `#/deals/${dealId}/inbox/${t.id}` }, u.id); save(); return clone(t);
    },
    // MF-111 (Matt, Dec 2): a buyer, seller or agent writes to the CLA Title inbox of a file that has no Processor yet.
    // The conversation has only the sender on it; Processor, Preprocessor, Admin and Transaction Coordinator already read every conversation on a file.
    async createFileInboxThread(dealId, { subject, body }) {
      let u = needUser(); u = onDeal(u, dealId); notViewOnly(u); const d = load(); const deal = d.deals.find((z) => z.id === dealId) || fail('Order not found.');
      if (x.isStaffView(u)) fail('CLA Title staff pick who to message from the To list.');
      if (!x.fileRoles(u.id, dealId).some((r) => ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent'].includes(r))) fail('You are not on this order.');
      if (deal.processorId) fail('This file now has a Processor. Close this window and start the conversation again.');
      if (!str(body, 4000)) fail('Write a message first.');
      const t = { id: nid('th'), dealId, subject: str(subject, 150) || 'New conversation', createdBy: u.id, createdAt: now(), participantIds: [u.id], fileInbox: true };
      d.threads.push(t); d.messages.push({ id: nid('m'), threadId: t.id, authorId: u.id, body: str(body, 4000), createdAt: now() }); d.reads.push({ threadId: t.id, profileId: u.id, at: now() });
      log(dealId, u.id, 'message.thread', 'thread', t.id, `Started conversation: ${t.subject}`); save(); return clone(t);
    },
    async postMessage(threadId, body) {
      let u = needUser(); const d = load(); const t = d.threads.find((z) => z.id === threadId) || fail('Conversation not found.'); u = onDeal(u, t.dealId); notViewOnly(u);
      if (threadVisible(u, t)) x.joinFileInbox(u, t);
      if (!threadVisible(u, t) || (!t.participantIds.includes(u.id) && u.role !== 'Preprocessor')) fail('You are not part of this conversation.');   // FF-137: a Preprocessor may reply where they can read
      // Matches private.thread_postable: a sideless member of an existing thread can still reply.
      if (!x.isStaffView(u) && !t.staffCoordinated && x.personSide(u.id, t.dealId) != null && t.participantIds.some((pid) => pid !== u.id && !x.canMessage(u, pid, t.dealId))) fail('This conversation includes the other side of the order. Ask CLA Title to start a separate conversation for your side.');
      const text = str(body, 4000); if (!text) fail('Write a message first.'); x.wireTextGuard(t.participantIds, t.dealId, text);
      if (!t.participantIds.includes(u.id) && threadVisible(u, t)) x.joinPreprocessorOnReply(u, t);   // FF-137: only once the reply is checked
      const m = { id: nid('m'), threadId, authorId: u.id, body: text, createdAt: now() }; d.messages.push(m);
      log(t.dealId, u.id, 'message.posted', 'thread', threadId, `Message in: ${t.subject}`);
      notify(t.participantIds, { kind: 'message', dealId: t.dealId, title: `New message from ${nameOf(u.id)}: ${t.subject}`, link: `#/deals/${t.dealId}/inbox/${t.id}` }, u.id); await api.markThreadRead(threadId); save(); return clone(m);
    },
    async markThreadRead(threadId) {
      let u = needUser(); const d = load(); let r = d.reads.find((z) => z.threadId === threadId && z.profileId === u.id);
      if (!r) { r = { threadId, profileId: u.id, at: '' }; d.reads.push(r); } r.at = new Date(Date.now() + 1).toISOString();
      // MF-155: the same as the hosted adapter: this person's unread message notifications for this conversation are marked read
      (d.notifications || []).forEach((n) => { if (n.profileId === u.id && n.kind === 'message' && !n.readAt && String(n.link || '').endsWith('/' + threadId)) n.readAt = r.at; });
      save();
    },
    // ---------- Activity log (read-only; written by the actions above). Filters: action prefix, actor, date range, text. ----------
    // dealId given: that order's log (not for clients). No dealId: the whole log (processor and Admin only).
    async listActivity(dealId, f = {}) {
      let u = needUser(); let ids;
      if (dealId) { u = onDeal(u, dealId); ids = new Set([dealId]); }   // outside users: their role ON THIS FILE decides (a client on this file cannot)
      else { if (!(C.runsOrders(u) || u.isAdmin)) fail('The full activity log is for the processor and Admin.'); ids = null; }
      // ACTIVITY LOG = CLA staff only (Matt, Oct 31): processor + Admin see everything; TC / Sales Person / Sales Team keep their order log (filtered below).
      // Every outside user (buyers, sellers, agents; self-represented too) is refused, in the UI and here. Mirrored by RLS activity_select (migration 13).
      if (!x.isStaffView(u)) fail('The activity log is for CLA Title staff only.');
      const d = load(); const deals = new Map(d.deals.map((q) => [q.id, q]));
      // Entries about things this viewer cannot open (staff-only / other-side documents, conversations they are not in, hidden tasks) are left out,
      // otherwise the log leaks file names and subjects. Processor and Admin see everything.
      const full = C.runsOrders(u) || u.isAdmin;
      const canSee = (a) => { if (full) return true;
        if (a.entity === 'document') { const z = d.documents.find((q) => q.id === a.entityId); return !z || docVisible(u, z); }
        if (a.entity === 'thread') { const t = d.threads.find((q) => q.id === a.entityId); return !t || threadVisible(u, t); }
        if (a.entity === 'task') { const t = d.tasks.find((q) => q.id === a.entityId); return !t || taskVisible(u, t); }
        return true; };
      const base = d.activity.filter((a) => (ids ? ids.has(a.dealId) : (u.isAdmin || a.dealId !== null || a.actorId === u.id)) && canSee(a));
      const q = str(f.q, 100).toLowerCase();
      const items = base.filter((a) => (!f.type || a.action.split('.')[0] === f.type) && (!f.actorId || a.actorId === f.actorId)
        && (!f.from || localDayOf(a.createdAt) >= f.from) && (!f.to || localDayOf(a.createdAt) <= f.to) && (!q || a.detail.toLowerCase().includes(q)))
        .map((a) => ({ ...a, actorName: nameOf(a.actorId), actorRole: x.fileRoleText(a.actorId, a.dealId), fileNumber: a.dealId ? (deals.get(a.dealId) || {}).fileNumber : '' }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return clone({ items: items.slice(0, 300), total: items.length,
        types: [...new Set(base.map((a) => a.action.split('.')[0]))].sort(),
        actors: [...new Set(base.map((a) => a.actorId))].map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name)) });
    },
  };
  return api;
}
