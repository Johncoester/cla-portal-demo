// Left-side shortcuts on a CRM record (Janine, CRM Feedback 28 item 3, then Feedback 36).
// Feedback 36 (Janine, Nov 20 2026, 12:40 PM ET): the module links moved to the CRM top tabs.
// This panel keeps only the record's own shortcuts, and only when that section is already on the page.
// Order: Notes, Deals, Open Activities, Closed Activities, Emails, Attachments.
// Deals stays when the record already lists its orders (a client or a company). A deal record has no Deals shortcut.
// JN-CRM-DEAL-SHORTCUT-COUNTS (tracker row 558): every shortcut shows the count already in that section, including (0).
// Open Activities is the one number on that section (tasks, meetings, and calls together).
// Nothing is loaded here. The number is read from the section the record page already drew, and it updates when that section changes.
// On a wide screen the panel stays put while the record scrolls. On a narrow screen the shortcuts wrap across the top.
import { html, raw, toText } from '../ui.js?v=202611161500';

export const SHORTCUTS = [
  ['notes', 'Notes', '[data-notes]'],
  ['deals', 'Deals', '[data-crm-orders]'],
  ['open', 'Open Activities', '[data-open-acts]'],
  ['closed', 'Closed Activities', '[data-closed-acts]'],
  ['emails', 'Emails', '[data-emails-list]'],
  ['attachments', 'Attachments', '[data-attachments]'],
];

const ROW_OF = {
  notes: '[data-note]',
  deals: '[data-order]',
  open: '[data-act]',
  closed: '[data-act]',
  emails: '[data-email-row]',
  attachments: '[data-att]',
};

const CSS = `
.crm-record.has-shortcuts { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: var(--s4); align-items: start; }
.crm-record-main { min-width: 0; }
.crm-shortcuts { position: sticky; top: calc(var(--topbar-h) + 8px); z-index: 4; display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 8px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); box-shadow: var(--sh-1); }
.crm-shortcut { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 6px; width: 100%; max-width: 100%; text-align: left; text-decoration: none; background: transparent; border: 0; border-radius: var(--r); padding: 8px 10px; color: var(--ink-2); font-weight: 600; font-size: var(--fs-sm); cursor: pointer; }
.crm-shortcut-name { min-width: 0; }
.crm-shortcut:hover { background: var(--surface-2); color: var(--ink); }
.crm-shortcut-count { flex: none; white-space: nowrap; color: var(--ink-3); font-weight: 700; }
.crm-shortcut[aria-current="true"] { background: var(--navy-100); color: var(--navy-800); }
.crm-record-main [data-crm-orders],
.crm-record-main [data-notes],
.crm-record-main [data-open-acts],
.crm-record-main [data-closed-acts],
.crm-record-main [data-emails-list],
.crm-record-main [data-attachments] { scroll-margin-top: calc(var(--topbar-h) + 8px); }
@media (max-width: 800px) {
  .crm-record.has-shortcuts { grid-template-columns: minmax(0, 1fr); }
  .crm-shortcuts { position: static; flex-direction: row; flex-wrap: wrap; top: auto; }
  .crm-shortcut { width: auto; flex: 1 1 auto; min-height: 40px; }
}
`;

export function recordShell(inner) {
  return html`<div class="crm-record has-shortcuts" data-crm-record>
    <nav class="crm-shortcuts" data-crm-shortcuts aria-label="Related lists"></nav>
    <div class="crm-record-main" data-crm-record-main>${inner}</div>
  </div><style id="crm-shortcut-css">${raw(CSS)}</style>`;
}

// Digits only. A header that is not a plain number is ignored so a name cannot land in the shortcut.
function digits(value) {
  const s = String(value == null ? '' : value).trim();
  return /^\d+$/.test(s) ? s : '';
}

// The number already written on that section. Notes, activities, emails, and files put it in the heading.
// Orders put it in the totals line ("N order(s)"). An empty section is 0.
function sectionCount(section, key) {
  const head = section && section.querySelector('h3');
  const heading = head ? String(head.textContent || '').match(/\((\d+)\)/) : null;
  if (heading) return heading[1];
  if (key === 'deals') {
    const strong = section && section.querySelector('[data-order-totals] strong');
    const fromTotals = digits(strong && strong.textContent);
    if (fromTotals !== '') return fromTotals;
  }
  const sel = ROW_OF[key];
  const rows = section && sel ? section.querySelectorAll(sel).length : 0;
  return String(rows);
}

function jump(nav, main, btn) {
  const tag = btn ? String(btn.tagName).toUpperCase() : '';
  if (!btn || tag === 'A' || tag === 'SPAN') return;
  const spec = SHORTCUTS.find(([key]) => key === btn.getAttribute('data-crm-jump'));
  if (!spec || !spec[2]) return;
  const el = main.querySelector(spec[2]);
  if (!el) return;
  nav.querySelectorAll('[data-crm-jump]').forEach((b) => b.removeAttribute('aria-current'));
  btn.setAttribute('aria-current', 'true');
  if (!el.id) el.id = 'crm-section-' + spec[0];
  btn.setAttribute('aria-controls', el.id);
  const go = el.scrollIntoView;
  if (typeof go !== 'function') return;
  try { go.call(el, { behavior: 'smooth', block: 'start' }); }
  catch { try { go.call(el); } catch { /* a test page has no layout */ } }
}

function panelItems(main) {
  return SHORTCUTS.filter(([, , sel]) => main.querySelector(sel)).map(([key, label, sel]) => {
    return [key, label, sectionCount(main.querySelector(sel), key)];
  });
}

function shortcutHtml([key, label, count]) {
  const n = digits(count) || '0';
  return html`<button type="button" class="crm-shortcut" data-crm-jump="${key}"><span class="crm-shortcut-name">${label}</span> <span class="crm-shortcut-count" data-crm-count="${n}">(${n})</span></button>`;
}

function fill(nav, shell, main) {
  const current = nav.querySelector('[aria-current="true"]');
  const currentKey = current ? current.getAttribute('data-crm-jump') : '';
  const found = panelItems(main);
  shell.classList.toggle('has-shortcuts', found.length > 0);
  if (!found.length) { nav.hidden = true; nav.innerHTML = ''; return []; }
  nav.hidden = false;
  nav.innerHTML = toText(found.map(shortcutHtml));
  if (currentKey) {
    const again = [...nav.querySelectorAll('[data-crm-jump]')].find((b) => b.getAttribute('data-crm-jump') === currentKey);
    if (again) again.setAttribute('aria-current', 'true');
  }
  return found.map(([key]) => key);
}

// The sections redraw themselves (a note, a task). Read the new headings. No request.
function watch(main, nav, shell) {
  const Obs = typeof window !== 'undefined' && typeof window.MutationObserver === 'function' ? window.MutationObserver : null;
  if (!Obs || main.dataset.crmCountsWatch === '1') return;
  main.dataset.crmCountsWatch = '1';
  try {
    const obs = new Obs(() => { fill(nav, shell, main); });
    obs.observe(main, { childList: true, subtree: true });
  } catch { /* the first counts still show when a page has no observer */ }
}

// Fills the panel. Returns the shortcut keys that were shown, in panel order.
export function wireShortcuts(root) {
  const scope = root && root.querySelector ? root : null;
  if (!scope) return [];
  const shell = scope.querySelector('[data-crm-record]');
  const nav = scope.querySelector('[data-crm-shortcuts]');
  const main = scope.querySelector('[data-crm-record-main]') || scope;
  if (!nav || !shell) return [];
  const keys = fill(nav, shell, main);
  if (nav.dataset.wired !== '1') {
    nav.dataset.wired = '1';
    nav.addEventListener('click', (e) => {
      const t = e.target;
      const btn = t && typeof t.closest === 'function' ? t.closest('[data-crm-jump]') : null;
      if (!btn || !nav.contains(btn)) return;
      jump(nav, main, btn);
    });
  }
  watch(main, nav, shell);
  return keys;
}
