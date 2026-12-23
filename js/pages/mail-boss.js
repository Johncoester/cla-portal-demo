// MF-176 Mail Boss tab on My Orders (#/orders?view=mail). Loaded only when the tab is opened, so My Orders itself makes no extra call.
import { html, toText, fmtDateTime, pill, $, raw } from '../ui.js?v=202611161500';
import { canUseMailBoss, mailBossHref, mailBossAddress, MAIL_BOSS_PAGE } from '../data/mail-boss.js?v=202612222000';

const tabs = (active) => html`<ul class="nav-tabs" data-mail-boss-tabs><li><a href="#/orders">Open Orders</a></li><li><a class="${active ? 'active' : ''}" href="#/orders?view=mail" ${active ? raw('aria-current="page"') : ''}>Mail Boss</a></li></ul>`;

const rowHtml = (r, user, hosted) => {
  const href = mailBossHref(r, user, hosted);
  const sender = r.fromName || r.fromEmail || '(unknown sender)';
  return html`<li class="mb-row${r.unread ? ' unread' : ''}" data-mail-boss-row="${r.id}"${r.unread ? raw(' data-mail-boss-unread="1"') : ''}>
    <a class="mb-link" href="${href}">
      <span class="mb-when">${fmtDateTime(r.sentAt)}</span>
      <span class="mb-from"><strong>${sender}</strong>${r.fromName && r.fromEmail ? html` <span class="muted">&lt;${r.fromEmail}&gt;</span>` : ''}</span>
      <span class="mb-subject">${r.subject || '(no subject)'}${r.unread ? html` <span data-mail-boss-unread-tag>${pill('Unread', 'warn')}</span>` : ''}</span>
      <span class="mb-snippet muted small">${r.snippet || ''}</span>
      <span class="mb-file"><span class="mb-file-no">${r.fileNumber}</span> <span class="muted">${mailBossAddress(r)}</span>${r.fileStatus && r.fileStatus !== 'Open' ? html` ${pill(r.fileStatus)}` : ''}</span>
    </a></li>`;
};

export async function render({ api, user }) {
  if (!canUseMailBoss(user)) throw new Error('Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.');
  const hosted = api.mode === 'supabase';
  const body = html`<div class="box-title"><h2 data-tab-title><span class="h-ico"></span>Mail Boss</h2></div>
    ${tabs(true)}
    <div class="card" data-mail-boss>
      <p class="small muted" data-mail-boss-help>Emails that came in on CLA files, newest first. Open one to read it and reply from the file's Email tab.</p>
      ${hosted ? '' : html`<div class="notice" data-mail-boss-demo>Demo: file emails are only on CLA Portal Live Test, so this list is empty here.</div>`}
      <p class="muted" data-mail-boss-status role="status">Loading emails...</p>
      <ul class="plain mb-list" data-mail-boss-list></ul>
      <p><button type="button" class="ghost" data-mail-boss-more hidden>Show older emails</button></p>
    </div>`;
  return { title: 'Mail Boss', crumbs: [['Your Orders', '#/orders'], ['Mail Boss']], body, mount(root) {
    const list = $('[data-mail-boss-list]', root); const status = $('[data-mail-boss-status]', root); const more = $('[data-mail-boss-more]', root);
    let cursor = null; let busy = false; let shown = 0;
    const load = async () => {
      if (busy) return; busy = true; more.disabled = true;
      try {
        const rows = api.mailBossList ? await api.mailBossList({ limit: MAIL_BOSS_PAGE, before: cursor }) : [];
        rows.forEach((r) => list.insertAdjacentHTML('beforeend', toText(rowHtml(r, user, hosted))));
        shown += rows.length;
        if (rows.length) { const last = rows[rows.length - 1]; cursor = { sentAt: last.sentAt, id: last.id }; }
        more.hidden = rows.length < MAIL_BOSS_PAGE;
        status.hidden = shown > 0;
        status.textContent = shown > 0 ? '' : 'No emails have come in on CLA files yet.';
      } catch (e) {
        status.hidden = false;
        status.textContent = (e && e.mailBossRefused) ? e.message : 'The Mail Boss list could not be loaded. Refresh the page to try again.';
        more.hidden = true;
      } finally { busy = false; more.disabled = false; }
    };
    more.addEventListener('click', load);
    load();
  } };
}
