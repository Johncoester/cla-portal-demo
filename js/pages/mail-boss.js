// MF-176 Mail Boss tab on My Orders (#/orders?view=mail). Loaded only when the tab is opened, so My Orders itself makes no extra call.
import { html, toText, fmtDateTime, pill, $, raw } from '../ui.js?v=202611161500';
import { canUseMailBoss, mailBossHref, mailBossAddress, mailBossAge, MAIL_BOSS_PAGE, MAIL_BOSS_STATUSES, MAIL_BOSS_SORTS } from '../data/mail-boss.js?v=202612290770';

const tabs = (active) => html`<ul class="nav-tabs" data-mail-boss-tabs><li><a href="#/orders">Open Orders</a></li><li><a class="${active ? 'active' : ''}" href="#/orders?view=mail" ${active ? raw('aria-current="page"') : ''}>Mail Boss</a></li></ul>`;

const rowHtml = (r, user, hosted) => {
  const href = mailBossHref(r, user, hosted);
  const sender = r.fromName || r.fromEmail || '(unknown sender)';
  return html`<li class="mb-row${r.unread ? ' unread' : ''}" data-mail-boss-row="${r.id}"${r.unread ? raw(' data-mail-boss-unread="1"') : ''}>
    <a class="mb-link" href="${href}">
      <span class="mb-when">${mailBossAge(r.sentAt) ? html`<strong class="mb-age" data-mail-boss-age title="How long ago this email came in">${mailBossAge(r.sentAt)}</strong>` : ''}${fmtDateTime(r.sentAt)}</span>
      <span class="mb-from"><strong>${sender}</strong>${r.fromName && r.fromEmail ? html` <span class="muted">&lt;${r.fromEmail}&gt;</span>` : ''}</span>
      <span class="mb-subject">${r.subject || '(no subject)'}${r.unread ? html` <span data-mail-boss-unread-tag>${pill('Unread', 'warn')}</span>` : ''}</span>
      <span class="mb-snippet muted small">${r.snippet || ''}</span>
      <span class="mb-file"><span class="mb-file-no">${r.fileNumber}</span> <span class="muted">${mailBossAddress(r)}</span>${r.fileStatus && r.fileStatus !== 'Open' ? html` ${pill(r.fileStatus)}` : ''}</span>
    </a></li>`;
};

// MF-189 filters, sorting and search
const filtersHtml = () => html`<form class="filter-bar mb-filters" data-mail-boss-filters role="search">
      <label class="mb-search">Search<input type="search" data-mb="search" maxlength="100" placeholder="File number, address, sender or subject" autocomplete="off"></label>
      <label>Show<select data-mb="unread"><option value="">All emails</option><option value="1">Unread only</option></select></label>
      <label>File status<select data-mb="status"><option value="">All statuses</option>${MAIL_BOSS_STATUSES.map((s) => html`<option value="${s}">${s}</option>`)}</select></label>
      <label>Assigned processor<select data-mb="processor"><option value="">All processors</option></select></label>
      <label>Sort<select data-mb="sort">${MAIL_BOSS_SORTS.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></label>
      <button type="button" class="ghost" data-mail-boss-clear hidden>Clear</button>
    </form>`;

export async function render({ api, user }) {
  if (!canUseMailBoss(user)) throw new Error('Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.');
  const hosted = api.mode === 'supabase';
  const body = html`<div class="box-title"><h2 data-tab-title><span class="h-ico"></span>Mail Boss</h2></div>
    ${tabs(true)}
    <div class="card" data-mail-boss>
      <p class="small muted" data-mail-boss-help>Emails that came in on CLA files, newest first unless you sort them. Open one to read it and reply from the file's Email tab.</p>
      ${hosted ? '' : html`<div class="notice" data-mail-boss-demo>Demo: file emails are only on CLA Portal Live Test, so this list is empty here.</div>`}
      ${api.mailBossSearch ? filtersHtml() : ''}
      <p class="muted" data-mail-boss-status role="status">Loading emails...</p>
      <ul class="plain mb-list" data-mail-boss-list></ul>
      <p><button type="button" class="ghost" data-mail-boss-more hidden>Show older emails</button></p>
    </div>`;
  return { title: 'Mail Boss', crumbs: [['Your Orders', '#/orders'], ['Mail Boss']], body, mount(root) {
    const list = $('[data-mail-boss-list]', root); const status = $('[data-mail-boss-status]', root); const more = $('[data-mail-boss-more]', root);
    const form = $('[data-mail-boss-filters]', root);
    const field = (k) => $('[data-mb="' + k + '"]', form);
    const none = { search: '', unread: false, status: '', processor: '', sort: 'newest' };
    let f = { ...none }; let canSearch = !!form; let haveProcessors = false; let gen = 0; let timer = null;
    let cursor = null; let busy = false; let shown = 0; let offset = 0; let seen = new Set();
    const filtered = () => !!(f.search || f.unread || f.status || f.processor);
    const load = async () => {
      if (busy) return; busy = true; more.disabled = true;
      const mine = gen;
      try {
        let rows = null;
        if (canSearch) {
          const res = await api.mailBossSearch({ ...f, limit: MAIL_BOSS_PAGE, offset, withProcessors: !haveProcessors });
          if (mine !== gen) return;
          if (res.unsupported) { canSearch = false; form.hidden = true; f = { ...none }; } else {
            rows = res.rows || [];
            if (res.processors && !haveProcessors) {
              haveProcessors = true;
              field('processor').insertAdjacentHTML('beforeend', toText(html`${res.processors.map((x) => html`<option value="${x.id}">${x.name}</option>`)}<option value="none">No processor assigned</option>`));
            }
          }
        }
        if (!rows) rows = api.mailBossList ? await api.mailBossList({ limit: MAIL_BOSS_PAGE, before: cursor }) : [];
        if (mine !== gen) return;
        offset += rows.length;
        const fresh = rows.filter((r) => !seen.has(r.id));
        fresh.forEach((r) => { seen.add(r.id); list.insertAdjacentHTML('beforeend', toText(rowHtml(r, user, hosted))); });
        shown += fresh.length;
        if (rows.length) { const last = rows[rows.length - 1]; cursor = { sentAt: last.sentAt, id: last.id }; }
        more.hidden = rows.length < MAIL_BOSS_PAGE;
        more.textContent = f.sort === 'newest' ? 'Show older emails' : 'Show more emails';
        status.hidden = shown > 0;
        status.textContent = shown > 0 ? '' : filtered() ? 'No emails match these filters.' : 'No emails have come in on CLA files yet.';
      } catch (e) {
        if (mine !== gen) return;
        status.hidden = false;
        status.textContent = (e && e.mailBossRefused) ? e.message : 'The Mail Boss list could not be loaded. Refresh the page to try again.';
        more.hidden = true;
      } finally { if (mine === gen) { busy = false; more.disabled = false; } }
    };
    more.addEventListener('click', load);
    if (form) {
      const clear = $('[data-mail-boss-clear]', form);
      const apply = () => {
        clearTimeout(timer);
        const next = { search: String(field('search').value || '').trim(), unread: field('unread').value === '1', status: field('status').value || '', processor: field('processor').value || '', sort: field('sort').value || 'newest' };
        if (Object.keys(next).every((k) => next[k] === f[k])) return;
        f = next; gen += 1; busy = false; cursor = null; shown = 0; offset = 0; seen = new Set();
        list.innerHTML = ''; more.hidden = true; status.hidden = false; status.textContent = 'Loading emails...';
        clear.hidden = !filtered() && f.sort === 'newest';
        load();
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
      field('search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 350); });
      ['unread', 'status', 'processor', 'sort'].forEach((k) => field(k).addEventListener('change', apply));
      clear.addEventListener('click', () => {
        ['search', 'unread', 'status', 'processor'].forEach((k) => { field(k).value = ''; });
        field('sort').value = 'newest';
        apply();
      });
    }
    load();
  } };
}
