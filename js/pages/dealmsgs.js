// Inbox / Messages tab: in-portal conversations on this file, plus Gmail sent from the
// portal and replies in the same Gmail thread (CONNECT-6, checklist 9.3).
import { html, $, $$, guard, formData, modal, closeModal, fmtDateTime, pill, toast } from '../ui.js?v=202611161500';
import { downloadNamed } from '../data/file-open.js?v=202611091030';
import { viewOnly, isViewOnly, runsOrders, WIRE_FRAUD_NOTE, isClient } from '../data/constants.js?v=202612080470';
import { raw } from '../ui.js?v=202611161500';
import { loadFileOutbox, notSentPanel } from './outbox-not-sent.js?v=202611314640';
import { sanitizeMessageHtml } from '../data/agent-portal.js?v=202612210830';
import { editorHtml, mountEditor, filesHtml, mountFiles, composeModal } from './compose.js?v=202612222000';
import { presentThread } from '../data/portal-threads.js?v=202612022000';
import { noLoginContactId, canShareInvite, shareInviteToast } from '../data/share-invite.js?v=202611249900';
import { autoSendInvite } from '../data/invite-send.js?v=202612080470';
import { TYPED_ROLES, cleanTypedRecipient, personByEmail, heldContactId, plainMessageHtml, addTypedRecipient } from '../data/typed-recipient.js?v=202612080470';
import { canUseGmail } from '../data/gmail-email.js?v=202611191000';
import { isUnreadFileEmail } from '../data/file-email-unread.js?v=202611314520';
import { shapeGmailThreads, mergeConversationLists, parseGmailThreadParam, isGmailThread } from '../data/gmail-in-messages.js?v=202611314520';
import { composeEmailModal } from './dealemail.js?v=202612222000';

const reSubject = (s) => (/^re:/i.test(String(s || '').trim()) ? String(s).trim() : `Re: ${String(s || '').trim()}`);
const tabTitle = (deal) => (deal && isClient(deal.myRole) ? 'Messages' : 'Inbox');

/* MF-087 (Matt, Nov 27): a buyer or seller starting a conversation has no To picker.
 * The To field is the file's Processor by name. Agents and CLA staff still pick recipients.
 * MF-111 (Matt, Dec 2): while a file has no Processor, a buyer, seller or agent can still write to CLA Title.
 * The message goes to the file's own inbox (fileInbox: true), not to one person, and the Processor sees it once assigned. */
const AGENT_ROLES = ['Buyer Agent', 'Listing Agent'];
export function startConversationTo(deal) {
  if (!deal || !isClient(deal.myRole)) return { mode: 'picker', fileInbox: !!deal && AGENT_ROLES.includes(deal.myRole) && !deal.processorId };
  const name = String(deal.processorName || '').trim() || 'Processor';
  if (!deal.processorId) return { mode: 'processor', missing: true, fileInbox: true, id: '', name };
  return { mode: 'processor', missing: false, fileInbox: false, id: deal.processorId, name };
}
/* FF-133 (Francis, Dec 17 2026; Gmail 1a2851a79cc9e12d, confirmed 1a28542a12042a09): when a buyer, seller or agent starts a conversation,
 * the file's Preprocessor is CC'd automatically (no CC picker). The database adds them to the conversation; this only says so in the window.
 * Returns { id, name } when a Preprocessor is assigned and is not the same person as the Processor, else null (no CC line). */
const FF133_STARTERS = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC'];
export function conversationCcPreprocessor(deal) {
  if (!deal) return null;
  const roles = [deal.myRole, ...(deal.myRoles || [])].filter(Boolean);
  if (!roles.some((r) => FF133_STARTERS.includes(r))) return null;
  const id = deal.preprocessorUserId || '';
  // A file with no Processor yet goes to the CLA Title inbox (MF-111), which CLA staff, the Preprocessor included, already read.
  if (!id || !deal.processorId || id === deal.processorId) return null;
  return { id, name: String(deal.preprocessorName || '').trim() || 'Preprocessor' };
}
/* FF-133 follow-up (Dec 18 2026, found on TEST as Demo Buyer on DEMO-100: "CC Preprocessor (Preprocessor)" instead of "CC Riley Demo").
 * Buyers, sellers and agents cannot read CLA staff profile rows (profiles RLS only shows staff who are also a contact on the file), so the file read
 * leaves deal.preprocessorName blank for them. The CC line then fell back to the word "Preprocessor". The name is filled from reads the portal
 * already has for these roles: the agent's recipient list (message_recipients, already loaded for the To picker) or, for a buyer or seller
 * (whose recipient list leaves the Preprocessor out), the file's CLA team (file_cla_team, the same read their Overview uses for "Your closing team").
 * Returns the name, or '' when neither read has it (the CC line keeps "Preprocessor"). */
export function preprocessorNameFrom(deal, people = [], team = []) {
  const id = deal && deal.preprocessorUserId;
  if (!id) return '';
  const full = (r) => `${(r && r.firstName) || ''} ${(r && r.lastName) || ''}`.trim();
  const fromPeople = (people || []).find((p) => p && p.id === id);
  const fromTeam = (team || []).find((r) => r && r.profileId === id && r.teamRole === 'preprocessor');
  return full(fromPeople) || full(fromTeam);
}
/* MF-184 (Matt Landsberg, Dec 27 2026): the same gap as the FF-133 follow-up, for the Processor. Buyers and sellers cannot read staff profiles,
 * so deal.processorName is blank for them and To said "Processor (Processor)". The name comes from the file's CLA team (file_cla_team), the
 * read their Overview already uses. Returns '' when it is not there (To keeps "Processor"). */
export function processorNameFrom(deal, team = []) {
  const id = deal && deal.processorId;
  if (!id) return '';
  const r = (Array.isArray(team) ? team : []).find((x) => x && x.profileId === id && x.teamRole === 'processor');
  return r ? `${r.firstName || ''} ${r.lastName || ''}`.trim() : '';
}
/* FF-137: true when the Start a conversation window offers the buyer or seller the "Also include <Preprocessor>" checkbox:
 * a Client-Buyer or Client-Seller, the file has a Processor (so it is not the MF-111 file inbox), and a Preprocessor is assigned who is not the Processor. */
export function clientPreprocessorChoice(deal) {
  if (!deal || !isClient(deal.myRole)) return false;
  const to = startConversationTo(deal);
  return to.mode === 'processor' && !to.fileInbox && !!conversationCcPreprocessor(deal);
}
// FF-137 revised (Francis, Dec 22 2026, 1:23 PM ET): the box only controls whether the Preprocessor is notified; they can still read the conversation.
export const FF137_HELPER = 'This conversation is sent to the Processor on this file. The Preprocessor can still read it; tick the box to also notify them.';
// FF-137 revised: a user with the Preprocessor role can reply in any file conversation they can already open, even when not on it.
export const preprocessorCanReply = (user) => !!user && user.role === 'Preprocessor';
// CLA staff (not a client or agent login) can open and answer a file inbox conversation without being listed on it.
const isStaffUser = (u) => !!u && !u.accountRole && u.role !== 'Outside user';

export async function render(ctx) {
  const { api, user, deal, refresh, params } = ctx; const notViewOnly = !viewOnly(user);
  if (params.sub) {
    const gmailRef = parseGmailThreadParam(params.sub);
    if (gmailRef) return gmailThread(ctx, gmailRef);
    return thread(ctx);
  }
  const [threads, emails, cursor, readIdList, g, outboxRows] = await Promise.all([
    api.listThreads(deal.id),
    api.listDealEmails ? api.listDealEmails(deal.id).catch(() => []) : Promise.resolve([]),
    api.emailReadCursor ? api.emailReadCursor(deal.id).catch(() => ({ readAt: '' })) : Promise.resolve({ readAt: '' }),
    api.emailReadIds ? api.emailReadIds(deal.id).catch(() => []) : Promise.resolve([]),
    canUseGmail(user) && api.getGmailStatus ? api.getGmailStatus().catch(() => ({ connected: false })) : Promise.resolve({ connected: false }),
    loadFileOutbox(api, deal, user),   // GMAIL-ONLY-D: staff only; no call for clients or agents
  ]);
  const readAt = cursor && cursor.readAt || '';
  const readIds = new Set(readIdList || []);
  const items = mergeConversationLists(threads || [], shapeGmailThreads(emails || [], { userId: user.id, readAt, readIds }));
  const rows = (items || []).map((item, i) => { const t = presentThread(item, { userId: user.id }); return html`<tr class="${t.unread ? 'unread' : ''}" data-msg-row="${t.id}"${isGmailThread(t) ? raw(' data-gmail-thread="1"') : ''}><td>${i + 1}</td><td><a href="#/deals/${deal.id}/inbox/${t.id}">${t.subject}</a>${isGmailThread(t) ? html` ${pill('Email', 'info')}` : ''}${t.staffCoordinated ? html` ${pill('all parties · staff coordinated', 'info')}` : ''}${t.unread ? html` ${pill(t.unread + ' new', 'info')}` : ''}<br><span class="muted small">${String(t.lastBody || '').slice(0, 90)}</span></td>
    <td>${t.lastFrom}</td><td>${(t.participants || []).map((p) => `${p.name}`).join(' | ')}</td><td>${fmtDateTime(t.lastAt)}</td><td>${t.count}${t.hasFiles ? ' \u{1F4CE}' : ''}</td></tr>`; });
  const staffMail = !!(g && g.connected);
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Conversations</h2>${notViewOnly ? html`${user.role === 'Transaction Coordinator' && api.createAllPartiesThread ? html`<button class="m-btn right" id="allparties">Message all parties</button> ` : ''}<button class="m-btn right" id="newthread">Start conversation</button> <button class="ghost right" id="sharefiles2">Share Files</button>${staffMail ? html` <button class="ghost right" data-mail-sync>Check for replies</button>` : ''}` : staffMail ? html`<button class="ghost right" data-mail-sync>Check for replies</button>` : ''}</div>
    ${notSentPanel(outboxRows)}${rows.length ? html`<table class="tbl striped"><thead><tr><th>Sr#</th><th>Subject</th><th>From</th><th>Users</th><th>Last activity</th><th>Msgs</th></tr></thead><tbody>${rows}</tbody></table>` : html`<p class="muted">No conversations yet.</p>`}`;
  return { title: tabTitle(deal), crumbs: [['Conversation']], body, mount(root) {
    const sync = $('[data-mail-sync]', root);
    if (sync) sync.addEventListener('click', guard(async () => {
      sync.disabled = true;
      try {
        const r = await api.checkGmailReplies();
        toast(r.stored ? `${r.stored} new email${r.stored === 1 ? '' : 's'} added` : 'No new replies');
        if (r.stored) refresh();
      } finally { sync.disabled = false; }
    }));
    const ap = $('#allparties', root); if (ap) ap.addEventListener('click', guard(async () => {
      const m = modal('Message all parties', html`<form id="apf" class="form-grid"><p class="span2 notice info">Staff-coordinated: the TC can address the client, processor and both agents in one thread. Outside parties see CLA staff and their own side only; the buyer never sees the listing agent, and the seller never sees the buyer’s agent.</p><label class="span2">Subject<input name="subject" required maxlength="150" value="${deal.street} — coordination update"></label><label class="span2">Message<textarea name="body" required rows="4" maxlength="4000"></textarea></label><div class="span2"><button class="m-btn" type="submit">Start coordination thread</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
      $('#apf', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = formData(e.target); const t = await api.createAllPartiesThread(deal.id, f); closeModal(); toast('Coordination thread started (in-portal only; nothing emailed)'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); }));
    }));
    const sf = $('#sharefiles2', root); if (sf) sf.addEventListener('click', guard(() => composeModal(ctx, { title: 'New Conversation', withFiles: true })));
    const nb = $('#newthread', root); if (nb) nb.addEventListener('click', guard(async () => {
      const toField = startConversationTo(deal);
      const people = toField.mode === 'picker' ? await api.listMessageRecipients(deal.id) : [];
      let parts = (deal && deal.participants) || [];
      if (!parts.length && api.getDeal) { try { const full = await api.getDeal(deal.id); parts = (full && full.participants) || []; } catch (err) { parts = []; } }
      // FF-055 / MF-048: someone with no portal login cannot be ticked here (it used to fail with "Pick at least one recipient"). Share Files invites them.
      // MF-049: the list is only people on this file. A processor can also type a name and email.
      // MF-087: buyers and sellers have no picker; To is the file Processor, by name.
      const noLogin = (p) => !!noLoginContactId(p, parts);
      const canType = toField.mode === 'picker' && !!(runsOrders(user) || user.isAdmin);
      // MF-184: one CLA team read, only when the window opens and a name is missing; the Preprocessor line below reuses it.
      let teamRead = null;
      if (toField.mode === 'processor' && !toField.fileInbox && !String(deal.processorName || '').trim() && api.listFileClaTeam) {
        try { teamRead = (await api.listFileClaTeam(deal.id)) || []; } catch (err) { teamRead = []; }
        const known = processorNameFrom(deal, teamRead);
        if (known) toField.name = known;
      }
      const processorTo = toField.mode === 'processor' ? html`<div class="span2" data-conversation-to-processor>${toField.fileInbox ? html`<p><span class="muted">To</span> <strong data-to-inbox>CLA Title</strong> <span class="muted">(file inbox)</span></p><p class="notice info" data-no-processor data-file-inbox-note>No Processor is assigned to this file yet. Your message goes to the CLA Title inbox for this file, and the Processor will see it as soon as one is assigned.</p>` : html`<p><span class="muted">To</span> <strong data-to-processor-name>${toField.name}</strong> <span class="muted">(Processor)</span></p>`}</div>` : '';
      // FF-133: say that the file's Preprocessor is CC'd (only when one is assigned and differs from the Processor).
      let ccPre = conversationCcPreprocessor(deal);
      if (ccPre && ccPre.name === 'Preprocessor' && !String(deal.preprocessorName || '').trim()) {
        // Only when the name is missing, and only when the window opens. Agents reuse the recipient list already read above (no extra call).
        let team = [];
        const known = preprocessorNameFrom(deal, people, team);
        if (!known && teamRead) team = teamRead;
        else if (!known && api.listFileClaTeam) { try { team = await api.listFileClaTeam(deal.id); } catch (err) { team = []; } }
        const name = known || preprocessorNameFrom(deal, people, team);
        if (name) ccPre = { ...ccPre, name };
      }
      /* FF-137 (Francis, Dec 21 2026; Gmail 1a29a1dc074a6c06, confirmed option B 1a29ae7aaf913580): a buyer or seller chooses whether to include
       * the assigned Preprocessor, with a checkbox (ticked to begin with, so the FF-133 behaviour stays unless they untick it). Revised Dec 22 2026: the box controls who is notified, not who can read. Agents and their TCs
       * keep the plain FF-133 "CC <name> (Preprocessor)" line. */
      const preChoice = clientPreprocessorChoice(deal);
      const ccLine = preChoice ? html`<fieldset class="span2 checks" data-conversation-cc-preprocessor data-conversation-preprocessor-choice><legend>Also notify</legend><label><input type="checkbox" name="includePreprocessor" value="1" checked> <strong data-cc-preprocessor-name>${ccPre.name}</strong> <span class="muted">(Preprocessor)</span></label></fieldset>`
        : ccPre ? html`<p class="span2" data-conversation-cc-preprocessor><span class="muted">CC</span> <strong data-cc-preprocessor-name>${ccPre.name}</strong> <span class="muted">(Preprocessor)</span></p>` : '';
      const inboxPick = toField.mode === 'picker' && toField.fileInbox ? html`<fieldset class="span2 checks" data-file-inbox-option><legend>CLA Title</legend><label><input type="checkbox" name="fileInbox" value="1"> CLA Title inbox for this file <span class="muted small">(no Processor is assigned yet; the Processor will see it once assigned)</span></label></fieldset>` : '';
      const picker = toField.mode === 'picker' ? html`<fieldset class="span2 checks"><legend>To</legend>${people.length ? people.map((p) => html`<label><input type="checkbox" name="to" value="${p.id}" ${noLogin(p) ? raw('disabled data-no-login') : ''}> ${p.firstName} ${p.lastName} <span class="muted">(${p.role})</span>${noLogin(p) ? html` <span class="muted small">No portal login yet. Use Share Files to invite them.</span>` : ''}</label>`) : html`<p class="muted">No one else on this file can be messaged yet.</p>`}</fieldset>` : '';
      const m = modal('Start a conversation', html`<form id="ntf" class="form-grid"><label class="span2">Subject <span class="req" aria-hidden="true">*</span><input name="subject" maxlength="150" required></label>
        <p class="span2 muted small">${toField.mode === 'processor' ? (toField.fileInbox ? 'This conversation is sent to the CLA Title inbox for this file.' : (preChoice ? FF137_HELPER : 'This conversation is sent to the Processor on this file.')) : (runsOrders(user) || user.isAdmin || user.role === 'Transaction Coordinator' || user.role === 'Sales Person' || user.role === 'Sales Team' ? 'A conversation can include CLA Title staff and one side of the order (buyer side or seller side), not both.' : 'You can message CLA Title staff and people on your own side of this order.')}</p>
        ${processorTo}${ccLine}${inboxPick}${picker}
        ${canType ? html`<fieldset class="span2" data-typed-recipient><legend>Or type a recipient</legend>
          <p class="muted small">Use this for someone who is not in the list. If they are not already on this file, choose buyer, seller, buyer's agent, or listing agent. The portal adds them to this file, emails an invite, and holds this message until they sign in.</p>
          <label>First name<input name="typedFirst" maxlength="80" autocomplete="off"></label>
          <label>Last name<input name="typedLast" maxlength="80" autocomplete="off"></label>
          <label class="span2">Email<input name="typedEmail" maxlength="200" autocomplete="off" inputmode="email" spellcheck="false"></label>
          <label class="span2">How they are on this file<select name="typedRole"><option value="">Only if they are not already on this file</option>${TYPED_ROLES.map(([id, label]) => html`<option value="${id}">${label}</option>`)}</select></label>
        </fieldset>` : ''}
        <label class="span2">Message <span class="req" aria-hidden="true">*</span><textarea name="body" rows="4" maxlength="4000" required></textarea></label>
        <div class="span2"><button class="m-btn" type="submit">Send</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
      $('#ntf', m).addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = new FormData(e.target);
        if (toField.mode === 'processor' && toField.fileInbox) {
          const t = await api.createFileInboxThread(deal.id, { subject: f.get('subject'), body: f.get('body') }); closeModal(); toast('Message sent to the CLA Title inbox for this file'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); return;
        }
        if (toField.mode === 'processor') {
          if (!toField.id) throw new Error('This file has no Processor yet. Please try again in a moment.');
          // FF-137: unticked Preprocessor checkbox -> start it without the Preprocessor (checked path is unchanged).
          const skipPre = preChoice && !f.get('includePreprocessor');
          if (skipPre && typeof api.createThreadWithoutPreprocessor !== 'function') throw new Error('Leaving out the Preprocessor is not available right now. Please try again later.');
          const t = skipPre
            ? await api.createThreadWithoutPreprocessor(deal.id, { subject: f.get('subject'), participantIds: [toField.id], body: f.get('body') })
            : await api.createThread(deal.id, { subject: f.get('subject'), participantIds: [toField.id], body: f.get('body') }); closeModal(); toast('Conversation started'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); return;
        }
        const checked = f.getAll('to').map((id) => String(id || '')).filter(Boolean);
        if (toField.mode === 'picker' && toField.fileInbox && f.get('fileInbox')) {
          if (checked.length) throw new Error('Pick the CLA Title inbox on its own, or uncheck it to message the people you ticked. They need separate conversations.');
          const t = await api.createFileInboxThread(deal.id, { subject: f.get('subject'), body: f.get('body') }); closeModal(); toast('Message sent to the CLA Title inbox for this file'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); return;
        }
        const typed = cleanTypedRecipient({ firstName: f.get('typedFirst'), lastName: f.get('typedLast'), email: f.get('typedEmail') });
        if (typed.error) throw new Error(typed.error);
        let inviteContactId = '';
        let picked = null;
        if (!typed.empty) {
          picked = personByEmail(people, typed.email);
          if (picked) {
            inviteContactId = heldContactId(picked, parts);
            if (inviteContactId && !canShareInvite(picked, parts)) throw new Error("That person is on this file but has no portal login, and only a buyer, seller, buyer's agent, or listing agent can be invited.");
          } else {
            if (!f.get('typedRole')) throw new Error("Pick how this person is on the file: buyer, seller, buyer's agent, or listing agent.");
            const added = await addTypedRecipient(api, deal, typed, f.get('typedRole'));
            picked = added.person;
            inviteContactId = added.inviteContactId || '';
          }
        }
        if (inviteContactId) {
          if (checked.length) throw new Error('Someone with no portal login yet has to be the only person in this conversation. Uncheck the others, or clear the typed name and email.');
          const t = await api.sendMessage({ dealId: deal.id, to: [picked.id], subject: f.get('subject'), bodyHtml: plainMessageHtml(f.get('body')), files: [], inviteContactId });
          const got = (t && t.invited) || {};
          const inv = { ...got, name: got.name || `${picked.firstName || ''} ${picked.lastName || ''}`.trim(), email: got.email || picked.email || '' };
          if (inv.link) { const r = await autoSendInvite(api, 'agent', inv.link); inv.sent = !!r.sent; if (r.to) inv.email = r.to; if (!r.sent) inv.error = r.error || ''; }
          closeModal(); toast(shareInviteToast(inv, 0), inv.sent || inv.already ? undefined : 'err'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); return;
        }
        const ids = [...new Set([...checked, ...(picked ? [picked.id] : [])])];
        if (!ids.length) throw new Error('Pick at least one person, or type a name and email.');
        const t = await api.createThread(deal.id, { subject: f.get('subject'), participantIds: ids, body: f.get('body') }); closeModal(); toast('Conversation started'); ctx.go(`/deals/${deal.id}/inbox/${t.id}`); }));
    }));
  } };
}

async function thread({ api, user, deal, refresh, params }) {
  const t = await api.getThreadDetail(params.sub); await api.markThreadRead(t.id); const canPost = !viewOnly(user) && (t.participantIds.includes(user.id) || (!!t.fileInbox && isStaffUser(user)) || preprocessorCanReply(user));   // FF-137: a Preprocessor can reply in any conversation they can open (the adapter adds them on the first reply)   // MF-111: CLA staff answer a file inbox conversation; the adapter adds them to it on the first reply
  const wire = t.messages.some((m) => (m.attachments || []).some((x) => x.wire));
  const msgs = t.messages.map((m) => html`<div class="bubble ${m.mine ? 'mine' : ''}" data-msg="${m.id}"><div class="who"><strong>${m.authorName}</strong> <span class="muted small">${fmtDateTime(m.createdAt)}</span></div><div class="text">${m.bodyHtml ? raw(sanitizeMessageHtml(m.bodyHtml)) : m.body}</div>${(m.attachments || []).length ? html`<ul class="plain" data-attachments>${m.attachments.map((x) => html`<li>\u{1F4CE} <a href="#" data-open="${x.id}" class="doc-link">${x.name}</a>${x.wire ? html` ${pill('wire instructions', 'warn')}` : ''}</li>`)}</ul>` : ''}</div>`);
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>${t.subject}</h2><a class="ghost right" href="#/deals/${deal.id}/inbox">All conversations</a></div>
    <p class="muted">With: ${t.participants.map((p) => `${p.name} (${p.role})`).join(', ')}${t.task ? html` &middot; about task <a href="#/deals/${deal.id}/tasks/${t.task.id}" data-thread-task>${t.task.title}</a>` : ''}</p>
    ${wire ? html`<div class="notice warn" data-wire-warning><strong>STOP - wire fraud warning.</strong> ${WIRE_FRAUD_NOTE}</div>` : ''}<div class="thread">${msgs}</div>
    ${canPost && t.participants.some((p) => !p.wireOk) ? html`<p class="muted small" data-no-wire-here>Wire instructions cannot be sent in this conversation: ${t.participants.filter((p) => !p.wireOk).map((p) => `${p.name} (${p.role})`).join(', ')} may not receive them. Use Share Files and send them to the buyer alone.</p>` : ''}
    ${canPost ? html`<form id="rf" class="reply" data-reply><p><strong>Reply to this thread</strong></p>${editorHtml('reply-rte')}${filesHtml()}<button class="m-btn" type="submit" data-send>Send</button></form>` : html`<p class="muted">You can read this conversation but not reply.</p>`}`;
  return { title: t.subject, crumbs: [['Conversation', `#/deals/${deal.id}/inbox`], [t.subject]], body, mount(root) {
    // FF-070 (Janine, Nov 12): the thread is marked read above; ask the shell to recount the Messages / Inbox badge now, not on the next refresh
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('cla:thread-read', { detail: { dealId: deal.id } }));
    $$('[data-open]', root).forEach((a) => a.addEventListener('click', guard(async (e) => { e.preventDefault(); downloadNamed(await api.getDocumentContent(a.dataset.open)); })));
    const f = $('#rf', root); if (!f) return; const ed = mountEditor(f); const send = $('[data-send]', f);
    const fl = mountFiles(f, (b) => { send.disabled = b > 0; send.textContent = b > 0 ? 'Waiting for upload\u2026' : 'Send'; });
    f.addEventListener('submit', guard(async (e) => { e.preventDefault(); if (fl.busy) throw new Error('Wait for the upload to finish.'); if (!ed.text && !fl.files.length) throw new Error('Write a message first.');
      if (typeof api.sendMessage !== 'function') throw new Error('Sending a portal message is not available on this sign-in.');
      const sent = await api.sendMessage({ threadId: t.id, bodyHtml: ed.html, files: fl.files });
      if (sent && sent.failedFiles && sent.failedFiles.length) toast(`${sent.savedFiles.length} file(s) attached. ${sent.failedFiles.map((z) => z.name + ': ' + z.reason).join(' ')} Nothing was emailed.`);
      refresh(); }));
  } };
}

// MF-154: Reply to an email for a buyer, seller or agent. To = the person who wrote it when they can be messaged on this file, else the file's
// Processor (MF-087), else the CLA Title inbox for this file when no Processor is assigned yet (MF-111). Nothing is emailed.
export function portalReplyTo(email, people, deal) {
  const writer = email && email.direction === 'out' ? email.fromEmail : (email && email.fromEmail) || '';
  const sender = personByEmail(people, writer);
  if (sender) return { id: sender.id, name: `${sender.firstName || ''} ${sender.lastName || ''}`.trim() || 'CLA Title', fileInbox: false };
  if (!deal || !deal.processorId) return { id: '', name: 'CLA Title', fileInbox: true };
  const proc = (people || []).find((p) => p && p.id === deal.processorId);   // MF-184: the recipient list this window already read
  return { id: deal.processorId, name: String(deal.processorName || '').trim() || (proc ? `${proc.firstName || ''} ${proc.lastName || ''}`.trim() : '') || 'Processor', fileInbox: false };
}
async function portalReplyModal({ api, deal, go }, email, t) {
  const people = api.listMessageRecipients ? await api.listMessageRecipients(deal.id).catch(() => []) : [];
  const to = portalReplyTo(email, people, deal);
  const m = modal('Reply', html`<form id="prf" class="form-grid" novalidate>
    <p class="span2" data-portal-reply-to><span class="muted">To</span> <strong>${to.name}</strong>${to.fileInbox ? html` <span class="muted">(file inbox)</span>` : ''}</p>
    <label class="span2">Subject <span class="req" aria-hidden="true">*</span><input name="subject" maxlength="150" value="${reSubject(t.subject)}" required></label>
    <label class="span2">Message <span class="req" aria-hidden="true">*</span><textarea name="body" rows="5" maxlength="4000" required data-portal-reply-body></textarea></label>
    <p class="span2 muted small">Your reply is sent here in the portal. It is not emailed.</p>
    <div class="span2"><button class="m-btn" type="submit" data-send>Send</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  $('#prf', m).addEventListener('submit', guard(async (e) => {
    e.preventDefault(); const f = e.target; const val = (n) => { const el = f.querySelector('[name="' + n + '"]'); return String((el && el.value) || '').trim(); };
    const subject = val('subject') || reSubject(t.subject); const body = val('body');
    if (!body) throw new Error('Write your reply first.');
    let th;
    if (to.fileInbox) th = await api.createFileInboxThread(deal.id, { subject, body });
    else th = await api.createThread(deal.id, { subject, participantIds: [to.id], body });
    closeModal(); toast(`Reply sent to ${to.name}`); if (go) go(`/deals/${deal.id}/inbox/${th.id}`);
  }));
  return m;
}

async function gmailThread({ api, user, deal, refresh, params, go: ctxGo }, ref) {
  const [emails, cursor, readIdList, g] = await Promise.all([
    api.listDealEmails ? api.listDealEmails(deal.id).catch(() => []) : Promise.resolve([]),
    api.emailReadCursor ? api.emailReadCursor(deal.id).catch(() => ({ readAt: '' })) : Promise.resolve({ readAt: '' }),
    api.emailReadIds ? api.emailReadIds(deal.id).catch(() => []) : Promise.resolve([]),
    canUseGmail(user) && api.getGmailStatus ? api.getGmailStatus().catch(() => ({ connected: false })) : Promise.resolve({ connected: false }),
  ]);
  const readAt = cursor && cursor.readAt || '';
  const readIds = new Set(readIdList || []);
  const items = shapeGmailThreads(emails || [], { userId: user.id, readAt, readIds });
  const t = items.find((x) => x.mailboxEmail === ref.mailboxEmail && x.gmailThreadId === ref.gmailThreadId);
  if (!t) {
    const body = html`<div class="box-title"><h2><span class="h-ico"></span>Email</h2><a class="ghost right" href="#/deals/${deal.id}/inbox">All conversations</a></div>
      <p class="muted">That email is not on this file, or you do not have access to it.</p>`;
    return { title: 'Email', crumbs: [[tabTitle(deal), `#/deals/${deal.id}/inbox`], ['Email']], body, mount() {} };
  }
  // MF-079: opening this thread does not mark every message on the file read.
  const canReply = !!(canUseGmail(user) && g && g.connected && !viewOnly(user));
  // MF-154 (Matt, Dec 14 2026): a buyer, seller or agent (no Gmail in the portal) had no Reply on an email from the processor, so on a phone there
  // was no way to answer it. They now get Reply: it sends a portal message to the person who wrote (or the file's Processor) with "Re: <subject>".
  const partyReply = !canReply && !viewOnly(user) && !isStaffUser(user);
  const msgs = t.emails.map((e) => {
    const fresh = isUnreadFileEmail(e, { userId: user.id, readAt, readIds });
    const names = e.attachmentNames || e.attachment_names || [];
    return html`<div class="bubble ${e.direction === 'out' ? 'mine' : ''}" data-mail-msg="${e.id}" data-mail-dir="${e.direction}"${fresh ? raw(' data-mail-unread="1"') : ''}><div class="who"><strong>${e.fromName || e.fromEmail}</strong> <span class="muted small">&lt;${e.fromEmail}&gt; · ${fmtDateTime(e.sentAt)}</span>${e.direction === 'in' ? html` ${pill('Received', 'info')}` : html` ${pill('Sent', 'ok')}`}${fresh ? html` ${pill('New', 'info')}` : ''}</div>
      <div class="text muted small">To: ${(e.toEmails || []).join(', ') || '—'}${(e.ccEmails || []).length ? html` · Cc: ${(e.ccEmails || []).join(', ')}` : ''}${(e.bccEmails || []).length ? html` · Bcc: ${(e.bccEmails || []).join(', ')}` : ''}</div>
      <div class="text">${e.snippet || ''}</div>
      ${names.length ? html`<div class="mail-atts" data-mail-attachments><span class="mail-atts-label">&#128206; Attachments (${names.length})</span>${names.map((n) => html`<a class="mail-att-chip" href="#/deals/${deal.id}/documents" title="Open Documents to find this file">${n}</a>`)}<span class="muted small"><a href="#/deals/${deal.id}/documents">Documents</a> (CLA staff only)</span></div>` : ''}
      <button type="button" class="linkish small" data-mail-show="${e.id}">Show message</button>
      ${canReply ? html` <button type="button" class="linkish small" data-mail-reply="${e.id}">Reply</button>` : partyReply ? html` <button type="button" class="linkish small" data-portal-reply="${e.id}">Reply</button>` : ''}</div>
      <div data-mail-body="${e.id}" hidden></div>`;
  });
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>${t.subject} ${pill('Email', 'info')}</h2><a class="ghost right" href="#/deals/${deal.id}/inbox">All conversations</a></div>
    <p class="muted">Gmail thread on this order${t.mailboxEmail ? html` · mailbox ${t.mailboxEmail}` : ''}</p>
    <div class="thread" data-gmail-thread="${t.gmailThreadId}">${msgs}</div>
    ${canReply ? html`<p class="muted small">Reply sends from your connected Gmail and stays in this thread.</p>` : partyReply ? html`<p data-portal-reply-box><button type="button" class="m-btn" data-portal-reply="${t.emails.length ? t.emails[t.emails.length - 1].id : ''}">Reply</button></p><p class="muted small" data-mail-reply-hint>Reply sends a message here in the portal. You can also use the email you received; a reply by email shows here after it is delivered.</p>` : html`<p class="muted" data-mail-reply-hint>To reply, use the email you received. Your reply will show here after it is delivered.</p>`}
    ${canReply ? html`<p><button type="button" class="ghost" data-mail-sync>Check for replies</button></p>` : ''}`;
  return { title: t.subject, crumbs: [[tabTitle(deal), `#/deals/${deal.id}/inbox`], [t.subject]], body, mount(root) {
    // FF-135: opening this email conversation also clears its bell notifications for this person, then the bell number is repainted.
    const tellRead = () => { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('cla:thread-read', { detail: { dealId: deal.id } })); };
    if (api.markEmailThreadNotificationsRead) { try { Promise.resolve(api.markEmailThreadNotificationsRead(deal.id, t.id)).catch(() => {}).then(tellRead); } catch (err) { tellRead(); } }
    else tellRead();
    const byId = new Map(t.emails.map((e) => [e.id, e]));
    const markOpened = (emailId) => {
      const e = byId.get(emailId);
      if (!e || !isUnreadFileEmail(e, { userId: user.id, readAt, readIds })) return;
      readIds.add(emailId);
      const li = root.querySelector(`[data-mail-msg="${emailId}"]`);
      if (li) { li.classList.remove('unread'); li.removeAttribute('data-mail-unread'); }
      if (api.markDealEmailRead) { try { api.markDealEmailRead(deal.id, emailId); } catch (err) { /* thread still shows */ } }
    };
    $$('[data-mail-show]', root).forEach((b) => b.addEventListener('click', () => {
      const box = root.querySelector(`[data-mail-body="${b.dataset.mailShow}"]`); const e = byId.get(b.dataset.mailShow);
      if (!box || !e) return;
      if (box.hidden && !box.firstChild) { const f = document.createElement('iframe'); f.setAttribute('sandbox', ''); f.setAttribute('referrerpolicy', 'no-referrer'); f.className = 'mail-frame';
        f.style.cssText = 'width:100%;min-height:260px;border:1px solid #ddd;background:#fff'; f.srcdoc = `<base target="_blank">${e.bodyHtml || e.body_html || ''}`; box.appendChild(f); }
      box.hidden = !box.hidden; b.textContent = box.hidden ? 'Show message' : 'Hide message';
      if (!box.hidden) markOpened(b.dataset.mailShow);
    }));
    $$('[data-mail-reply]', root).forEach((b) => b.addEventListener('click', guard(() => {
      const e = byId.get(b.dataset.mailReply);
      const to = e.direction === 'in' ? [e.fromEmail] : (e.toEmails || []);
      return composeEmailModal({ api, deal, user, gmail: g, done: refresh }, { to, cc: e.direction === 'in' ? (e.ccEmails || []).filter((x) => x !== (g && g.mailbox)) : (e.ccEmails || []), subject: reSubject(e.subject), html: '<p><br></p>', replyToEmailId: e.id });
    })));
    $$('[data-portal-reply]', root).forEach((b) => b.addEventListener('click', guard(() => portalReplyModal({ api, deal, go: ctxGo }, byId.get(b.dataset.portalReply) || t.emails[t.emails.length - 1] || {}, t))));
    const s = $('[data-mail-sync]', root);
    if (s) s.addEventListener('click', guard(async () => { s.disabled = true; try { const r = await api.checkGmailReplies(); toast(r.stored ? `${r.stored} new email${r.stored === 1 ? '' : 's'} added` : 'No new replies'); if (r.stored) refresh(); } finally { s.disabled = false; } }));
  } };
}
