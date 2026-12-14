// DocuSign-style signing page (ESIGN-ROOM, John Coester, Dec 10 2026: "the signing should act just like docusign or any other signing
// system"; "when someone gets an email with the link, the link will take them where to sign"). Used by #/sign/<token> (the email link, no
// sign-in) and by a signed-in signer's Sign task (the task asks for a fresh link for that signer and opens the same page).
// The document is drawn on screen with yellow Sign here / Initial here / Date tags. Start and Next jump to each required tag. The signer
// adopts a signature once (name filled in; pick a style or draw), each tag press stamps it on the page, and Finish is ready once every
// required tag is done. Decline is under Other actions. Works on a phone: the page fits the screen and Finish moves to the bottom bar.
import { html, $, $$, toast, toText, fmtDateTime } from '../ui.js?v=202611161500';
import { agreementOf } from '../data/agreements.js?v=202611314100';
import { FIELD_KINDS, MAX_TEXT, ROOM_CONSENT_TEXT, ROOM_ADOPT_TEXT, progress, pageIn, initialsOf, todayText, checkFinish } from '../data/esign-room.js?v=202612110400';

const PDFJS = '../data/vendor/pdfjs/pdf.min.mjs?v=202612102300';
const PDFJS_WORKER = '../data/vendor/pdfjs/pdf.worker.min.mjs?v=202612102300';
const CSS = 'css/esign-room.css?v=202612141800';
// handwriting styles; the fonts ship with the portal (assets/fonts/signature, SIL Open Font License) so a signature looks the same on every device
export const ROOM_FONTS = [
  { key: 'script', label: 'Script', css: '"CLA Sign Dancing", "Segoe Script", cursive' },
  { key: 'formal', label: 'Formal', css: '"CLA Sign Vibes", "Brush Script MT", cursive' },
  { key: 'hand', label: 'Handwriting', css: '"CLA Sign Caveat", "Bradley Hand", cursive' },
];
const fontsReady = () => (globalThis.document && document.fonts ? Promise.all(ROOM_FONTS.map((f) => document.fonts.load(`40px ${f.css}`).catch(() => null))) : Promise.resolve());

export function ensureCss(doc = document) {
  if (doc.querySelector('link[data-esign-room-css]')) return;
  const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; l.setAttribute('data-esign-room-css', ''); doc.head.appendChild(l);
}
// a typed name drawn in a signature style, sized for a signature (wide) or initials (narrow) box
export function styleImage(text, fontKey = 'script', { w = 600, h = 160 } = {}, doc = document) {
  const f = ROOM_FONTS.find((z) => z.key === fontKey) || ROOM_FONTS[0];
  const c = doc.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.clearRect(0, 0, w, h); g.fillStyle = '#0b2a6b'; g.textBaseline = 'middle'; g.textAlign = 'center';
  let size = Math.round(h * 0.78); const t = String(text || '').trim().slice(0, 80);
  do { g.font = `${f.italic ? 'italic ' : ''}${size}px ${f.css}`; size -= 3; } while (size > 14 && g.measureText(t).width > w - 24);
  g.fillText(t, w / 2, h / 2 + 2);
  return c.toDataURL('image/png');
}
export async function pdfFrom(src) {
  const lib = await import(PDFJS);
  lib.GlobalWorkerOptions.workerSrc = new URL(PDFJS_WORKER, import.meta.url).href;
  let data;
  if (src.dataUrl) { const b64 = String(src.dataUrl).split(',')[1] || ''; const bin = atob(b64); data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i); }
  else { const r = await fetch(src.url, { credentials: 'omit', cache: 'no-store' }); if (!r.ok) throw new Error('The document could not be opened. Reload the page to try again.'); data = new Uint8Array(await r.arrayBuffer()); }
  return lib.getDocument({ data, isEvalSupported: false }).promise;
}

// ESIGN-DONE: a PDF shown on the page, every page fitted to the width, with a Download button (the bytes are fetched once; the download
// link is made in the browser, so it keeps working after the 60-second link has run out)
export async function viewPdf(el, src, name = 'document.pdf') {
  el.innerHTML = '<p class="muted small" data-esr-pdf-loading>Opening the document...</p>';
  let data;
  if (src.dataUrl) { const b64 = String(src.dataUrl).split(',')[1] || ''; const bin = atob(b64); data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i); }
  else { const r = await fetch(src.url, { credentials: 'omit', cache: 'no-store' }); if (!r.ok) throw new Error('The document could not be opened. Reload the page to try again.'); data = new Uint8Array(await r.arrayBuffer()); }
  const href = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
  const file = String(name || 'document.pdf').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 150);
  const lib = await import(PDFJS);
  lib.GlobalWorkerOptions.workerSrc = new URL(PDFJS_WORKER, import.meta.url).href;
  const pdf = await lib.getDocument({ data: data.slice(), isEvalSupported: false }).promise;
  el.innerHTML = '';
  const bar = document.createElement('p'); bar.className = 'esr-done-bar';
  const a = document.createElement('a'); a.className = 'm-btn'; a.href = href; a.download = file.endsWith('.pdf') ? file : `${file}.pdf`; a.textContent = 'Download the completed PDF'; a.setAttribute('data-esr-download', '');
  const n = document.createElement('span'); n.className = 'muted small'; n.textContent = `${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'}, ends with the Certificate of Completion`;
  bar.append(a, ' ', n); el.appendChild(bar);
  const pages = document.createElement('div'); pages.className = 'esr-done-pages'; pages.setAttribute('data-esr-done-pages', String(pdf.numPages)); el.appendChild(pages);
  const width = Math.min(900, Math.max(260, (el.clientWidth || 600) - 4));
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i); const base = page.getViewport({ scale: 1 }); const scale = width / base.width; const vp = page.getViewport({ scale: scale * (globalThis.devicePixelRatio > 1 ? 2 : 1) });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.className = 'esr-done-page'; c.setAttribute('aria-label', `Page ${i} of ${pdf.numPages}`);
    pages.appendChild(c);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  return pdf.numPages;
}

// ESIGN-DONE: a Completed item (side list) or "View the completed document": the server checks it is the link holder's own completed request
// on this order and hands back a 60-second link; shown on the page (or in a window over the signing page)
export async function openCompletedFrom(root, api, token, requestId) {
  if (!api.completedSigningPdf) return;
  const got = await api.completedSigningPdf(token, requestId || null);
  let el = root.querySelector('[data-esr-doneview]:not([data-esr-completed])');
  if (!el) {
    const box = document.createElement('div'); box.className = 'esr-modal'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('data-esr-done-box', '');
    box.innerHTML = toText(html`<div class="esr-modal-in esr-done-modal"><h3>${got.name || 'Completed document'}</h3><div data-esr-doneview></div><div class="esr-modal-btns"><button type="button" class="ghost" data-esr-done-close>Close</button></div></div>`);
    document.body.appendChild(box);
    box.querySelector('[data-esr-done-close]').addEventListener('click', () => box.remove());
    el = box.querySelector('[data-esr-doneview]');
  }
  await viewPdf(el, got, got.name);
}

// the outer screens (bad link, already signed, cancelled) share the login card look
const card = (inner) => html`<div class="login-page esr-msg-page"><div class="login-card"><img src="assets/img/login-logo-new.png" alt="C.L.A. Title &amp; Escrow" class="sched-logo">${inner}</div></div>`;
// ESIGN-BACK (John, test video Dec 10 2026 7:04 PM ET): "Go to my portal" opens the signer's order; signed out, the portal asks them to
// sign in first and then returns to the order (the saved-link rule from PR 612)
const DEAL_ID_RE = /^[\w-]{1,64}$/;   // the same characters the saved-link rule (PR 612) accepts
export const portalHref = (v, portalBack = '') => (portalBack || (v && DEAL_ID_RE.test(String(v.dealId || '')) ? `#/deals/${v.dealId}` : ''));
const portalBtn = (v, portalBack = '') => { const href = portalHref(v, portalBack); return href ? html`<p><a class="m-btn" href="${href}" data-esr-portal>Go to my portal</a></p>` : ''; };
// ESIGN-LIST (John, test video Dec 10 2026 7:04 PM ET): this signer's own signature requests on the same order, with status, and a click
// that opens the next one (the server checks it is theirs, on this order and still open, then hands back a link for it)
// ESIGN-DONE: Completed once everyone has signed and the completed PDF is saved; a click opens the completed PDF
// FF-123: Waiting = a signing order where someone before this signer has not signed yet
const LIST_STATUS = { signed: 'Signed', completed: 'Completed', needs: 'Needs signing', waiting: 'Waiting for others', declined: 'Declined', cancelled: 'Cancelled' };
export const myList = (v) => (v && Array.isArray(v.myRequests) ? v.myRequests.filter((z) => z && z.requestId && LIST_STATUS[z.status]) : []);
export const nextToSign = (v) => myList(v).find((z) => z.status === 'needs' && !z.current) || null;
export function listPanel(v) {
  const m = myList(v); if (m.length < 2) return '';
  const left = m.filter((z) => z.status === 'needs').length;
  return html`<details class="esr-list" data-esr-list open><summary>Your documents on this order <span class="esr-list-count" data-esr-list-count>${left ? `${left} to sign` : m.every((z) => z.status === 'completed') ? 'All completed' : 'All signed'}</span></summary>
    <ol>${m.map((z) => html`<li class="esr-li esr-li-${z.status}${z.current ? ' esr-li-on' : ''}" data-esr-item="${z.requestId}">${z.status === 'completed'
      ? html`<button type="button" class="esr-li-go" data-esr-done="${z.requestId}"><strong>${z.docName}</strong><span class="esr-li-st">Completed &middot; view &rsaquo;</span></button>`
      : z.status === 'needs' && !z.current
      ? html`<button type="button" class="esr-li-go" data-esr-hop="${z.requestId}"><strong>${z.docName}</strong><span class="esr-li-st">${LIST_STATUS[z.status]} &rsaquo;</span></button>`
      : html`<div class="esr-li-go"><strong>${z.docName}</strong><span class="esr-li-st">${z.current ? (z.status === 'needs' ? 'Open now' : `${LIST_STATUS[z.status]} · this one`) : LIST_STATUS[z.status]}</span></div>`}</li>`)}</ol></details>`;
}
const nextBtn = (v) => { const n = nextToSign(v); return n ? html`<p><button type="button" class="m-btn esr-next" data-esr-hop="${n.requestId}">Sign the next document: ${n.docName}</button></p>` : ''; };

export function roomMessage(v, { portalBack = '' } = {}) {
  const s = v && v.status;
  if (s === 'signed' || s === 'completed') return card(html`<h2 data-esr-state="signed">You already signed this</h2><p>${v.docName ? html`<strong>${v.docName}</strong> was signed ${v.signedAt ? `on ${fmtDateTime(v.signedAt)}` : ''}.` : ''}</p>${v.completed && v.completed.name
    ? html`<p>Everyone has signed. The completed document is ready.</p><p><button type="button" class="m-btn" data-esr-done="${v.requestId || ''}">View the completed document</button></p><div data-esr-doneview></div>`
    : html`<p class="muted small">When everyone has signed, we email you a link to the completed document.</p>`}${nextBtn(v)}${portalBtn(v, portalBack)}${listPanel(v)}`);
  if (s === 'declined') return card(html`<h2 data-esr-state="declined">You declined to sign</h2><p>CLA Title was told and will contact you. If this was a mistake, call C.L.A. Title &amp; Escrow.</p>${nextBtn(v)}${portalBtn(v, portalBack)}${listPanel(v)}`);
  if (s === 'cancelled') return card(html`<h2 data-esr-state="cancelled">This signing request was cancelled</h2><p>C.L.A. Title &amp; Escrow cancelled it. If they still need your signature, they will send you a new email.</p>${nextBtn(v)}${portalBtn(v, portalBack)}${listPanel(v)}`);
  // FF-123: signing order: the signers before this one have not finished yet
  if (s === 'waiting') return card(html`<h2 data-esr-state="waiting">It is not your turn to sign yet</h2><p>${v.docName ? html`<strong>${v.docName}</strong> is signed in order.` : 'This document is signed in order.'} ${Array.isArray(v.waitingFor) && v.waitingFor.length ? html`Waiting for: <span data-esr-waiting-for>${v.waitingFor.join(', ')}</span>.` : ''}</p><p>We will email you when it is your turn. You can close this page.</p>${nextBtn(v)}${portalBtn(v, portalBack)}${listPanel(v)}`);
  if (s === 'expired') return card(html`<h2 data-esr-state="expired">This signing link has expired</h2><p>Please call C.L.A. Title &amp; Escrow at a phone number you already know and ask them to send it again.</p>${portalBtn(v, portalBack)}`);
  return card(html`<h2 data-esr-state="invalid">This signing link is not valid</h2><p>Check that you opened the whole link from your email. If it still does not open, call C.L.A. Title &amp; Escrow at a phone number you already know.</p>`);
}

// v: what openSigningRoom returned; token: the access link; portalBack: '#/deals/...' when the signer came from the portal
export function roomBody(v, { portalBack = '' } = {}) {
  if (!v || v.status !== 'ready') return roomMessage(v, { portalBack });
  const consent = agreementOf('e_consent');
  const sub = [v.fileNumber, v.property].filter(Boolean).join(' · ');
  const list = listPanel(v);
  return html`<div class="esr${list ? ' esr-has-list' : ''}" data-esign-room data-esr-access="${v.access}">
    <header class="esr-bar">
      <img src="assets/img/login-logo-new.png" alt="C.L.A. Title &amp; Escrow" class="esr-logo">
      <div class="esr-title"><strong data-esr-doc>${v.docName}</strong><span class="esr-sub">${sub}</span></div>
      <div class="esr-actions">
        <button type="button" class="m-btn esr-finish" data-esr-finish disabled>Finish</button>
        <div class="esr-more"><button type="button" class="ghost" data-esr-more aria-haspopup="true" aria-expanded="false">Other actions &#9662;</button>
          <div class="esr-menu" data-esr-menu hidden><button type="button" data-esr-decline>Decline to sign</button>${portalBack ? html`<a href="${portalBack}" data-esr-later>Finish later</a>` : ''}</div></div>
      </div>
    </header>
    <div class="esr-consent" data-esr-consent ${v.signer.consentAt ? 'hidden' : ''}>
      <div class="esr-consent-in">
        <p><strong>Please review and act on this document.</strong> ${v.requestedByName} at C.L.A. Title &amp; Escrow sent it to ${v.signer.name}.</p>
        ${v.message ? html`<p class="esr-note">${v.message}</p>` : ''}
        <label class="check"><input type="checkbox" data-esr-agree> ${ROOM_CONSENT_TEXT} <a href="#" data-esr-disclosure>Read the disclosure</a></label>
        <div class="esr-disclosure" data-esr-disclosure-text hidden><strong>${consent ? consent.title : 'Consent to Electronic Records and Signatures'}</strong><p>${consent ? consent.body : ''}</p></div>
        <button type="button" class="m-btn" data-esr-continue disabled>Continue</button>
      </div>
    </div>
    ${list}
    <div class="esr-status" data-esr-status role="status" aria-live="polite"></div>
    <main class="esr-doc" data-esr-pages><p class="muted esr-loading" data-esr-loading>Opening the document&hellip;</p></main>
    <button type="button" class="esr-guide" data-esr-guide hidden><span data-esr-guide-text>Start</span></button>
    <footer class="esr-foot"><span data-esr-count></span><button type="button" class="m-btn esr-finish" data-esr-finish disabled>Finish</button></footer>
  </div>`;
}

function adoptDialog(v, prev) {
  const name = (prev && prev.typedName) || v.signer.name; const ini = (prev && prev.initials) || v.signer.initials || initialsOf(name);
  const needIni = v.fields.some((f) => f.kind === 'initial');
  return html`<div class="esr-modal" data-esr-adopt role="dialog" aria-modal="true" aria-labelledby="esr-adopt-h"><div class="esr-modal-in">
    <h3 id="esr-adopt-h">Adopt your signature</h3>
    <p class="muted small">Confirm your name, initials and signature.</p>
    <div class="esr-adopt-names"><label>Full name *<input data-esr-name value="${name}" maxlength="80" autocomplete="name"></label>
      ${needIni ? html`<label>Initials *<input data-esr-initials value="${ini}" maxlength="4"></label>` : ''}</div>
    <div class="seg" role="tablist"><button type="button" class="seg-btn on" data-esr-mode="typed">Select style</button><button type="button" class="seg-btn" data-esr-mode="drawn">Draw</button></div>
    <div data-esr-pane="typed" class="esr-styles">${ROOM_FONTS.map((f, i) => html`<label class="esr-style"><input type="radio" name="esr-font" value="${f.key}" ${i === 0 ? 'checked' : ''}><span class="esr-style-prev"><img alt="${f.label} signature" data-esr-sig="${f.key}">${needIni ? html`<img alt="${f.label} initials" class="esr-ini-prev" data-esr-ini="${f.key}">` : ''}</span></label>`)}</div>
    <div data-esr-pane="drawn" hidden><p class="small">Draw your signature</p><canvas class="esr-pad" data-esr-pad="sig"></canvas>
      ${needIni ? html`<p class="small">Draw your initials</p><canvas class="esr-pad esr-pad-ini" data-esr-pad="ini"></canvas>` : ''}
      <p><button type="button" class="ghost" data-esr-clear>Clear</button></p></div>
    <p class="small esr-legal">${ROOM_ADOPT_TEXT}</p>
    <p class="err-text" data-esr-adopt-err role="alert"></p>
    <div class="esr-modal-btns"><button type="button" class="m-btn" data-esr-adopt-ok>Adopt and Sign</button><button type="button" class="ghost" data-esr-adopt-cancel>Cancel</button></div>
  </div></div>`;
}
const declineDialog = () => html`<div class="esr-modal" data-esr-decline-box role="dialog" aria-modal="true"><div class="esr-modal-in">
  <h3>Decline to sign</h3><p>Tell C.L.A. Title &amp; Escrow why you are not signing (for example, a figure is wrong). They will contact you and send a corrected document.</p>
  <label>Reason *<textarea data-esr-reason maxlength="500" rows="3"></textarea></label><p class="err-text" data-esr-decline-err role="alert"></p>
  <div class="esr-modal-btns"><button type="button" class="m-btn danger" data-esr-decline-ok>Decline to sign</button><button type="button" class="ghost" data-esr-decline-cancel>Back</button></div></div></div>`;

const tagLabel = (f) => (f.kind === 'text' && f.label ? f.label : FIELD_KINDS[f.kind] || 'Field');
// ESIGN-ROOM-2: the words for one Text box (null = cancelled, '' = cleared)
function askText(f, now) {
  return new Promise((resolve) => {
    const holder = document.createElement('div');
    holder.innerHTML = toText(html`<div class="esr-modal" data-esr-text-box role="dialog" aria-modal="true" aria-labelledby="esr-text-h"><div class="esr-modal-in">
      <h3 id="esr-text-h">${tagLabel(f)}</h3><label>${f.required ? 'Type here *' : 'Type here (optional)'}<input data-esr-text value="${now}" maxlength="${MAX_TEXT}" autocomplete="off"></label>
      <p class="err-text" data-esr-text-err role="alert"></p>
      <div class="esr-modal-btns"><button type="button" class="m-btn" data-esr-text-ok>Done</button><button type="button" class="ghost" data-esr-text-cancel>Cancel</button></div></div></div>`);
    const box = holder.firstElementChild; document.body.appendChild(box); const inp = $('[data-esr-text]', box);
    const close = (v) => { box.remove(); resolve(v); };
    const ok = () => { const v = inp.value.trim().slice(0, MAX_TEXT); if (!v && f.required) { $('[data-esr-text-err]', box).textContent = 'Type something in the box, or press Cancel.'; inp.focus(); return; } close(v); };
    $('[data-esr-text-ok]', box).addEventListener('click', ok);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') close(null); });
    $('[data-esr-text-cancel]', box).addEventListener('click', () => close(null));
    setTimeout(() => inp.focus(), 30);
  });
}

// draws the pages and tags, then runs the whole signing flow; returns a cleanup function
export async function mountRoom(root, v, { api, token, portalBack = '', onDone } = {}) {
  ensureCss();
  if (!v || v.status !== 'ready') return () => {};
  fontsReady();
  const values = {}; let adopted = null; let consent = !!v.signer.consentAt; let lastId = null; let busy = false;
  const pagesEl = $('[data-esr-pages]', root); const guide = $('[data-esr-guide]', root); const status = $('[data-esr-status]', root);
  const finishBtns = $$('[data-esr-finish]', root); const count = $('[data-esr-count]', root);
  const say = (m) => { status.textContent = m || ''; };
  let pageCount = 1; const fields = v.fields.map((f) => ({ ...f }));
  const refresh = () => {
    const p = progress(fields, values, lastId);
    finishBtns.forEach((b) => { b.disabled = !consent || !p.complete || busy; b.classList.toggle('esr-ready', consent && p.complete); });
    count.textContent = p.total ? `${p.done} of ${p.total} required fields done` : '';
    guide.hidden = !consent || p.complete;
    $('[data-esr-guide-text]', root).textContent = p.done === 0 && !lastId ? 'Start' : 'Next';
    return p;
  };
  // pages
  let pdf;
  try { const src = await api.signingRoomPdf(token); pdf = await pdfFrom(src); }
  catch (e) { pagesEl.innerHTML = toText(html`<p class="err-text esr-loading">${e.message || 'The document could not be opened.'} Reload the page to try again.</p>`); return () => {}; }
  pageCount = pdf.numPages; fields.forEach((f) => { f.pageNo = pageIn(f, pageCount); });
  pagesEl.innerHTML = '';
  const width = Math.min(pagesEl.clientWidth || 900, 980); const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  for (let n = 1; n <= pageCount; n++) {
    const page = await pdf.getPage(n); const base = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: (width / base.width) * dpr });
    const wrap = document.createElement('div'); wrap.className = 'esr-page'; wrap.dataset.esrPage = String(n); wrap.style.aspectRatio = `${base.width} / ${base.height}`;
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); wrap.appendChild(c);
    const lbl = document.createElement('div'); lbl.className = 'esr-pageno'; lbl.textContent = `Page ${n} of ${pageCount}`; wrap.appendChild(lbl);
    fields.filter((f) => f.pageNo === n).forEach((f) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = `esr-tag esr-${f.kind}${f.required ? ' esr-req' : ''}`; b.dataset.esrField = f.id; b.dataset.kind = f.kind;
      Object.assign(b.style, { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%` });
      b.innerHTML = toText(html`<span class="esr-tag-lbl">${tagLabel(f)}${f.required ? '' : ' (optional)'}</span><span class="esr-tag-ico" aria-hidden="true">&#8595;</span>`);
      b.setAttribute('aria-label', `${tagLabel(f)}, page ${n}`); wrap.appendChild(b);
    });
    pagesEl.appendChild(wrap);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  const tagOf = (id) => $(`[data-esr-field="${id}"]`, root);
  const stamp = (f) => {
    const b = tagOf(f.id); if (!b) return; b.classList.add('esr-done');
    if (f.kind === 'date' || f.kind === 'text') b.innerHTML = toText(html`<span class="esr-val-date">${values[f.id]}</span>`);
    else b.innerHTML = toText(html`${f.kind === 'signature' ? html`<span class="esr-val-by">CLA e-signed by:</span>` : ''}<img alt="${f.kind === 'initial' ? 'Your initials' : 'Your signature'}" src="${f.kind === 'initial' ? adopted.initialsImage : adopted.signatureImage}">`);
    b.setAttribute('aria-label', `${tagLabel(f)}, done. Press to change.`);
  };
  const unstamp = (f) => { delete values[f.id]; const b = tagOf(f.id); if (!b) return; b.classList.remove('esr-done');
    b.innerHTML = toText(html`<span class="esr-tag-lbl">${tagLabel(f)}${f.required ? '' : ' (optional)'}</span><span class="esr-tag-ico" aria-hidden="true">&#8595;</span>`); };
  const goTo = (f) => { if (!f) return; const b = tagOf(f.id); if (!b) return; b.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.classList.remove('esr-pulse'); void b.offsetWidth; b.classList.add('esr-pulse'); b.focus({ preventScroll: true }); };
  // adopt
  const openAdopt = () => new Promise((resolve) => {
    const holder = document.createElement('div'); holder.innerHTML = toText(adoptDialog(v, adopted)); const box = holder.firstElementChild; document.body.appendChild(box);
    const nameIn = $('[data-esr-name]', box); const iniIn = $('[data-esr-initials]', box); let mode = 'typed';
    const previews = () => { const n = nameIn.value.trim() || v.signer.name; const i = (iniIn && iniIn.value.trim()) || initialsOf(n);
      $$('[data-esr-sig]', box).forEach((img) => { img.src = styleImage(n, img.dataset.esrSig); });
      $$('[data-esr-ini]', box).forEach((img) => { img.src = styleImage(i, img.dataset.esrIni, { w: 220, h: 160 }); }); };
    nameIn.addEventListener('input', () => { if (iniIn && !iniIn.dataset.touched) iniIn.value = initialsOf(nameIn.value); previews(); });
    if (iniIn) iniIn.addEventListener('input', () => { iniIn.dataset.touched = '1'; previews(); });
    previews(); fontsReady().then(previews);
    const pads = $$('[data-esr-pad]', box).map((pad) => { const g = pad.getContext('2d'); const st = { pad, drawn: false, last: null };
      st.size = () => { const r = pad.getBoundingClientRect(); const k = globalThis.devicePixelRatio || 1; if (!r.width) return; pad.width = Math.round(r.width * k); pad.height = Math.round(r.height * k);
        g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, r.width, r.height); g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b'; st.drawn = false; };
      const at = (e) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); st.last = at(e); });
      pad.addEventListener('pointermove', (e) => { if (!st.last) return; const p = at(e); g.beginPath(); g.moveTo(st.last.x, st.last.y); g.lineTo(p.x, p.y); g.stroke(); st.last = p; st.drawn = true; });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => pad.addEventListener(ev, () => { st.last = null; }));
      st.image = (w, h) => { const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(pad, 0, 0, w, h); return out.toDataURL('image/png'); };
      return st; });
    $$('[data-esr-mode]', box).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.esrMode; $$('[data-esr-mode]', box).forEach((z) => z.classList.toggle('on', z === b));
      $$('[data-esr-pane]', box).forEach((p) => { p.hidden = p.dataset.esrPane !== mode; }); if (mode === 'drawn') pads.forEach((p) => { if (!p.drawn) p.size(); }); }));
    const clr = $('[data-esr-clear]', box); if (clr) clr.addEventListener('click', () => pads.forEach((p) => p.size()));
    const close = (out) => { box.remove(); document.removeEventListener('keydown', esc); resolve(out); };
    const esc = (e) => { if (e.key === 'Escape') close(null); }; document.addEventListener('keydown', esc);
    $('[data-esr-adopt-cancel]', box).addEventListener('click', () => close(null));
    $('[data-esr-adopt-ok]', box).addEventListener('click', () => { const err = $('[data-esr-adopt-err]', box); err.textContent = '';
      const typedName = nameIn.value.trim(); const initials = iniIn ? iniIn.value.trim() : initialsOf(typedName);
      if (typedName.length < 2) { err.textContent = 'Type your full name.'; nameIn.focus(); return; }
      if (iniIn && !initials) { err.textContent = 'Type your initials.'; iniIn.focus(); return; }
      let signatureImage; let initialsImage = null; const font = (box.querySelector('input[name=esr-font]:checked') || {}).value || 'script';
      if (mode === 'drawn') { if (!pads[0] || !pads[0].drawn) { err.textContent = 'Draw your signature in the box, or choose Select style.'; return; }
        if (pads[1] && !pads[1].drawn) { err.textContent = 'Draw your initials in the second box.'; return; }
        signatureImage = pads[0].image(600, 160); if (pads[1]) initialsImage = pads[1].image(220, 160); }
      else { signatureImage = styleImage(typedName, font); if (iniIn) initialsImage = styleImage(initials, font, { w: 220, h: 160 }); }
      close({ typedName, initials, method: mode, style: mode === 'typed' ? font : null, signatureImage, initialsImage }); });
    setTimeout(() => nameIn.focus(), 30);
  });
  const fill = async (f) => {
    if (!consent) { say('Tick "I agree to use electronic records and signatures" and press Continue first.'); $('[data-esr-agree]', root)?.focus(); return; }
    if (f.kind === 'text') {   // ESIGN-ROOM-2: a Text box asks for the words, then shows them on the page
      const t = await askText(f, values[f.id] || ''); if (t === null) return;
      if (!t) unstamp(f); else { values[f.id] = t; stamp(f); lastId = f.id; }
      const p = refresh(); say(p.complete ? 'All required fields are done. Press Finish.' : ''); if (p.complete) finishBtns.forEach((b) => b.classList.add('esr-pulse')); return;
    }
    if (values[f.id]) { unstamp(f); lastId = null; refresh(); return; }
    if (f.kind !== 'date' && !adopted) { const a = await openAdopt(); if (!a) return; adopted = a; }
    if (f.kind === 'initial' && !adopted.initialsImage) { const a = await openAdopt(); if (!a || !a.initialsImage) return; adopted = a; }
    values[f.id] = f.kind === 'date' ? todayText() : f.kind; stamp(f); lastId = f.id;
    // Date signed fills itself in once the signature is on, like DocuSign
    if (f.kind === 'signature') fields.filter((z) => z.kind === 'date' && !values[z.id]).forEach((z) => { values[z.id] = todayText(); stamp(z); });
    const p = refresh(); say(p.complete ? 'All required fields are done. Press Finish.' : '');
    if (p.complete) finishBtns.forEach((b) => b.classList.add('esr-pulse'));
  };
  pagesEl.addEventListener('click', (e) => { const b = e.target.closest('[data-esr-field]'); if (!b) return; const f = fields.find((z) => z.id === b.dataset.esrField); if (f) fill(f); });
  guide.addEventListener('click', () => { const p = progress(fields, values, lastId); goTo(p.next); if (p.next) lastId = p.next.id; refresh(); });
  // consent
  const agree = $('[data-esr-agree]', root); const cont = $('[data-esr-continue]', root);
  if (agree) { agree.addEventListener('change', () => { cont.disabled = !agree.checked; });
    $('[data-esr-disclosure]', root).addEventListener('click', (e) => { e.preventDefault(); const t = $('[data-esr-disclosure-text]', root); t.hidden = !t.hidden; });
    cont.addEventListener('click', () => { if (!agree.checked) return; consent = true; $('[data-esr-consent]', root).hidden = true; refresh(); say('Press Start to go to the first place to sign.'); guide.focus(); }); }
  // other actions
  const more = $('[data-esr-more]', root); const menu = $('[data-esr-menu]', root);
  more.addEventListener('click', () => { menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); });
  $('[data-esr-decline]', root).addEventListener('click', () => { menu.hidden = true;
    const holder = document.createElement('div'); holder.innerHTML = toText(declineDialog()); const box = holder.firstElementChild; document.body.appendChild(box); $('[data-esr-reason]', box).focus();
    $('[data-esr-decline-cancel]', box).addEventListener('click', () => box.remove());
    $('[data-esr-decline-ok]', box).addEventListener('click', async () => { const why = $('[data-esr-reason]', box).value.trim(); const err = $('[data-esr-decline-err]', box);
      if (!why) { err.textContent = 'Tell CLA Title why you are not signing, so they can fix it.'; return; }
      try { await api.declineSigningRoom(token, why); box.remove(); root.innerHTML = toText(roomMessage({ status: 'declined', dealId: v.dealId, myRequests: myList(v).map((z) => (z.current ? { ...z, status: 'declined' } : z)) }, { portalBack })); if (onDone) onDone('declined'); }
      catch (ex) { err.textContent = ex.message; } }); });
  // finish
  finishBtns.forEach((btn) => btn.addEventListener('click', async () => {
    const problem = checkFinish({ fields, values, consent, ...(adopted || {}) }); if (problem) { say(problem); toast(problem, 'err'); return; }
    busy = true; refresh(); finishBtns.forEach((b) => { b.textContent = 'Finishing...'; });
    try {
      const r = await api.finishSigningRoom(token, { consent: true, typedName: adopted.typedName, initials: adopted.initials || '', method: adopted.method, style: adopted.style,
        signatureImage: adopted.signatureImage, initialsImage: adopted.initialsImage || null, values, userAgent: (globalThis.navigator && navigator.userAgent) || '' });
      const done = { ...v, myRequests: myList(v).map((z) => (z.current ? { ...z, status: 'signed' } : z)) };   // ESIGN-LIST: this one is signed now
      // ESIGN-DONE: the last signer sees the completed PDF (signatures in their boxes, Certificate of Completion at the end) right here
      const completed = r && r.allSigned && r.completed && (r.completed.url || r.completed.dataUrl) ? r.completed : null;
      if (completed) done.myRequests = done.myRequests.map((z) => (z.current ? { ...z, status: 'completed' } : z));
      root.innerHTML = toText(card(html`<h2 data-esr-state="finished">You're done signing</h2><p><strong>${v.docName}</strong></p>
        <p>${completed ? 'Everyone has signed. Here is the completed document. We also emailed you a link to it.' : r && r.allSigned ? 'Everyone has signed. C.L.A. Title & Escrow will email you the completed document.' : 'C.L.A. Title & Escrow will email you the completed document once everyone has signed.'}</p>
        ${completed ? html`<div data-esr-doneview data-esr-completed></div>` : ''}
        ${nextBtn(done)}${portalHref(v, portalBack) ? html`${portalBtn(v, portalBack)}<p class="muted small">Or close this page.</p>` : html`<p class="muted small">You can close this page.</p>`}${listPanel(done)}`));
      if (completed) { const el = root.querySelector('[data-esr-doneview]'); if (el) viewPdf(el, completed, completed.name).catch((e) => { el.textContent = e.message; }); }
      if (onDone) onDone('signed');
    } catch (ex) { busy = false; finishBtns.forEach((b) => { b.textContent = 'Finish'; }); refresh(); say(ex.message); toast(ex.message, 'err'); }
  }));
  refresh(); if (consent) say('Press Start to go to the first place to sign.');
  return () => { $$('.esr-modal').forEach((m) => m.remove()); };
}
