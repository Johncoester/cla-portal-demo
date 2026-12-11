// #/signed/<token>: the link in the "Completed: <document> for <file#>" email (ESIGN-DONE, John Coester, Dec 10 2026: "it must work just like
// DocuSign"). Public: no portal sign-in and no code, like the signing link. The long random token is the access check for that one person
// and that one completed document; the page opens the completed PDF straight away (signatures in their boxes, Certificate of Completion at
// the end) with a Download button. A bad or expired link says so in plain words.
import { html, toText, fmtDateTime } from '../ui.js?v=202611161500';
import { ensureCss, viewPdf } from './esign-room.js?v=202612110500';

const card = (inner) => html`<div class="login-page esr-msg-page esr-signed-page"><div class="login-card"><img src="assets/img/login-logo-new.png" alt="C.L.A. Title &amp; Escrow" class="sched-logo">${inner}</div></div>`;
export function signedBody(v) {
  if (v && v.status === 'ready') {
    const sub = [v.fileNumber, v.property].filter(Boolean).join(' · ');
    return card(html`<h2 data-esr-state="completed">Completed</h2><p><strong>${v.docName || 'Completed document'}</strong></p>
      ${sub ? html`<p class="muted small">${sub}</p>` : ''}<p class="muted small">Everyone has signed${v.completedAt ? ` (${fmtDateTime(v.completedAt)})` : ''}. The last pages are the Certificate of Completion.</p>
      <div data-esr-doneview data-esr-completed></div>`);
  }
  if (v && v.status === 'expired') return card(html`<h2 data-esr-state="expired">This link has expired</h2><p>Sign in to the portal to see the completed document under Documents, or call C.L.A. Title &amp; Escrow at a phone number you already know.</p><p><a class="m-btn" href="#/login">Sign in</a></p>`);
  return card(html`<h2 data-esr-state="invalid">This link is not valid</h2><p>Check that you opened the whole link from your email. If it still does not open, call C.L.A. Title &amp; Escrow at a phone number you already know.</p>`);
}

export async function render({ api, params }) {
  const token = String(params.token || '');
  let got;
  try { got = await api.openCompletedDocument(token); } catch (e) { got = { view: { status: 'invalid' }, error: e.message }; }
  const v = (got && got.view) || { status: 'invalid' };
  return { title: v.docName ? `Completed: ${v.docName}` : 'Completed document', body: signedBody(v),
    async mount(root) {
      ensureCss();
      const el = root.querySelector('[data-esr-doneview]');
      if (el && !(got.url || got.dataUrl)) el.innerHTML = toText(html`<p>The document could not be opened. Reload the page to try again, or sign in to the portal and open it under Documents.</p>`);
      if (el && (got.url || got.dataUrl)) {
        try { await viewPdf(el, got, v.docName); }
        catch (e) { el.innerHTML = toText(html`<p>${e.message}</p><p><button type="button" class="m-btn" data-esr-reload>Try again</button></p>`); el.querySelector('[data-esr-reload]').addEventListener('click', () => location.reload()); }
      }
    } };
}
