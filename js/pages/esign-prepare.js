// ESIGN-ROOM-2 (John Coester, Dec 10 2026: "the signing should act just like docusign"): the staff prepare step before Send for signature.
// The PDF is drawn page by page. Staff pick a signer (each has a color), then drag Sign here / Initial here / Date signed / Text onto any
// page, or tap a field and then tap the page. Placed boxes can be moved, resized, marked optional, labelled (Text) and removed.
// Places are fractions of the page (0..1 from the top-left), the same as the signing page uses. Resolves with the boxes, or null on Back.
import { html, $, $$, toText } from '../ui.js?v=202611161500';
import { FIELD_KINDS, FIELD_SIZES, MAX_FIELDS, MAX_LABEL, signerColor, cleanField, checkPlacement } from '../data/esign-room.js?v=202612110100';
import { pdfFrom, ensureCss } from './esign-room.js?v=202612110100';

const KIND_ORDER = ['signature', 'initial', 'date', 'text'];
const r4 = (n) => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function prepareShell(doc, signers) {
  return html`<div class="esr esp" data-esign-prepare role="dialog" aria-modal="true" aria-label="Place signing fields">
    <header class="esr-bar">
      <div class="esr-title"><strong>Place fields</strong><span class="esr-sub">${doc.name}</span></div>
      <div class="esr-actions"><button type="button" class="ghost" data-esp-back>Back</button><button type="button" class="m-btn esr-finish esr-ready" data-esp-send>Send</button></div>
    </header>
    <div class="esp-body">
      <aside class="esp-tools">
        <p class="esp-h">Who is this field for?</p>
        <div class="esp-signers">${signers.map((s, i) => html`<button type="button" class="esp-signer${i === 0 ? ' on' : ''}" data-esp-signer="${s.profileId}" style="--esp-fill:${signerColor(i)[0]};--esp-line:${signerColor(i)[1]}"><span class="esp-dot"></span><span>${s.name}<span class="muted small"> ${s.roleLabel || ''}</span></span><span class="esp-n" data-esp-n="${s.profileId}">0</span></button>`)}</div>
        <p class="esp-h">Fields</p>
        <div class="esp-palette">${KIND_ORDER.map((k) => html`<button type="button" class="esp-kind" data-esp-kind="${k}">${FIELD_KINDS[k]}</button>`)}</div>
        <p class="muted small esp-hint" data-esp-hint>Drag a field onto the page, or tap a field and then tap the page.</p>
        <div class="esp-sel" data-esp-sel hidden>
          <p class="esp-h" data-esp-sel-title>Selected field</p>
          <label class="check"><input type="checkbox" data-esp-required> Required</label>
          <label data-esp-label-row hidden>Label the signer sees<input data-esp-label maxlength="${MAX_LABEL}" placeholder="Text"></label>
          <button type="button" class="ghost danger" data-esp-delete>Remove field</button>
        </div>
        <p class="err-text" data-esp-err role="alert"></p>
        <p class="muted small">No fields placed? Each signer gets a Sign here box and a Date box at the end of the last page.</p>
      </aside>
      <main class="esr-doc esp-doc" data-esp-pages><p class="muted esr-loading">Opening the document&hellip;</p></main>
    </div>
  </div>`;
}

// doc: { id, name }; signers: [{ profileId, name, roleLabel }]; content: what api.getDocumentContent returned ({ dataUrl } or { blob })
export function prepareFields({ doc, signers, content, initial = [] }) {
  ensureCss();
  return new Promise((resolve) => {
    const holder = document.createElement('div'); holder.innerHTML = toText(prepareShell(doc, signers));
    const root = holder.firstElementChild; document.body.appendChild(root); document.body.classList.add('esp-open');
    const pagesEl = $('[data-esp-pages]', root); const err = $('[data-esp-err]', root); const sel = $('[data-esp-sel]', root);
    const colorOf = (id) => signerColor(Math.max(0, signers.findIndex((s) => s.profileId === id)));
    let who = signers[0] && signers[0].profileId; let armed = null; let selected = null; let seq = 0;
    const boxes = [];   // { id, signerId, kind, page, x, y, w, h, required, label, el }
    const done = (out) => { root.remove(); document.body.classList.remove('esp-open'); document.removeEventListener('keydown', onKey); resolve(out); };
    const counts = () => signers.forEach((s) => { const n = $(`[data-esp-n="${s.profileId}"]`, root); if (n) n.textContent = String(boxes.filter((b) => b.signerId === s.profileId).length); });
    const pageEl = (n) => $(`[data-esp-page="${n}"]`, root);
    const draw = (b) => {
      const [fill, line] = colorOf(b.signerId);
      Object.assign(b.el.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, background: fill, borderColor: line });
      const name = (signers.find((s) => s.profileId === b.signerId) || {}).name || '';
      $('[data-esp-box-lbl]', b.el).textContent = `${b.kind === 'text' && b.label ? b.label : FIELD_KINDS[b.kind]}${b.required ? '' : ' (optional)'}`;
      b.el.title = `${FIELD_KINDS[b.kind]} for ${name}`; b.el.setAttribute('aria-label', `${FIELD_KINDS[b.kind]} for ${name}, page ${b.page}`);
      b.el.classList.toggle('on', selected === b);
    };
    const select = (b) => {
      selected = b; boxes.forEach(draw); sel.hidden = !b; if (!b) return;
      $('[data-esp-sel-title]', root).textContent = `${FIELD_KINDS[b.kind]} for ${(signers.find((s) => s.profileId === b.signerId) || {}).name || ''}`;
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
    // signer chips
    $$('[data-esp-signer]', root).forEach((btn) => btn.addEventListener('click', () => { who = btn.dataset.espSigner; $$('[data-esp-signer]', root).forEach((z) => z.classList.toggle('on', z === btn)); }));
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
        if (ghost) { ghost.remove(); const b = dropAt(kind, ev.clientX, ev.clientY); if (b) select(b); armed = null; }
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
      if (b) select(b);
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
