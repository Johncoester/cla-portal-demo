// ESIGN-1 (John Coester, Dec 9 2026): the signer's page for a Sign task. Buyers, sellers and agents sign PDFs here with CLA's own e-signing.
// Two steps on one screen (ESIGN-SIMPLE, John, Dec 10 2026): open the document, then sign. The name comes filled in from the signer's profile, the e-sign
// consent (once per file) is a tick on the same screen, and "Adopt and sign" is one tap. A signer who signed in to the portal in the last 30 minutes enters
// no emailed code; an older sign-in still does. The database decides which (the page only follows what it is told), and records how the signer was identified.
// A signer who finds a problem (wrong figures on the ALTA) tells CLA Title instead of signing. Works on a phone: the drawing pad follows finger
// or pen, and the code box opens the number keyboard.
import { html, raw, $, $$, toast, fmtDateTime, pill } from '../ui.js?v=202611161500';
import { downloadNamed } from '../data/file-open.js?v=202611091030';
import { agreementOf } from '../data/agreements.js?v=202611314100';
import { SIGNATURE_FONTS, ADOPT_TEXT, DOC_KINDS, STATUS_LABELS, SIGNER_LABELS, CODE_MINUTES, normName, codeDigits, validImage, typedSignatureImage, signingSteps } from '../data/esign.js?v=202612102330';
import { certificateModal } from './esign-ui.js?v=202612102330';

const tone = (s) => (s === 'signed' ? 'ok' : s === 'requested' ? 'info' : s === 'declined' ? 'warn' : '');

export async function signPage({ api, deal, t, refresh, go }) {
  let v = null; let loadErr = '';
  try { v = await api.getSigningView({ taskId: t.id }); } catch (e) { loadErr = e.message; }
  const crumbs = [['All Tasks', `#/deals/${deal.id}/tasks`], [t.title]];
  if (!v) return { title: t.title, crumbs, body: html`<div class="box-title"><h2><span class="h-ico"></span>${t.title}</h2></div><div class="card"><p class="muted">${loadErr || 'Signature request not found.'}</p></div>`, mount() {} };
  // ESIGN-ROOM (John, Dec 10 2026): a signer who can sign goes straight to the DocuSign-style signing page with a fresh link of their own.
  // The task page stays for staff, agents watching, and anyone who already signed or declined. If the link cannot be made, this page still works.
  if (v.canSign && api.signingRoomTokenForTask) {
    let tok = null; try { tok = await api.signingRoomTokenForTask(t.id); } catch (e) { tok = null; }
    if (tok && tok.token) { const back = `#/deals/${deal.id}/tasks`;
      return { title: t.title, crumbs, body: html`<div class="card" data-esign-room-opening><p class="muted">Opening the signing page&hellip;</p></div>`,
        mount() { try { sessionStorage.setItem('cla-esign-room-back', back); } catch (e) { /* Back to my order is then hidden */ } location.replace(`#/sign/${tok.token}`); } }; }
  }
  const st = signingSteps(v); const consent = agreementOf('e_consent');
  const who = html`<ul class="plain" id="signers">${v.signers.map((x) => html`<li>${x.name} <span class="muted small">(${x.roleLabel})</span> ${pill(SIGNER_LABELS[x.status] || x.status, tone(x.status))}${x.signedAt ? html` <span class="muted small">${fmtDateTime(x.signedAt)}</span>` : ''}</li>`)}</ul>`;
  const docLine = html`<p data-esign-doc><a href="#" data-open="${v.docId}" class="doc-link">${v.docName}</a>${v.docKind !== 'document' ? html` <span class="muted small">(${DOC_KINDS[v.docKind]})</span>` : ''}<br>
    <span class="muted small">${[v.fileNumber, v.property].filter(Boolean).join(' - ')} · sent by ${v.requestedByName} on ${fmtDateTime(v.requestedAt)}</span></p>${v.message ? html`<p class="note-box">${v.message}</p>` : ''}`;
  let inner;
  if (st.signed) inner = html`<p class="done-by" data-esign-done><strong>You signed this</strong> on ${fmtDateTime(v.mine.signedAt)}.</p><p><button class="ghost" data-cert>View the signature certificate</button></p>`;
  else if (st.declined) inner = html`<p class="muted" data-esign-declined>You told CLA Title something is wrong with this document. They will fix it and send it again.</p>`;
  else if (v.status === 'cancelled') inner = html`<p class="muted">This signature request was cancelled.</p>`;
  else if (!v.mine) inner = html`<p class="muted" data-not-signer>${pill(STATUS_LABELS[v.status] || v.status, tone(v.status))} Only the people listed can sign. Agents and CLA staff cannot sign for them.</p>`;
  else if (!st.canSign) inner = html`<p class="muted">This document is no longer waiting for your signature.</p>`;
  else inner = html`
    <ol class="esign-steps" data-esign-steps>
      <li><strong>Read the document.</strong> Open <a href="#" data-open="${v.docId}">${v.docName}</a> and check it. If something is wrong, do not sign: <a href="#" data-decline-open>tell CLA Title what is wrong</a>.</li>
      <li><strong>Sign.</strong>
        <form id="signf" class="form-grid" autocomplete="off">
          <div class="span2" data-esign-consent>${st.consent ? html`<p class="small ok-text">You agreed to sign electronically on ${fmtDateTime(v.mine.consentAt)}.</p>`
            : html`<div class="card small"><p><strong>${consent ? consent.title : 'Consent to Electronic Records and Signatures'}</strong></p>
              <div data-consent-text style="max-height:9em;overflow:auto;margin:0 0 .6em">${consent ? consent.body : ''}</div>
              <label class="check"><input type="checkbox" name="consent"> I agree to use electronic records and signatures.</label></div>`}</div>
          <label class="span2">Your full name *<input name="typedName" autocomplete="name" value="${v.expectedName}" placeholder="${v.expectedName}"></label>
          <p class="span2 muted small">This is the name on your profile. Change it only to fix spelling: it has to match ${v.expectedName}.</p>
          <div class="span2 seg" role="tablist" data-sig-mode><button type="button" class="seg-btn on" data-mode="typed">Type it</button><button type="button" class="seg-btn" data-mode="drawn">Draw it</button></div>
          <div class="span2" data-pane="typed"><div class="esign-styles" data-styles>${SIGNATURE_FONTS.map((f, i) => html`<label class="esign-style"><input type="radio" name="font" value="${f.key}" ${i === 0 ? raw('checked') : ''}> <img alt="${f.label} style" data-style-img="${f.key}" style="height:48px;max-width:100%;background:#fff;border:1px solid #ccc;border-radius:4px"></label>`)}</div></div>
          <div class="span2" data-pane="drawn" hidden><canvas data-pad style="width:100%;max-width:560px;height:160px;background:#fff;border:1px solid #999;border-radius:4px;touch-action:none"></canvas>
            <p class="muted small">Draw with your mouse, finger or pen. <button type="button" class="ghost" data-pad-clear>Clear</button></p></div>
          ${st.freshLogin ? html`<p class="span2 small ok-text" data-esign-fresh>You signed in to the portal ${fmtDateTime(v.mine.loginAt)}, so there is no code to enter.</p>` : ''}
          <fieldset class="span2" data-code-box ${st.freshLogin ? raw('hidden') : ''}><legend>Signing code</legend>
            <p class="small">${st.freshLogin ? 'For your security we need one more check:' : 'You signed in a while ago, so for your security'} we email a 6-digit code to ${v.mine.maskedEmail || 'you'}. It works for ${CODE_MINUTES} minutes.</p>
            <p><button type="button" class="ghost" data-send-code>${st.codeSent ? 'Email me a new code' : 'Email me a code'}</button> <span class="small" data-code-note role="status">${st.codeSent ? `A code was sent ${fmtDateTime(v.mine.codeSentAt)}.` : ''}</span></p>
            <label>Code *<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]*" style="max-width:10em"></label></fieldset>
          <p class="span2 small muted" data-adopt-text>${ADOPT_TEXT}</p>
          <p class="span2 err-text" data-sign-err role="alert"></p>
          <div class="span2"><button class="m-btn" type="submit" data-adopt-sign>Adopt and sign</button></div>
        </form></li>
    </ol>
    <form id="declinef" class="card" hidden data-decline><label>What is wrong? CLA Title will fix it and send it again. *<textarea name="reason" maxlength="500" rows="3"></textarea></label>
      <p class="err-text" data-decline-err role="alert"></p><button class="ghost" type="submit">Send to CLA Title and do not sign</button> <button class="ghost" type="button" data-decline-close>Back</button></form>`;
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>${t.title}</h2><a class="ghost right" href="#/deals/${deal.id}/tasks">All tasks</a></div>
    <div class="card" data-esign>${docLine}<p><strong>Signers</strong></p>${who}${inner}</div>`;
  return { title: t.title, crumbs, body, mount(root) {
    $$('[data-open]', root).forEach((a) => a.addEventListener('click', async (e) => { e.preventDefault(); try { downloadNamed(await api.getDocumentContent(a.dataset.open)); } catch (err) { toast(err.message, 'err'); } }));
    const cert = $('[data-cert]', root); if (cert) cert.addEventListener('click', async () => { try { await certificateModal(api, v.id); } catch (err) { toast(err.message, 'err'); } });
    const f = $('#signf', root); if (!f) return;
    const err = $('[data-sign-err]', root); let mode = 'typed'; let consentDone = st.consent;
    // typed styles: redraw the three previews as the name is typed
    const nameIn = f.elements.typedName;
    const previews = () => { const n = nameIn.value.trim() || v.expectedName; $$('[data-style-img]', root).forEach((img) => { try { img.src = typedSignatureImage(n, img.dataset.styleImg); } catch (e) { /* no canvas: the typed name is still checked */ } }); };
    nameIn.addEventListener('input', previews); previews();
    // drawing pad
    const pad = $('[data-pad]', root); const g = pad.getContext('2d'); let drawn = false; let last = null;
    const size = () => { const r = pad.getBoundingClientRect(); const k = globalThis.devicePixelRatio || 1; if (!r.width) return; pad.width = Math.round(r.width * k); pad.height = Math.round(r.height * k);
      g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, r.width, r.height); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b'; drawn = false; };
    const at = (e) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); last = at(e); });
    pad.addEventListener('pointermove', (e) => { if (!last) return; const p = at(e); g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p; drawn = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => pad.addEventListener(ev, () => { last = null; }));
    $('[data-pad-clear]', root).addEventListener('click', size);
    $$('[data-mode]', root).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; $$('[data-mode]', root).forEach((z) => z.classList.toggle('on', z === b));
      $$('[data-pane]', root).forEach((p) => { p.hidden = p.dataset.pane !== mode; }); if (mode === 'drawn' && !drawn) size(); }));
    const padImage = () => { const out = document.createElement('canvas'); out.width = 600; out.height = 170; const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 600, 170);
      o.drawImage(pad, 0, 0, 600, 170); return out.toDataURL('image/png'); };
    // code (only shown when the sign-in is older than 30 minutes, or the database says the code is needed after all)
    const sendBtn = $('[data-send-code]', root); const note = $('[data-code-note]', root); const codeBox = $('[data-code-box]', root);
    const showCode = () => { codeBox.hidden = false; const fresh = $('[data-esign-fresh]', root); if (fresh) fresh.hidden = true; };
    sendBtn.addEventListener('click', async () => { sendBtn.disabled = true; try { const r = await api.sendSigningCode(v.id);
      note.textContent = `Code sent to ${r.maskedEmail}. Check your email (and the spam folder).${r.demoCode ? ` Demo data only, no email is sent: your code is ${r.demoCode}.` : ''}`; sendBtn.textContent = 'Email me a new code';
      f.elements.code.focus(); setTimeout(() => { sendBtn.disabled = false; }, 60000); } catch (ex) { note.textContent = ex.message; sendBtn.disabled = false; } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = '';
      const typedName = nameIn.value; const code = codeDigits(f.elements.code.value); const codeNeeded = !codeBox.hidden;
      if (!consentDone && !(f.elements.consent && f.elements.consent.checked)) { err.textContent = 'Tick "I agree to use electronic records and signatures" to sign.'; return; }
      if (normName(typedName) !== normName(v.expectedName)) { err.textContent = `Your name has to match your profile: ${v.expectedName}.`; nameIn.focus(); return; }
      if (mode === 'drawn' && !drawn) { err.textContent = 'Draw your signature in the box, or choose "Type it".'; return; }
      if (codeNeeded && code.length !== 6) { err.textContent = 'Enter the 6-digit code from your email. No code yet? Press "Email me a code".'; f.elements.code.focus(); return; }
      let image;
      try { image = mode === 'drawn' ? padImage() : typedSignatureImage(typedName, (f.querySelector('input[name=font]:checked') || {}).value); } catch (ex) { image = ''; }
      if (!validImage(image)) { err.textContent = 'Your signature did not come through. Type or draw it again.'; return; }
      const btn = $('[data-adopt-sign]', f); btn.disabled = true; btn.textContent = 'Signing...';
      try {
        if (!consentDone) { await api.acknowledgeAgreement(deal.id, 'e_consent'); consentDone = true; }   // the consent is recorded first, exactly as when it was its own step
        const r = await api.signDocument(v.id, { code: codeNeeded ? code : '', typedName, method: mode, image, adopt: true });
        toast(r.status === 'signed' ? 'Signed. Everyone has signed. Thank you!' : 'Signed. Thank you!'); go(`/deals/${deal.id}/tasks`); }
      catch (ex) {
        if (ex.needCode) { showCode(); note.textContent = ''; f.elements.code.focus(); }   // the sign-in turned out to be older than 30 minutes
        err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Adopt and sign'; }
    });
    // decline
    const df = $('#declinef', root);
    const openD = $('[data-decline-open]', root); if (openD) openD.addEventListener('click', (e) => { e.preventDefault(); df.hidden = false; df.elements.reason.focus(); });
    $('[data-decline-close]', root).addEventListener('click', () => { df.hidden = true; });
    df.addEventListener('submit', async (e) => { e.preventDefault(); const why = df.elements.reason.value.trim(); const de = $('[data-decline-err]', root);
      if (!why) { de.textContent = 'Tell CLA Title what is wrong, so they can fix it.'; return; }
      try { await api.declineSignature(v.id, why); toast('Sent to CLA Title. They will fix it and send it again.'); refresh(); } catch (ex) { de.textContent = ex.message; } });
  } };
}
