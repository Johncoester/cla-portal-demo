// ESIGN-ROOM-2 (John Coester, Dec 10 2026: "the signing should act just like docusign"): the staff prepare step before Send for signature.
// The PDF is drawn page by page. Staff pick a signer (each has a color), then drag Sign here / Initial here / Date signed / Text onto any
// page, or tap a field and then tap the page. Placed boxes can be moved, resized, marked optional, labelled (Text) and removed.
// Places are fractions of the page (0..1 from the top-left), the same as the signing page uses. Resolves with the boxes, or null on Back.
// FF-123 (Francis Santos, emails Dec 14 2026 3:08 PM and 3:42 PM ET): with contacts given, each field placed opens a popup that picks who it
// is for (tabs Signature / Initials / Date / Text, "Add Signature Line for", the Order Contacts with role tags, Search contacts..., + Add Recipient,
// Add / Cancel). The sidebar lists the recipients, with "Set signing order" and up / down. Then it resolves with { fields, recipients, signingOrder }.
import { html, raw, $, $$, toText } from '../ui.js?v=202611161500';
import { FIELD_KINDS, FIELD_SIZES, MAX_FIELDS, MAX_LABEL, signerColor, cleanField, checkPlacement } from '../data/esign-room.js?v=202612110400';
import { pdfFrom, ensureCss } from './esign-room.js?v=202612141900';
import { PICK_TABS, MAX_RECIPIENTS, pickTitle, filterRecipients, cannotPick, fromContact, checkManual, manualRecipient, moveRecipient, usedRecipients, checkRecipients, normEmail, cleanName } from '../data/esign-recipients.js?v=202612141900';

const KIND_ORDER = ['signature', 'initial', 'date', 'text'];
const r4 = (n) => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// the recipients in the sidebar (each has a color; with a signing order, a number and up / down)
export const signerChips = (signers, { pick = false, signingOrder = false, who = null } = {}) => signers.map((s, i) => html`<div class="esp-chip-row"><button type="button" class="esp-signer${(who ? s.profileId === who : i === 0) ? ' on' : ''}" data-esp-signer="${s.profileId}" style="--esp-fill:${signerColor(i)[0]};--esp-line:${signerColor(i)[1]}">${pick && signingOrder ? html`<span class="esp-ord" data-esp-ord>${i + 1}</span>` : html`<span class="esp-dot"></span>`}<span>${s.name}<span class="muted small"> ${s.roleLabel || ''}</span>${pick && !s.login ? html`<span class="muted small esp-nologin" data-esp-nologin> &middot; signs by email link, no portal account</span>` : ''}</span><span class="esp-n" data-esp-n="${s.profileId}">0</span></button>${pick && signingOrder ? html`<span class="esp-move"><button type="button" class="ghost" data-esp-up="${s.profileId}" aria-label="Move ${s.name} up" ${i === 0 ? raw('disabled') : ''}>&uarr;</button><button type="button" class="ghost" data-esp-down="${s.profileId}" aria-label="Move ${s.name} down" ${i === signers.length - 1 ? raw('disabled') : ''}>&darr;</button></span>` : ''}</div>`);

// FF-123: the recipient popup's list: who is already on this document, then the Order Contacts (search by name or role)
// noBook (CLA e-sign site, ESIGN-SITE-1): there is no order, so no Order Contacts list or search; people are added by name and email
export function pickList(onDoc, contacts, q = '', current = null, noBook = false) {
  const keys = new Set(onDoc.map((r) => r.key).filter(Boolean));
  const mine = filterRecipients(onDoc, q); const rest = filterRecipients((contacts || []).filter((c) => !keys.has(c.key)), q);
  const row = (id, r, why) => html`<label class="esp-pick-row${why ? ' off' : ''}" data-esp-pick-row="${id}"><input type="radio" name="esp-pick" value="${id}" ${why ? raw('disabled') : ''} ${!why && current && id === current ? raw('checked') : ''}><span class="esp-pick-name">${r.name}</span> <span class="esp-tag" data-esp-tag>${r.roleLabel || 'Recipient'}</span>${r.login === false ? html` <span class="muted small">no portal account</span>` : ''}${why ? html` <span class="muted small" data-esp-why>- ${why}</span>` : ''}</label>`;
  if (noBook) return mine.length ? html`<p class="esp-h">On this document</p>${mine.map((r) => row(r.profileId, r, ''))}` : html`<p class="muted small" data-esp-pick-none>Add who signs this field: their name and email.</p>`;
  return html`${mine.length ? html`<p class="esp-h">On this document</p>${mine.map((r) => row(r.profileId, r, ''))}` : ''}
    <p class="esp-h">Order Contacts</p>${rest.length ? rest.map((c) => row(c.key, c, cannotPick(c))) : html`<p class="muted small" data-esp-pick-none>${String(q || '').trim() ? 'No contact matches.' : 'No other contacts on this order.'}</p>`}`;
}
export function pickerHtml({ kind = 'signature', onDoc = [], contacts = [], allowManual = true, canSave = false, current = null, noBook = false } = {}) {
  const openNew = noBook && !onDoc.length;   // nobody to pick yet: the name and email boxes are open
  return html`<div class="esp-pick-wrap" data-esp-pick-wrap><div class="esp-pick" data-esp-pick role="dialog" aria-modal="true" aria-label="Who is this field for?">
    <div class="esp-tabs" role="tablist">${PICK_TABS.map(([k, l]) => html`<button type="button" role="tab" class="esp-tab${k === kind ? ' on' : ''}" data-esp-tab="${k}" aria-selected="${k === kind ? 'true' : 'false'}">${l}</button>`)}</div>
    <p class="esp-pick-title" data-esp-pick-title>${pickTitle(kind)}</p>
    ${noBook ? '' : html`<input type="search" class="esp-search" placeholder="Search contacts..." data-esp-pick-q aria-label="Search contacts" autocomplete="off">`}
    <div class="esp-pick-list" data-esp-pick-list>${pickList(onDoc, contacts, '', current, noBook)}</div>
    ${allowManual ? html`<button type="button" class="ghost esp-addnew" data-esp-addnew>+ Add Recipient</button>
    <div class="esp-new" data-esp-new ${openNew ? '' : raw('hidden')}><label>Name<input data-esp-new-name maxlength="80" autocomplete="off"></label><label>Email<input type="email" data-esp-new-email maxlength="254" autocomplete="off"></label>
      ${canSave ? html`<label class="check"><input type="checkbox" data-esp-new-save> Save to Order Contacts</label>` : ''}<p class="muted small">They get their own signing link by email and do not need ${noBook ? 'an account' : 'a portal account'}.${canSave ? ' Not saved: used for this document only.' : ''}</p></div>` : ''}
    <p class="err-text" data-esp-pick-err role="alert"></p>
    <div class="esp-pick-btns"><button type="button" class="m-btn" data-esp-pick-ok>Add</button><button type="button" class="ghost" data-esp-pick-cancel>Cancel</button></div>
  </div></div>`;
}

export function prepareShell(doc, signers, { contacts = null, signingOrder = false } = {}) {
  const pick = Array.isArray(contacts);
  return html`<div class="esr esp" data-esign-prepare role="dialog" aria-modal="true" aria-label="Place signing fields">
    <header class="esr-bar">
      <div class="esr-title"><strong>Place fields</strong><span class="esr-sub">${doc.name}</span></div>
      <div class="esr-actions"><button type="button" class="ghost" data-esp-back>Back</button><button type="button" class="m-btn esr-finish esr-ready" data-esp-send>Send</button></div>
    </header>
    <div class="esp-body">
      <aside class="esp-tools">
        <p class="esp-h">${pick ? 'Recipients' : 'Who is this field for?'}</p>
        ${pick ? html`<label class="check esp-order-on"><input type="checkbox" data-esp-order ${signingOrder ? raw('checked') : ''}> Set signing order</label>
        <p class="muted small" data-esp-order-help ${signingOrder ? '' : raw('hidden')}>Signers are emailed one after another in this order. Each next signer gets their email when the one before finishes.</p>` : ''}
        <div class="esp-signers" data-esp-signers>${signerChips(signers, { pick, signingOrder })}</div>
        ${pick ? html`<p class="muted small" data-esp-recips-empty ${signers.length ? raw('hidden') : ''}>Place a field on the page, then pick who it is for.</p>` : ''}
        <p class="esp-h">Fields</p>
        <div class="esp-palette">${KIND_ORDER.map((k) => html`<button type="button" class="esp-kind" data-esp-kind="${k}">${FIELD_KINDS[k]}</button>`)}</div>
        <p class="muted small esp-hint" data-esp-hint>Drag a field onto the page, or tap a field and then tap the page.</p>
        <div class="esp-sel" data-esp-sel hidden>
          <p class="esp-h" data-esp-sel-title>Selected field</p>
          ${pick ? html`<label>For<select data-esp-for></select></label>` : ''}
          <label class="check"><input type="checkbox" data-esp-required> Required</label>
          <label data-esp-label-row hidden>Label the signer sees<input data-esp-label maxlength="${MAX_LABEL}" placeholder="Text"></label>
          <button type="button" class="ghost danger" data-esp-delete>Remove field</button>
        </div>
        <p class="err-text" data-esp-err role="alert"></p>
        <p class="muted small">No fields placed? Each signer gets a Sign here box and a Date box at the end of the last page.</p>
        ${pick ? html`<p class="muted small" data-esp-order-note>Everyone signs at the same time unless you set a signing order.</p>` : ''}
      </aside>
      <main class="esr-doc esp-doc" data-esp-pages><p class="muted esr-loading">Opening the document&hellip;</p></main>
    </div>
  </div>`;
}

// doc: { id, name }; signers: [{ profileId, name, roleLabel }]; content: what api.getDocumentContent returned ({ dataUrl } or { blob })
// FF-123: contacts (api.listSignatureRecipients) turns on the recipient popup; allowManual offers + Add Recipient; saveContact({ name, email })
// adds the person to the Order Contacts and resolves with their list entry. signers then are the recipients already on this document.
export function prepareFields({ doc, signers = [], content, initial = [], contacts = null, allowManual = true, saveContact = null, signingOrder = false, noBook = false }) {
  ensureCss();
  const pickMode = Array.isArray(contacts); const book = pickMode ? contacts.slice() : [];
  let recips = signers.slice(); let order = !!signingOrder; let mseq = recips.filter((r) => r.manual).length;
  return new Promise((resolve) => {
    const holder = document.createElement('div'); holder.innerHTML = toText(prepareShell(doc, recips, { contacts: pickMode ? book : null, signingOrder: order }));
    const root = holder.firstElementChild; document.body.appendChild(root); document.body.classList.add('esp-open');
    const pagesEl = $('[data-esp-pages]', root); const err = $('[data-esp-err]', root); const sel = $('[data-esp-sel]', root);
    const colorOf = (id) => signerColor(Math.max(0, recips.findIndex((s) => s.profileId === id)));
    let who = recips[0] && recips[0].profileId; let armed = null; let selected = null; let seq = 0;
    const boxes = [];   // { id, signerId, kind, page, x, y, w, h, required, label, el }
    const done = (out) => { root.remove(); document.body.classList.remove('esp-open'); document.removeEventListener('keydown', onKey); resolve(out); };
    const counts = () => recips.forEach((s) => { const n = $(`[data-esp-n="${s.profileId}"]`, root); if (n) n.textContent = String(boxes.filter((b) => b.signerId === s.profileId).length); });
    const pageEl = (n) => $(`[data-esp-page="${n}"]`, root);
    const draw = (b) => {
      const [fill, line] = colorOf(b.signerId);
      Object.assign(b.el.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, background: fill, borderColor: line });
      const name = (recips.find((s) => s.profileId === b.signerId) || {}).name || '';
      $('[data-esp-box-lbl]', b.el).textContent = `${b.kind === 'text' && b.label ? b.label : FIELD_KINDS[b.kind]}${b.required ? '' : ' (optional)'}`;
      b.el.title = `${FIELD_KINDS[b.kind]} for ${name}`; b.el.setAttribute('aria-label', `${FIELD_KINDS[b.kind]} for ${name}, page ${b.page}`);
      b.el.classList.toggle('on', selected === b);
    };
    const select = (b) => {
      selected = b; boxes.forEach(draw); sel.hidden = !b; if (!b) return;
      $('[data-esp-sel-title]', root).textContent = `${FIELD_KINDS[b.kind]} for ${(recips.find((s) => s.profileId === b.signerId) || {}).name || ''}`;
      const forSel = $('[data-esp-for]', root);
      if (forSel) forSel.innerHTML = toText(html`${recips.map((s) => html`<option value="${s.profileId}" ${s.profileId === b.signerId ? raw('selected') : ''}>${s.name} (${s.roleLabel || 'Recipient'})</option>`)}`);
      $('[data-esp-required]', root).checked = b.required; $('[data-esp-label-row]', root).hidden = b.kind !== 'text'; $('[data-esp-label]', root).value = b.label || '';
    };
    const remove = (b) => { const i = boxes.indexOf(b); if (i < 0) return; boxes.splice(i, 1); b.el.remove(); if (selected === b) select(null); counts(); };
    const add = (kind, page, cx, cy, extra = {}) => {
      if (boxes.length >= MAX_FIELDS) { err.textContent = `Use at most ${MAX_FIELDS} fields.`; return null; }
      const size = FIELD_SIZES[kind]; const w = extra.w || size.w; const h = extra.h || size.h;
      const b = { id: `f${++seq}`, signerId: extra.signerId || who, kind, page, x: r4(clamp(cx - w / 2, 0, 1 - w)), y: r4(clamp(cy - h / 2, 0, 1 - h)), w, h, required: extra.required !== false, label: extra.label || '' };
      if (extra.x != null) { b.x = r4(clamp(extra.x, 0, 1 - w)); b.y = r4(clamp(extra.y, 0, 1 - h)); }
      const el = document.createElement('div'); el.className = `esp-box esp-${kind}`; el.tabIndex = 0; el.dataset.espBox = b.id; el.dataset.kind = kind;
      el.innerHTML = '<span class="esp-box-lbl" data-esp-box-lbl></span><button type="button" class="esp-x" data-esp-x aria-label="Remove field">&times;</button><span class="esp-grip" data-esp-grip aria-hidden="true"></span>';
      b.el = el; pageEl(page).appendChild(el); boxes.push(b); draw(b); counts(); err.textContent = '';
      // move / resize with a finger or the mouse
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('[data-esp-x]')) return;
        e.preventDefault(); select(b); el.setPointerCapture(e.pointerId);
        const r = el.parentElement.getBoundingClientRect(); const grip = !!e.target.closest('[data-esp-grip]');
        const start = { px: e.clientX, py: e.clientY, x: b.x, y: b.y, w: b.w, h: b.h };
        const move = (ev) => { const dx = (ev.clientX - start.px) / r.width; const dy = (ev.clientY - start.py) / r.height;
          if (grip) { b.w = r4(clamp(start.w + dx, 0.04, 1 - b.x)); b.h = r4(clamp(start.h + dy, 0.02, Math.min(0.3, 1 - b.y))); }
          else { b.x = r4(clamp(start.x + dx, 0, 1 - b.w)); b.y = r4(clamp(start.y + dy, 0, 1 - b.h)); }
          draw(b); };
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
      $('[data-esp-x]', el).addEventListener('click', (e) => { e.stopPropagation(); remove(b); });
      return b;
    };
    const dropAt = (kind, clientX, clientY) => {
      const target = document.elementFromPoint(clientX, clientY); const pg = target && target.closest && target.closest('[data-esp-page]');
      if (!pg || !root.contains(pg)) return null;
      const r = pg.getBoundingClientRect(); return add(kind, Number(pg.dataset.espPage), (clientX - r.left) / r.width, (clientY - r.top) / r.height);
    };
    // signer chips (FF-123: the list grows as recipients are picked; with a signing order, up / down)
    const chipsEl = $('[data-esp-signers]', root);
    const renderChips = () => {
      chipsEl.innerHTML = toText(signerChips(recips, { pick: pickMode, signingOrder: order, who }));
      const empty = $('[data-esp-recips-empty]', root); if (empty) empty.hidden = recips.length > 0;
      counts(); boxes.forEach(draw); if (selected) select(selected);
    };
    chipsEl.addEventListener('click', (e) => {
      const up = e.target.closest('[data-esp-up]'); const dn = e.target.closest('[data-esp-down]');
      if (up || dn) { recips = moveRecipient(recips, (up || dn).dataset[up ? 'espUp' : 'espDown'], up ? -1 : 1); renderChips(); return; }
      const btn = e.target.closest('[data-esp-signer]'); if (!btn) return;
      who = btn.dataset.espSigner; $$('[data-esp-signer]', root).forEach((z) => z.classList.toggle('on', z === btn));
    });
    const orderBox = $('[data-esp-order]', root);
    if (orderBox) orderBox.addEventListener('change', () => { order = orderBox.checked; $('[data-esp-order-help]', root).hidden = !order; renderChips(); });
    // FF-123: the recipient popup. Resolves with { ref, kind } or null (Cancel)
    const openPicker = (kind, current) => new Promise((done1) => {
      const w = document.createElement('div'); w.innerHTML = toText(pickerHtml({ kind, onDoc: recips, contacts: book, allowManual, canSave: typeof saveContact === 'function', current, noBook }));
      const el = w.firstElementChild; root.appendChild(el);
      let k = kind; const q = $('[data-esp-pick-q]', el); const list = $('[data-esp-pick-list]', el); const perr = $('[data-esp-pick-err]', el); const nw = $('[data-esp-new]', el); const okBtn = $('[data-esp-pick-ok]', el);
      const end = (v) => { el.remove(); done1(v); };
      const take = (r) => { if (!recips.some((z) => z.profileId === r.profileId)) recips.push(r); who = r.profileId; renderChips(); end({ ref: r.profileId, kind: k }); };
      $$('[data-esp-tab]', el).forEach((t) => t.addEventListener('click', () => { k = t.dataset.espTab; $$('[data-esp-tab]', el).forEach((z) => { z.classList.toggle('on', z === t); z.setAttribute('aria-selected', String(z === t)); }); $('[data-esp-pick-title]', el).textContent = pickTitle(k); }));
      if (q) q.addEventListener('input', () => { list.innerHTML = toText(pickList(recips, book, q.value, current)); });
      list.addEventListener('change', () => { if (nw) nw.hidden = true; });
      const addNew = $('[data-esp-addnew]', el);
      if (addNew) addNew.addEventListener('click', () => { nw.hidden = !nw.hidden; if (!nw.hidden) { $$('input[name=esp-pick]', el).forEach((i) => { i.checked = false; }); $('[data-esp-new-name]', el).focus(); } });
      $('[data-esp-pick-cancel]', el).addEventListener('click', () => end(null));
      el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } });
      okBtn.addEventListener('click', async () => {
        perr.textContent = '';
        if (nw && !nw.hidden) {
          const name = $('[data-esp-new-name]', el).value; const email = $('[data-esp-new-email]', el).value;
          const problem = checkManual({ name, email }, recips); if (problem) { perr.textContent = problem; return; }
          const save = $('[data-esp-new-save]', el);
          if (save && save.checked) {
            okBtn.disabled = true; okBtn.textContent = 'Saving...';
            try { const c = await saveContact({ name: cleanName(name), email: normEmail(email) }); if (!book.some((z) => z.key === c.key)) book.push(c); take(fromContact(c)); }
            catch (ex) { perr.textContent = ex.message || 'The contact could not be saved.'; okBtn.disabled = false; okBtn.textContent = 'Add'; }
            return;
          }
          take(manualRecipient({ name, email }, ++mseq)); return;
        }
        const chosen = $('input[name=esp-pick]:checked', el);
        if (!chosen) { perr.textContent = 'Pick who this field is for, or add a recipient.'; return; }
        const onDoc = recips.find((z) => z.profileId === chosen.value); if (onDoc) { take(onDoc); return; }
        const c = book.find((z) => z.key === chosen.value); if (!c) return;
        if (recips.length >= MAX_RECIPIENTS) { perr.textContent = `Use at most ${MAX_RECIPIENTS} recipients on one document.`; return; }
        if (c.email && recips.some((z) => normEmail(z.email) === normEmail(c.email))) { perr.textContent = `${c.name} has the same email as a recipient already on this document.`; return; }
        take(fromContact(c));
      });
      setTimeout(() => { const f = q || (nw && !nw.hidden ? $('[data-esp-new-name]', el) : null); if (f) f.focus(); }, 0);
    });
    // a field the processor just placed: without contacts, as before; with contacts, ask who it is for (Cancel removes it)
    const placed = async (b) => {
      if (!pickMode) { select(b); return; }
      const res = await openPicker(b.kind, who && recips.some((r) => r.profileId === who) ? who : null);
      if (!res) { remove(b); return; }
      let nb = b;
      if (res.kind !== b.kind) { const at = { page: b.page, x: b.x, y: b.y, required: b.required }; remove(b); nb = add(res.kind, at.page, 0, 0, { x: at.x, y: at.y, signerId: res.ref }); if (!nb) return; }
      nb.signerId = res.ref; draw(nb); counts(); select(nb);
    };
    const forSel = $('[data-esp-for]', root);
    if (forSel) forSel.addEventListener('change', () => { if (selected) { selected.signerId = forSel.value; draw(selected); counts(); select(selected); } });
    // palette: drag onto a page, or tap then tap the page
    $$('[data-esp-kind]', root).forEach((btn) => btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const kind = btn.dataset.espKind; const sx = e.clientX; const sy = e.clientY; let ghost = null;
      const [fill, line] = colorOf(who);
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        if (!ghost) { ghost = document.createElement('div'); ghost.className = 'esp-ghost'; ghost.textContent = FIELD_KINDS[kind]; Object.assign(ghost.style, { background: fill, borderColor: line }); document.body.appendChild(ghost); }
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
      };
      const up = (ev) => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
        if (ghost) { ghost.remove(); const b = dropAt(kind, ev.clientX, ev.clientY); if (b) placed(b); armed = null; }
        else { armed = armed === kind ? null : kind; }
        $$('[data-esp-kind]', root).forEach((z) => z.classList.toggle('on', z.dataset.espKind === armed));
        $('[data-esp-hint]', root).textContent = armed ? `Now tap the page where the ${FIELD_KINDS[armed]} box goes.` : 'Drag a field onto the page, or tap a field and then tap the page.';
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
    }));
    pagesEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-esp-box]')) return;
      const pg = e.target.closest('[data-esp-page]'); if (!pg) return;
      if (!armed) { select(null); return; }
      const r = pg.getBoundingClientRect(); const b = add(armed, Number(pg.dataset.espPage), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      armed = null; $$('[data-esp-kind]', root).forEach((z) => z.classList.remove('on')); $('[data-esp-hint]', root).textContent = 'Drag a field onto the page, or tap a field and then tap the page.';
      if (b) placed(b);
    });
    // selected field settings
    $('[data-esp-required]', root).addEventListener('change', (e) => { if (selected) { selected.required = e.target.checked; draw(selected); } });
    $('[data-esp-label]', root).addEventListener('input', (e) => { if (selected) { selected.label = e.target.value.slice(0, MAX_LABEL); draw(selected); } });
    $('[data-esp-delete]', root).addEventListener('click', () => { if (selected) remove(selected); });
    const onKey = (e) => {
      if (e.key === 'Escape' && armed) { armed = null; $$('[data-esp-kind]', root).forEach((z) => z.classList.remove('on')); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected && document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-esp-box]')) { e.preventDefault(); remove(selected); }
    };
    document.addEventListener('keydown', onKey);
    $('[data-esp-back]', root).addEventListener('click', () => done(null));
    $('[data-esp-send]', root).addEventListener('click', () => {
      const out = boxes.map((b) => cleanField({ ...b, label: b.label }, pageCount)).filter(Boolean);
      if (pickMode) {
        const used = usedRecipients(recips, out); const problem = checkRecipients(recips, out) || checkPlacement(out, used);
        if (problem) { err.textContent = problem; return; }
        done({ fields: out, recipients: used, signingOrder: order && used.length > 1 }); return;
      }
      const problem = checkPlacement(out, signers); if (problem) { err.textContent = problem; return; }
      done(out);
    });
    // pages
    let pageCount = 0;
    (async () => {
      try {
        const pdf = await pdfFrom(content); pageCount = pdf.numPages; pagesEl.innerHTML = '';
        const width = Math.min(pagesEl.clientWidth || 800, 900); const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
        for (let n = 1; n <= pageCount; n++) {
          const page = await pdf.getPage(n); const base = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const wrap = document.createElement('div'); wrap.className = 'esr-page esp-page'; wrap.dataset.espPage = String(n); wrap.style.aspectRatio = `${base.width} / ${base.height}`;
          const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); wrap.appendChild(c);
          const lbl = document.createElement('div'); lbl.className = 'esr-pageno'; lbl.textContent = `Page ${n} of ${pageCount}`; wrap.appendChild(lbl);
          pagesEl.appendChild(wrap); await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        }
        initial.forEach((f) => { const pg = Math.min(f.page || pageCount, pageCount); if (pageEl(pg)) add(f.kind, pg, 0, 0, { ...f, x: f.x, y: f.y }); });
        select(null);
      } catch (e) { pagesEl.innerHTML = toText(html`<p class="err-text esr-loading">${e.message || 'The document could not be opened.'}</p>`); }
    })();
  });
}
