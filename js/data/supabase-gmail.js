/* [SUPABASE] Gmail phase 1 (John, Nov 9; migration 20261109200000). The edge functions do all Google work; the page never holds a token.
 *   gmail-oauth-start (start | disconnect), gmail-send (also dryRun), gmail-sync (Check for replies). Reads: gmail_my_context(), list_deal_emails (CONNECT-6; table RLS on deal_emails stays staff-only).
 * File email templates (migration 20261109220000): Admin > Email Templates + "Use template" on a file Email tab. Not CRM templates. */
import { SEED_SHARED as FILE_EMAIL_SEED, cleanTemplateInput, participantsFromContacts } from './file-email-templates.js?v=202611291500';
import { browserStorage, countUnreadEmails, countsFromOpenOrderMail, gmailUnreadByDeal, laterIso, localCursorMap, mergeMailUnread, portalUnreadByDeal, readLocalCursor, readLocalMessageIds, relationMissing, writeLocalCursor, writeLocalMessageRead } from './file-email-unread.js?v=202611314520';

async function paged(make) {
  const size = 1000;
  const all = [];
  for (let from = 0; from < 10000; from += size) {
    const res = await make().range(from, from + size - 1);
    if (res.error) return { data: null, error: res.error };
    const rows = res.data || [];
    all.push(...rows);
    if (rows.length < size) return { data: all, error: null };
  }
  return { data: all, error: null };
}

async function portalUnreadMap(sb, camel, userId) {
  const partsRes = await sb.from('thread_participants').select('thread_id,last_read_at').eq('profile_id', userId);
  if (partsRes.error) return {};
  const parts = camel(partsRes.data) || [];
  const ids = parts.map((p) => p.threadId).filter(Boolean);
  if (!ids.length) return {};
  const threads = [];
  const messages = [];
  for (let i = 0; i < ids.length; i += 80) {
    const slice = ids.slice(i, i + 80);
    const [tRes, mRes] = await Promise.all([
      sb.from('threads').select('id,deal_id').in('id', slice),
      sb.from('messages').select('thread_id,created_at,author_id').in('thread_id', slice).limit(5000),
    ]);
    if (tRes.error || mRes.error) return {};
    threads.push(...(camel(tRes.data) || []));
    messages.push(...(camel(mRes.data) || []));
  }
  return portalUnreadByDeal({ parts, threads, messages, userId });
}

async function portalUnreadForDeal(sb, camel, userId, dealId) {
  const threadsRes = await sb.from('threads').select('id,deal_id').eq('deal_id', dealId);
  if (threadsRes.error) return 0;
  const threads = camel(threadsRes.data) || [];
  const ids = threads.map((t) => t.id).filter(Boolean);
  if (!ids.length) return 0;
  const [partsRes, msgRes] = await Promise.all([
    sb.from('thread_participants').select('thread_id,last_read_at').eq('profile_id', userId).in('thread_id', ids),
    sb.from('messages').select('thread_id,created_at,author_id').in('thread_id', ids).limit(5000),
  ]);
  if (partsRes.error || msgRes.error) return 0;
  const map = portalUnreadByDeal({ parts: camel(partsRes.data) || [], threads, messages: camel(msgRes.data) || [], userId });
  return map[dealId] || 0;
}

async function gmailUnreadMap(sb, camel, userId) {
  const res = await paged(() => sb.from('deal_emails').select('id,deal_id,sent_at,sent_by,direction,mailbox_profile_id').order('sent_at', { ascending: false }));
  if (res.error) return {};
  let reads = [];
  try {
    const r = await sb.from('deal_email_reads').select('deal_id,read_at').eq('profile_id', userId).limit(5000);
    if (!r.error && r.data) reads = camel(r.data) || [];
  } catch (e) { reads = []; }
  const readIds = await messageReadIds(sb, camel, userId);
  return gmailUnreadByDeal(camel(res.data) || [], reads, { userId, localReadAt: localCursorMap(browserStorage(), userId), readIds });
}

async function messageReadIds(sb, camel, userId, dealId) {
  const local = readLocalMessageIds(browserStorage(), userId);
  try {
    let q = sb.from('deal_email_message_reads').select('email_id').eq('profile_id', userId);
    if (dealId) q = q.eq('deal_id', dealId);
    const r = await q.limit(10000);
    if (r.error) {
      if (!relationMissing(r.error)) return local;
      return local;
    }
    for (const row of camel(r.data) || []) {
      const id = row.emailId || row.email_id;
      if (id) local.add(id);
    }
  } catch (e) { /* table missing or a test double */ }
  return local;
}

async function e2eCall(sb, body) {
  const res = await sb.functions.invoke('e2e-gmail-oauth', { body });
  if (res.error) {
    let msg = 'The setup page did not answer.';
    try {
      const j = await res.error.context.json();
      if (j && typeof j.error === 'string' && j.error.length < 240 && !/ya29\.|client_secret|access_token|refresh_token/i.test(j.error)) msg = j.error;
    } catch (e) { /* keep the generic line */ }
    throw new Error(msg);
  }
  return res.data || {};
}

export function gmailSupabase({ sb, ok, camel, confirmedId = null, ownerKey = null, writeSerial = null }) {
  const call = async (name, body) => {
    const res = await sb.functions.invoke(name, { body });
    if (res.error) {
      let msg = 'The Gmail service did not answer. Nothing was sent.'; let extra = {};
      try { const j = await res.error.context.json(); if (j && typeof j.error === 'string' && j.error.length < 600) { msg = j.error; extra = j; } } catch (e) { /* keep the generic line */ }
      const err = new Error(msg); err.refused = Array.isArray(extra.refused) ? extra.refused : []; err.connectGmail = extra.connectGmail === true; err.to = typeof extra.to === 'string' ? extra.to : ''; throw err;
    }
    return res.data || {};
  };
  const uid = async () => (await sb.auth.getUser()).data.user.id;
  const thisUser = async () => {
    try { const { data } = await sb.auth.getUser(); return (data && data.user && data.user.id) || ''; }
    catch (e) { return ''; }
  };
  // Boot speed (Dec 3 2026): the unread counts and read cursors only need the id this page was opened for, which the adapter
  // already confirmed for this navigation. getUser() held the client's auth lock for a server round trip, twice per file page,
  // and every other read waited. With no confirmed id it is asked as before. Marking mail read still asks the server who this is.
  // Reload speed (Dec 3 2026): the file's Gmail list and the Email unread count asked list_deal_emails for the same file at the same moment.
  // A call made while the same person's same read is still in flight now shares it. Nothing is kept once it answers.
  // The share key is the carry owner (signed-in person plus View-as / demo state) and the write count, so a demo start or stop, or a
  // send that finishes while the first read is still in flight, never hands the other view or a stale list to the next caller.
  // The adapter also clears this map on View-as changes, sign-out and writes.
  const listFlight = new Map();
  const dropDealEmailListFlight = () => { listFlight.clear(); };
  const listDealEmailsRpc = (dealId) => {
    const who = typeof confirmedId === 'function' ? confirmedId() || '' : '';
    if (!who) return Promise.resolve().then(() => sb.rpc('list_deal_emails', { p_deal: dealId }));   // no confirmed person: never shared
    const owner = typeof ownerKey === 'function' ? (ownerKey() || '') : who;
    if (!owner) return Promise.resolve().then(() => sb.rpc('list_deal_emails', { p_deal: dealId }));
    const wr = typeof writeSerial === 'function' ? String(writeSerial() || 0) : '0';
    const key = owner + '|' + dealId + '|' + wr;
    let f = listFlight.get(key);
    if (!f) {
      f = Promise.resolve(sb.rpc('list_deal_emails', { p_deal: dealId }));
      listFlight.set(key, f);
      const drop = () => { if (listFlight.get(key) === f) listFlight.delete(key); };
      f.then(drop, drop);
    }
    return f;
  };
  const readerId = async () => { const id = typeof confirmedId === 'function' ? confirmedId() : ''; return id || thisUser(); };
  const cursorFor = async (dealId, userId) => {
    let server = '';
    let persisted = false;
    try {
      const res = await sb.from('deal_email_reads').select('read_at').eq('profile_id', userId).eq('deal_id', dealId).maybeSingle();
      if (!res.error) { persisted = true; server = (res.data && (res.data.read_at || res.data.readAt)) || ''; }
    } catch (e) { persisted = false; }
    return { readAt: laterIso(server, readLocalCursor(browserStorage(), userId, dealId)), persisted };
  };
  return {
    dropDealEmailListFlight,
    // GMAIL-ONLY-D: this file's automatic emails with their status and reason (outbox_select RLS: admins, and processors / preprocessors / TCs on their files)
    async listDealOutbox(dealId) {
      return camel(ok(await sb.from('outbox').select('id, status, status_reason, send_blocked, to_email, to_name, subject, task_id, kind, template_key, created_at, processed_at, sent_at')
        .eq('deal_id', dealId).order('created_at', { ascending: false }).limit(100))) || [];
    },
    // GMAIL-ONLY-C: Admin > Gmail Status (the database refuses anyone who is not an Admin or Super admin)
    async listStaffGmailStatus() { return camel(ok(await sb.rpc('admin_gmail_status'))) || []; },
    // GMAIL-ONLY-A: the banner when emails on my files failed because my Gmail is not connected (database decides; missing function = no banner)
    async gmailSendProblem() {
      const res = await sb.rpc('gmail_send_problem');
      if (res.error) return { notSending: false, failed: 0 };
      return res.data || { notSending: false, failed: 0 };
    },
    // MF-176 Mail Boss: one paged read of incoming file emails across files. The database checks the role (public.mail_boss_list)
    // and refuses anyone outside CLA operations. Never reads body_html. Missing function (database file not applied yet) = empty list.
    async mailBossList({ limit = 50, before = null } = {}) {
      const args = { p_limit: limit };
      if (before && before.sentAt) { args.p_before_sent_at = before.sentAt; args.p_before_id = before.id || null; }
      const res = await sb.rpc('mail_boss_list', args);
      if (res.error) {
        if (relationMissing(res.error)) return [];
        const err = new Error(res.error.code === '42501' ? 'Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.' : 'The Mail Boss list could not be loaded.');
        err.mailBossRefused = res.error.code === '42501';
        throw err;
      }
      return camel(res.data) || [];
    },
    // MF-189: the same list with filters, sorting and search, plus the processor choices when asked, in one call.
    // If that database function is missing, the plain MF-176 list is used and the page hides the filters.
    async mailBossSearch({ limit = 50, offset = 0, search = '', unread = false, status = '', processor = '', sort = 'newest', withProcessors = false } = {}) {
      const res = await sb.rpc('mail_boss_search', { p_limit: limit, p_offset: offset, p_search: search || null, p_unread: !!unread, p_status: status || null,
        p_processor: processor && processor !== 'none' ? processor : null, p_unassigned: processor === 'none', p_sort: sort, p_with_processors: !!withProcessors });
      if (res.error) {
        if (relationMissing(res.error)) return { rows: [], processors: null, unsupported: true };
        const err = new Error(res.error.code === '42501' ? 'Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.' : 'The Mail Boss list could not be loaded.');
        err.mailBossRefused = res.error.code === '42501';
        throw err;
      }
      const d = res.data || {};
      return { rows: camel(d.rows) || [], processors: d.processors || null };
    },
    async getGmailStatus() {
      const c = ok(await sb.rpc('gmail_my_context')) || {};
      return { available: true, allowed: !!c.allowed, viewAs: !!c.viewAs, connected: !!c.mailbox, mailbox: c.mailbox || null, status: c.mailboxStatus || null,
        signatureHtml: c.signatureHtml || '', lastSyncAt: c.lastSyncAt || null, firstName: c.firstName || '', lastName: c.lastName || '', role: c.role || '',
        signatureSource: c.signatureSource || '', signatureSyncedAt: c.signatureSyncedAt || null, signatureScope: !!c.signatureScope };
    },
    async connectGmail() {
      const r = await call('gmail-oauth-start', { action: 'start' });
      if (!r.url || !/^https:\/\/accounts\.google\.com\//.test(r.url)) throw new Error('Google sign-in did not start.');
      return r.url;
    },
    async disconnectGmail() { return call('gmail-oauth-start', { action: 'disconnect' }); },
    async refreshGmailSignature() { return call('gmail-oauth-start', { action: 'refresh_signature' }); },
    async saveGmailSignature(htmlText) { ok(await sb.rpc('gmail_set_signature', { p_html: String(htmlText || '') })); return true; },
    async listDealEmails(dealId) {
      // CONNECT-6: Messages (and the Email tab) read through list_deal_emails so a party can see
      // mail they are on, without opening the staff-only deal_emails table (bcc stays hidden).
      // If the database file is not applied yet, staff still fall back to the table.
      if (typeof sb.rpc === 'function') {
        try {
          const res = await listDealEmailsRpc(dealId);
          if (!res.error) return camel(res.data) || [];
          if (!relationMissing(res.error)) return [];
        } catch (e) { if (!relationMissing(e)) return []; }
      }
      return camel(ok(await sb.from('deal_emails').select('*').eq('deal_id', dealId).order('sent_at', { ascending: false }).limit(300))) || [];
    },
    async sendDealEmail(input = {}) {
      return call('gmail-send', { dealId: input.dealId, to: input.to || [], cc: input.cc || [], bcc: input.bcc || [], subject: input.subject || '', html: input.html || '',
        documentIds: input.documentIds || [], uploadIds: input.uploadIds || [], pendingUploads: input.pendingUploads || [], templateKey: input.templateKey || null, replyToEmailId: input.replyToEmailId || null, dryRun: input.dryRun === true });
    },
    async checkGmailReplies() { return call('gmail-sync', { mode: 'user' }); },
    async e2eGmailStatus() { return e2eCall(sb, { action: 'status' }); },
    async e2eGmailSaveClient(clientId, clientSecret) { return e2eCall(sb, { action: 'save', clientId, clientSecret }); },
    async e2eGmailConsentLink() { return e2eCall(sb, { action: 'link' }); },
    async e2eGmailReopen() { return e2eCall(sb, { action: 'reopen' }); },
    // Portal invite email (Nov 9): gmail-send builds the email from the invite row and sends it from the inviter's own Gmail. Never throws:
    // the page always gets an outcome and keeps the copy link on screen when it was not sent.
    // A 200 body with sent:false still carries the reason (the role suite's no-send answer is one of these). Dropping it made the dialog look like a silent copy link.
    async sendInviteEmail({ kind, token } = {}) {
      try {
        const r = await call('gmail-send', { invite: { kind, token } });
        const sent = r.sent === true;
        const error = sent ? '' : (typeof r.error === 'string' && r.error.trim() ? r.error.trim() : 'The invite was not emailed.');
        return { sent, to: r.to || '', from: r.from || '', subject: r.subject || '', error, connectGmail: r.connectGmail === true, refused: Array.isArray(r.refused) ? r.refused : [] };
      } catch (e) { return { sent: false, to: e.to || '', from: '', subject: '', error: e.message || 'The invite was not emailed.', connectGmail: !!e.connectGmail, refused: e.refused || [] }; }
    },
    async listFileEmailTemplates({ includeInactive = false } = {}) {
      let q = sb.from('email_templates').select('*').order('name');
      if (!includeInactive) q = q.eq('active', true);
      return camel(ok(await q)) || [];
    },
    async getFileEmailTemplate(id) {
      const row = camel(ok(await sb.from('email_templates').select('*').eq('id', id).maybeSingle()));
      if (!row) throw new Error('Template not found.');
      return row;
    },
    async createFileEmailTemplate(input = {}) {
      const v = cleanTemplateInput(input); const id = await uid();
      const row = { name: v.name, subject: v.subject, body_html: v.bodyHtml, scope: 'shared', category: v.category || '', active: v.active,
        owner_profile_id: null, attach_doc_types: v.attachDocTypes || [], default_recipient_roles: v.defaultRecipientRoles || [], default_cc_roles: v.defaultCcRoles || [],
        created_by: id, updated_by: id, updated_at: new Date().toISOString() };
      return camel(ok(await sb.from('email_templates').insert(row).select('*').single()));
    },
    async updateFileEmailTemplate(id, input = {}) {
      const v = cleanTemplateInput(input); const me = await uid();
      const patch = { name: v.name, subject: v.subject, body_html: v.bodyHtml, category: v.category || '', active: v.active, scope: 'shared',
        owner_profile_id: null, attach_doc_types: v.attachDocTypes || [], default_recipient_roles: v.defaultRecipientRoles || [], default_cc_roles: v.defaultCcRoles || [],
        updated_by: me, updated_at: new Date().toISOString() };
      return camel(ok(await sb.from('email_templates').update(patch).eq('id', id).select('*').single()));
    },
    async duplicateFileEmailTemplate(id, { name } = {}) {
      const src = camel(ok(await sb.from('email_templates').select('*').eq('id', id).maybeSingle()));
      if (!src) throw new Error('Template not found.');
      const me = await uid();
      const row = { name: String(name || `Copy of ${src.name}`).slice(0, 120), subject: src.subject || '', body_html: src.bodyHtml || '',
        scope: 'shared', owner_profile_id: null, category: src.category || '', active: true,
        attach_doc_types: src.attachDocTypes || src.attach_doc_types || [], default_recipient_roles: src.defaultRecipientRoles || src.default_recipient_roles || [], default_cc_roles: src.defaultCcRoles || src.default_cc_roles || [],
        created_by: me, updated_by: me, updated_at: new Date().toISOString() };
      return camel(ok(await sb.from('email_templates').insert(row).select('*').single()));
    },
    async setFileEmailTemplateActive(id, active = false) {
      const me = await uid();
      return camel(ok(await sb.from('email_templates').update({ active: !!active, updated_by: me, updated_at: new Date().toISOString() }).eq('id', id).select('*').single()));
    },
    // Email tab uses readFileShell (participants: []). Load parties + processor profile email for template merge only — does not change the shell or reintroduce processor enrichment on every deal read.
    async loadDealEmailContext(dealId) {
      const [contacts, entities, dealRow] = await Promise.all([
        sb.rpc('deal_contacts', { p_deal: dealId }),
        sb.rpc('deal_entities', { p_deal: dealId }),
        sb.from('deals').select('processor_id').eq('id', dealId).maybeSingle(),
      ]);
      const participants = participantsFromContacts(ok(contacts) || [], ok(entities) || []);
      const deal = camel(ok(dealRow)) || {};
      let processorEmail = ''; let processorName = '';
      if (deal.processorId) {
        const p = camel(ok(await sb.from('profiles').select('email, first_name, last_name').eq('id', deal.processorId).maybeSingle())) || {};
        processorEmail = String(p.email || '').trim();
        processorName = `${p.firstName || ''} ${p.lastName || ''}`.trim();
      }
      return { participants, processorEmail, processorName, processorId: deal.processorId || null };
    },
    // Open Orders icon: portal threads this person is on, plus Gmail on files they can already open.
    // A missing deal_email_reads table (migration not applied) leaves Gmail unread on the browser cursor. Never throws.
    async orderMailUnread() {
      const id = await readerId();
      if (!id) return {};
      const local = localCursorMap(browserStorage(), id);
      if (typeof sb.rpc === 'function') {
        try {
          const res = await sb.rpc('open_order_mail', { p_local: local });
          if (!res.error && Array.isArray(res.data)) return countsFromOpenOrderMail(res.data);
          if (res.error && !relationMissing(res.error)) return {};
        } catch (e) { if (!relationMissing(e)) return {}; }
      }
      const [portal, gmail] = await Promise.all([
        portalUnreadMap(sb, camel, id).catch(() => ({})),
        gmailUnreadMap(sb, camel, id).catch(() => ({})),
      ]);
      return mergeMailUnread(portal, gmail);
    },
    async filePortalUnread(dealId) {
      const id = await readerId();
      if (!id || !dealId) return 0;
      try { return await portalUnreadForDeal(sb, camel, id, dealId); }
      catch (e) { return 0; }
    },
    async emailReadCursor(dealId) {
      const id = await readerId();
      if (!id || !dealId) return { readAt: '', persisted: false };
      return cursorFor(dealId, id);
    },
    async emailReadIds(dealId) {
      const id = await readerId();
      if (!id) return [];
      return [...await messageReadIds(sb, camel, id, dealId)];
    },
    async fileEmailUnreadCount(dealId) {
      const id = await readerId();
      if (!id || !dealId) return 0;
      try {
        // Tab speed (Dec 3 2026): the email list, the read cursor and the read marks are three separate reads; run them together, not one after another.
        // An empty list is the answer; the staff table is read only when list_deal_emails itself failed (not applied yet).
        const listedP = typeof sb.rpc === 'function'
          ? listDealEmailsRpc(dealId).then((listed) => (!listed.error ? { rows: camel(listed.data) || [] } : { rows: [], failed: true }), () => ({ rows: [], failed: true }))
          : Promise.resolve({ rows: [], failed: true });
        const [listed, cursor, readIds] = await Promise.all([listedP, cursorFor(dealId, id), messageReadIds(sb, camel, id, dealId)]);
        let emails = listed.rows;
        if (listed.failed) {
          const res = await sb.from('deal_emails').select('id,deal_id,sent_at,sent_by,direction,mailbox_profile_id').eq('deal_id', dealId).order('sent_at', { ascending: false }).limit(500);
          if (res.error) return 0;
          emails = camel(res.data) || [];
        }
        return countUnreadEmails(emails, { userId: id, readAt: cursor.readAt, readIds });
      } catch (e) { return 0; }
    },
    // MF-079: mark one message read for this person. Does not mark the rest of the file.
    async markDealEmailRead(dealId, emailId) {
      const id = await thisUser();
      if (!id || !dealId || !emailId) return { saved: false, local: false };
      let saved = false;
      try {
        const res = await sb.rpc('mark_deal_email_read', { p_email: emailId, p_deal: dealId });
        saved = !res.error;
        if (res.error && !relationMissing(res.error)) saved = false;
      } catch (e) { saved = false; }
      return { saved, local: writeLocalMessageRead(browserStorage(), id, emailId) };
    },
    // FF-135 (Francis, Dec 18 2026): opening an email conversation in Messages clears this person's unread bell notifications for it
    // (same as MF-155 for in-portal conversations). Own rows only (notifications_update is profile_id = effective_uid); exact link match,
    // because an email conversation id contains '%' escapes that a LIKE pattern would treat as wildcards.
    async markEmailThreadNotificationsRead(dealId, threadId) {
      const id = await thisUser();
      if (!id || !dealId || !String(threadId || '').startsWith('gmail:')) return { saved: false };
      try {
        const res = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('profile_id', id).eq('kind', 'message').is('read_at', null)
          .eq('link', '#/deals/' + dealId + '/inbox/' + threadId);
        return { saved: !res.error };
      } catch (e) { return { saved: false }; }
    },
    // Kept for older callers. MF-079 no longer uses this when the Email tab opens.
    async markDealEmailsRead(dealId) {
      const id = await thisUser();
      if (!id || !dealId) return { saved: false, local: false };
      const at = new Date().toISOString();
      let saved = false;
      try {
        const res = await sb.from('deal_email_reads').upsert({ profile_id: id, deal_id: dealId, read_at: at }, { onConflict: 'profile_id,deal_id' });
        saved = !res.error;
      } catch (e) { saved = false; }
      return { saved, local: writeLocalCursor(browserStorage(), id, dealId, at), at };
    },
  };
}

export function gmailMock() {
  const off = async () => { throw new Error('Gmail works on CLA Portal Live Test only.'); };
  const store = FILE_EMAIL_SEED.map((t, i) => ({ id: `fet-seed-${i + 1}`, name: t.name, subject: t.subject, bodyHtml: t.bodyHtml, scope: 'shared',
    ownerProfileId: null, category: t.category || '', active: true, attachDocTypes: t.attachDocTypes || [], defaultRecipientRoles: t.defaultRecipientRoles || [], defaultCcRoles: t.defaultCcRoles || [],
    seedKey: t.key, createdAt: '2026-11-09T00:00:00Z', updatedAt: '2026-11-09T00:00:00Z' }));
  return {
    async getGmailStatus() { return { available: false, allowed: false, connected: false }; },
    async gmailSendProblem() { return { notSending: false, failed: 0 }; },
    async listStaffGmailStatus() { return []; },
    async listDealOutbox() { return []; },
    connectGmail: off, disconnectGmail: off, saveGmailSignature: off, refreshGmailSignature: off,
    async mailBossList() { return []; },   // MF-176: the mock has no file emails
    async mailBossSearch() { return { rows: [], processors: [] }; },   // MF-189
    async listDealEmails() { return []; }, sendDealEmail: off, checkGmailReplies: off,
    async markEmailThreadNotificationsRead() { return { saved: false }; },   // FF-135: the mock has no file emails
    async orderMailUnread() { return {}; },
    async filePortalUnread() { return 0; },
    async fileEmailUnreadCount() { return 0; },
    async emailReadCursor() { return { readAt: '', persisted: false }; },
    async emailReadIds() { return []; },
    async markDealEmailRead() { return { saved: false, local: false }; },
    async markDealEmailsRead() { return { saved: false, local: false }; },
    async sendInviteEmail() { return { sent: false, error: 'Demo: nothing is emailed. Copy the link instead.', demo: true }; },
    async listFileEmailTemplates({ includeInactive = false } = {}) { return store.filter((t) => includeInactive || t.active).map((t) => ({ ...t })); },
    async getFileEmailTemplate(id) { const t = store.find((x) => x.id === id); if (!t) throw new Error('Template not found.'); return { ...t }; },
    createFileEmailTemplate: off, updateFileEmailTemplate: off, duplicateFileEmailTemplate: off, setFileEmailTemplateActive: off,
    async loadDealEmailContext() { return { participants: [], processorEmail: '', processorName: '', processorId: null }; },
  };
}
