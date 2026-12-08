// Supabase order overview. Reads only tables and RPCs that already exist.
// RLS decides the file, the other side's contact, tasks, documents, threads, and demo world.
// activity_log is not read here. The Activity tab loads it.
// A failed read is thrown. An empty list is only what the database returned.
import { buildOrderOverview } from './order-overview.js?v=202612080470';
import { canUseGmail } from './gmail-email.js?v=202611191000';
import { shapeGmailThreads, mergeConversationLists } from './gmail-in-messages.js?v=202611314520';

const CONTACT_MS = 2000;
/* A name lookup made with no user session sends the publishable key as Bearer and PostgREST answers 401.
 * Sign-out clears the session while a file overview can still be resolving actor names. Skip that read. */
export async function profileReadAllowed(sb) {
  if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') return true;
  try {
    const got = await sb.auth.getSession();
    return !!(got && got.data && got.data.session && got.data.session.access_token);
  } catch (e) { return false; }
}
/* Email/phone is extra. One profiles read covers the Processor and the Preprocessor together.
 * A denied column or a read that never returns must not leave the file on "Loading this page." */
async function staffContacts(sb, ids) {
  const want = [...new Set((ids || []).filter(Boolean))];
  if (!want.length || !(await profileReadAllowed(sb))) return [];
  let timer;
  try {
    const res = await new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), CONTACT_MS);
      let q;
      try { q = sb.from('profiles').select('id,first_name,last_name,email,phone').in('id', want); }
      catch (e) { resolve(null); return; }
      Promise.resolve(q).then((row) => resolve(row), () => resolve(null));
    });
    if (!res || res.error || !Array.isArray(res.data)) return [];
    return res.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function orderOverviewSupabase({ sb, ok, camel, me, api }) {
  const names = async (ids) => {
    const want = [...new Set(ids.filter(Boolean))];
    if (!want.length || !(await profileReadAllowed(sb))) return new Map();
    const rows = camel(ok(await sb.from('profiles').select('id,first_name,last_name').in('id', want))) || [];
    return new Map(rows.map((p) => [p.id, `${p.firstName || ''} ${p.lastName || ''}`.trim()]));
  };
  return {
    // opts.countsOnly (Dec 8 2026, round five): the tab badges on one task page need only the five counts. They are built from the file header the page
    // already read (readFileShell, shared) and skip the people, entities, sales, source and processor-contact reads that only the Overview page draws.
    async getOrderOverview(dealId, opts = {}) {
      const countsOnly = !!(opts && opts.countsOnly) && !!api.readFileShell;
      const userP = me();
      const dealP = countsOnly ? api.readFileShell(dealId) : (api.readDeal ? api.readDeal(dealId) : api.getDeal(dealId));
      const listsP = Promise.all([
        api.listTasks(dealId),
        // Documents speed (Dec 3 2026): the overview shows only how many documents the file has, so it asks for the count, not every row.
        api.readDocumentCount
          ? Promise.resolve().then(() => api.readDocumentCount(dealId)).catch(() => null).then((n) => (typeof n === 'number' ? n : api.listDocuments(dealId)))
          : api.listDocuments(dealId),
        api.listThreads(dealId),
      ]);
      // Tab speed (Dec 3 2026): the file's Gmail list starts with the other lists instead of after them.
      const emailsP = api.listDealEmails ? Promise.resolve().then(() => api.listDealEmails(dealId)).catch(() => []) : Promise.resolve([]);
      listsP.catch(() => {});
      const user = await userP;
      if (!user || !user.id) throw new Error('Please sign in.');
      // Email-tab badge stays staff-only (table RLS). Messages loads mail through listDealEmails / list_deal_emails.
      const emailP = (canUseGmail(user) && api.fileEmailUnreadCount) ? api.fileEmailUnreadCount(dealId).catch(() => 0) : Promise.resolve(0);
      const deal = await dealP;
      if (!deal || !deal.id) throw new Error('Order not found.');
      const [tasks, documents, threads] = await listsP;
      if (!Array.isArray(tasks) || !(Array.isArray(documents) || typeof documents === 'number') || !Array.isArray(threads)) {
        throw new Error('Order overview could not be loaded.');
      }
      // CONNECT-6: Gmail on this file also belongs on Messages / the overview conversation list.
      const emails = await emailsP;
      const mailCursor = (api.emailReadCursor && emails.length)
        ? await api.emailReadCursor(dealId).catch(() => ({ readAt: '' }))
        : { readAt: '' };
      const gmailThreads = shapeGmailThreads(Array.isArray(emails) ? emails : [], { userId: user.id, readAt: mailCursor && mailCursor.readAt || '' });
      // Francis, Nov 9: processorNames fills processorName first, so the old "!processorName" gate
      // skipped email/phone. Load them whenever someone is assigned, but a failed or stuck read
      // leaves the address blank instead of rejecting the whole file page.
      const staffIds = [deal.processorId, deal.preprocessorUserId].filter(Boolean);
      if (staffIds.length && !countsOnly) {
        const rows = await staffContacts(sb, staffIds);
        for (const raw of rows) {
          const row = raw ? camel(raw) : null;
          if (!row || !row.id) continue;
          const name = `${row.firstName || ''} ${row.lastName || ''}`.trim();
          if (row.id === deal.processorId) {
            if (!deal.processorName) deal.processorName = name;
            deal.processorEmail = row.email || '';
            deal.processorPhone = row.phone || '';
          }
          if (row.id === deal.preprocessorUserId) {
            if (!deal.preprocessorName) deal.preprocessorName = name;
            deal.preprocessorEmail = row.email || '';
            deal.preprocessorPhone = row.phone || '';
          }
        }
      }
      const ids = threads.map((t) => t.id);
      const reads = ids.length ? camel(ok(await sb.from('thread_participants').select('thread_id,last_read_at').eq('profile_id', user.id).in('thread_id', ids))) || [] : [];
      const readAt = new Map(reads.map((r) => [r.threadId, r.lastReadAt || '']));
      const actors = countsOnly ? new Map() : await names(threads.flatMap((t) => (t.messages || []).map((m) => m.authorId)));
      for (const t of threads) {
        const since = readAt.get(t.id) || '';
        t.unread = (t.messages || []).filter((m) => m.authorId !== user.id && (!since || String(m.createdAt) > String(since))).length;
        const last = (t.messages || [])[t.messages.length - 1];
        if (last && !last.authorName) last.authorName = actors.get(last.authorId) || '';
      }
      const emailUnread = await emailP;
      const conversations = mergeConversationLists(threads, gmailThreads);
      return buildOrderOverview({ deal, me: user, tasks, documents: Array.isArray(documents) ? documents : [], documentCount: typeof documents === 'number' ? documents : null, threads: conversations, activity: null, salesPeople: deal.salesPeople || [], emailUnread });
    },
    async requestUpdate(dealId, { topic, note } = {}) {
      const user = await me();
      if (!user || !user.id) throw new Error('Please sign in.');
      const id = ok(await sb.rpc('request_update', { p_deal: dealId, p_topic: topic || '', p_note: note || '' }));
      return { id };
    },
    async respondUpdateRequest(id, { response } = {}) {
      const user = await me();
      if (!user || !user.id) throw new Error('Please sign in.');
      ok(await sb.rpc('respond_update_request', { p_id: id, p_response: response || '' }));
      return { id };
    },
    async listUpdateRequests(dealId) {
      const user = await me();
      if (!user || !user.id) throw new Error('Please sign in.');
      // Reload speed (Dec 3 2026): the rows (RLS-scoped) are read with the file check; they are used only after the file is found.
      const rowsP = Promise.resolve().then(() => sb.from('update_requests').select('*').eq('deal_id', dealId).order('created_at', { ascending: false })); rowsP.catch(() => {});
      const deal = await (api.readDeal ? api.readDeal(dealId) : api.getDeal(dealId));
      if (!deal || !deal.id) throw new Error('Order not found.');
      const rows = camel(ok(await rowsP)) || [];
      const who = await names(rows.flatMap((r) => [r.requestedBy, r.respondedBy]));
      return rows.map((r) => ({ ...r, requestedByName: who.get(r.requestedBy) || '', respondedByName: r.respondedBy ? (who.get(r.respondedBy) || '') : '' }));
    },
    async listSharedAccess(dealId) {
      const user = await me();
      if (!user || !user.id) throw new Error('Please sign in.');
      const rowsP = Promise.resolve().then(() => sb.from('access_invites').select('*').eq('deal_id', dealId).order('created_at', { ascending: false })); rowsP.catch(() => {});   // with the file check, as above
      const deal = await (api.readDeal ? api.readDeal(dealId) : api.getDeal(dealId));
      if (!deal || !deal.id) throw new Error('Order not found.');
      const rows = camel(ok(await rowsP)) || [];
      const who = await names(rows.map((r) => r.invitedBy));
      return rows.map((r) => ({ ...r, invitedByName: who.get(r.invitedBy) || '' }));
    },
  };
}
