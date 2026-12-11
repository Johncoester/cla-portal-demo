// ESIGN-1 (John Coester, Dec 9 2026): the staff side of CLA's own e-signing, shared by Documents and the Accounting ALTA tab.
//   requestSignatureModal  pick who signs a PDF (fingerprinted here, checked again by the database)
//   signaturesTable        the requests on a file, with Certificate, Save signed copy and Cancel
//   certificateModal       the signing record of one request, on screen
//   saveSignedCopy         builds the signature certificate PDF and saves it to Documents next to the signed document
import { html, raw, $, $$, guard, modal, closeModal, fmtDateTime, pill, toast } from '../ui.js?v=202611161500';
import { sha256Hex, contentBytes, bytesToDataUrl, isPdf, DOC_KINDS, STATUS_LABELS, SIGNER_LABELS, LENDER_CHECK } from '../data/esign.js?v=202612091200';

const tone = (s) => (s === 'signed' ? 'ok' : s === 'requested' ? 'info' : s === 'declined' ? 'warn' : '');
const baseName = (n) => String(n || 'document').replace(/\.pdf$/i, '');

// doc: { id, name, mimeType }; kind: 'document' | 'alta_buyer' | 'alta_seller'
export async function requestSignatureModal({ api, doc, kind = 'document', altaFingerprint = null, financed = false, preset = [], onDone = () => {} }) {
  if (!isPdf(doc)) { toast('Only a PDF can be sent for signature. Save the document as a PDF and upload it first.', 'err'); return; }
  const people = (await api.listSignatureCandidates(doc.id)).filter((p) => (kind === 'alta_buyer' ? p.fileRole === 'Client-Buyer' : kind === 'alta_seller' ? p.fileRole === 'Client-Seller' : true));
  const lender = kind === 'alta_buyer' && financed;
  const why = (p) => (!p.canSee ? ' - cannot see this document' : !p.hasEmail ? ' - no email address, so no signing code can be sent' : '');
  const m = modal('Send for signature', html`<form id="esf" class="form-grid">
    <p class="span2"><strong>${doc.name}</strong>${kind !== 'document' ? html`<br><span class="muted small">${DOC_KINDS[kind]}</span>` : ''}</p>
    <p class="span2 muted small" data-esign-how>Next you place the Sign here, Initial, Date and Text fields on the pages for each signer. Each signer then gets an email with their own link that opens the document straight to where they sign, and a Sign task in the portal. Only they can sign; agents cannot sign for their clients.</p>
    <fieldset class="span2"><legend>Who should sign?</legend>${people.length ? people.map((p) => html`<label class="check"><input type="checkbox" name="signer" value="${p.profileId}" ${p.canSee && p.hasEmail ? '' : raw('disabled')} ${preset.includes(p.profileId) && p.canSee && p.hasEmail ? raw('checked') : ''}> ${p.name} <span class="muted small">(${p.roleLabel})${why(p)}</span></label>`)
      : html`<p class="muted" data-esign-nobody>${kind === 'alta_buyer' ? 'No buyer on this file has a portal login yet. Invite the buyer first.' : kind === 'alta_seller' ? 'No seller on this file has a portal login yet. Invite the seller first.' : 'No buyers, sellers or agents with a portal login on this file.'}</p>`}</fieldset>
    ${lender ? html`<label class="check span2" data-esign-lender><input type="checkbox" name="lender"> ${LENDER_CHECK}. <span class="muted small">Check the closing instructions first. If they do not allow it, the buyer signs the ALTA at closing.</span></label>` : ''}
    <label class="span2">Message to the signers <span class="muted small">(optional)</span><input name="message" maxlength="500"></label>
    <p class="span2 err-text" data-esign-err role="alert"></p>
    <div class="span2"><button class="m-btn" type="submit" ${people.length ? '' : raw('disabled')}>Next: place fields</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  const f = $('#esf', m); const err = $('[data-esign-err]', m); let placed = [];
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; const btn = $('button[type=submit]', f);
    const ids = $$('input[name=signer]:checked', f).map((i) => i.value);
    if (!ids.length) { err.textContent = 'Pick at least one person to sign.'; return; }
    if (lender && !f.elements.lender.checked) { err.textContent = `Tick "${LENDER_CHECK}" first. If the lender does not allow it, the buyer signs at closing.`; return; }
    btn.disabled = true; btn.textContent = 'Opening...';
    try {
      // ESIGN-ROOM-2: staff place the fields on the pages (DocuSign's prepare step), then the request goes out with them
      const bytes = await contentBytes(await api.getDocumentContent(doc.id)); const sha = await sha256Hex(bytes);
      const signers = ids.map((id) => { const p = people.find((z) => z.profileId === id) || {}; return { profileId: id, name: p.name || 'Signer', roleLabel: p.roleLabel || '' }; });
      const { prepareFields } = await import('./esign-prepare.js?v=202612110500');
      m.style.display = 'none';
      const fields = await prepareFields({ doc, signers, content: { dataUrl: bytesToDataUrl(bytes) }, initial: placed });
      m.style.display = '';
      if (!fields) { btn.disabled = false; btn.textContent = 'Next: place fields'; return; }
      placed = fields; btn.textContent = 'Sending...';
      await api.requestSignature(doc.id, { signerIds: ids, message: f.elements.message.value, docSha256: sha, docKind: kind, altaFingerprint, lenderConfirmed: lender && f.elements.lender.checked, fields });
      closeModal(); toast('Sent for signature. Each signer gets an email with their own signing link.'); onDone();
    } catch (ex) { m.style.display = ''; err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Next: place fields'; }
  });
}

// ESIGN-DONE: the completed PDF the portal makes when everyone has signed ("<name> - Completed.pdf", with the Certificate of Completion)
const isCompletedCopy = (r) => !!r.signedDocumentName && / - Completed\.pdf$/i.test(r.signedDocumentName);
// staff: true for CLA staff (Certificate for every request; Save signed copy and Cancel when manage)
export function signaturesTable(sigs, { manage = false, staff = false, stale = {} } = {}) {
  if (!sigs.length) return '';
  const rows = sigs.map((r) => html`<tr data-sigreq="${r.id}"><td>${r.docName}${r.docKind && r.docKind !== 'document' ? html`<br><span class="muted small">${DOC_KINDS[r.docKind]}</span>` : ''}
      ${stale[r.id] ? html`<br>${pill('figures changed since it was sent', 'warn')} <span class="muted small" data-sig-stale>Send a new ALTA for signature.</span>` : ''}</td>
    <td>${r.signers.map((s) => html`<div>${s.name} <span class="muted small">(${s.roleLabel})</span> ${pill(SIGNER_LABELS[s.status] || s.status, tone(s.status))}${s.signedAt ? html` <span class="muted small">${fmtDateTime(s.signedAt)}</span>` : ''}${s.declineReason ? html`<br><span class="small" data-sig-declined>"${s.declineReason}"</span>` : ''}</div>`)}</td>
    <td>${pill(r.status === 'signed' && isCompletedCopy(r) ? 'Completed' : STATUS_LABELS[r.status] || r.status, tone(r.status))}<br><span class="muted small">sent by ${r.requestedByName} ${fmtDateTime(r.requestedAt)}</span>${r.signedDocumentName ? html`<br><span class="small" data-sig-copy>${isCompletedCopy(r) ? 'Completed copy' : 'Signed copy'}: ${r.signedDocumentName}</span>` : ''}</td>
    <td class="nowrap">${staff || r.signers.some((s) => s.isMe) ? html`<button class="ghost" data-sigcert="${r.id}">Certificate</button>` : ''}
      ${manage && r.status === 'signed' && !r.signedDocumentId ? html` <button class="ghost" data-sigsave="${r.id}">Save signed copy</button>` : ''}
      ${manage && (r.status === 'requested' || r.status === 'declined') ? html` <button class="ghost" data-sigcancel="${r.id}">Cancel request</button>` : ''}</td></tr>`);
  return html`<div class="box-title"><h2><span class="h-ico"></span>Signatures</h2></div>
    <p class="muted small" data-esign-note>Signed through the CLA Title portal: each signer accepted the e-sign consent, used their own login and a code emailed to them. The certificate shows the full signing record.</p>
    <table class="tbl striped" id="sigtable"><thead><tr><th>Document</th><th>Signers</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function mountSignatures(root, { api, sigs, docs = [], refresh }) {
  $$('[data-sigcancel]', root).forEach((b) => b.addEventListener('click', guard(async () => { if (!confirm('Cancel this signature request? The signers\' Sign tasks are cancelled too.')) return; await api.cancelSignatureRequest(b.dataset.sigcancel); toast('Request cancelled'); refresh(); })));
  $$('[data-sigcert]', root).forEach((b) => b.addEventListener('click', guard(() => certificateModal(api, b.dataset.sigcert))));
  $$('[data-sigsave]', root).forEach((b) => b.addEventListener('click', guard(async () => {
    const r = sigs.find((z) => z.id === b.dataset.sigsave); if (!r) return; b.disabled = true; b.textContent = 'Saving...';
    try { const saved = await saveSignedCopy(api, r, docs.find((d) => d.id === r.docId)); toast(`Saved to Documents: ${saved.name}`); refresh(); }
    catch (ex) { toast(ex.message, 'err'); b.disabled = false; b.textContent = 'Save signed copy'; }
  })));
}

const when = (iso) => (iso ? fmtDateTime(iso) : '-');
export async function certificateModal(api, requestId) {
  const c = await api.getSignatureCertificate(requestId);
  modal('Signature certificate', html`<div data-esign-cert>
    <p><strong>${c.docName}</strong>${c.docKind !== 'document' ? html` <span class="muted small">(${DOC_KINDS[c.docKind]})</span>` : ''}<br>
      <span class="muted small">${[c.fileNumber, c.property].filter(Boolean).join(' - ')}</span></p>
    <p class="small">Document fingerprint (SHA-256): <code data-cert-sha style="word-break:break-all">${c.docSha256 || 'not recorded (sent before ESIGN-1)'}</code></p>
    <p class="small">Status: ${pill(STATUS_LABELS[c.status] || c.status, tone(c.status))} · sent by ${c.requestedByName} ${when(c.requestedAt)}${c.completedAt ? html` · completed ${when(c.completedAt)}` : ''}</p>
    ${(c.evidence || []).map((s) => html`<div class="card" data-cert-signer><p><strong>${s.name}</strong> <span class="muted small">(${s.roleLabel})</span> ${pill(SIGNER_LABELS[s.status] || s.status, tone(s.status))}</p>
      ${s.image ? html`<img src="${s.image}" alt="Signature of ${s.name}" style="max-height:60px;max-width:260px;border-bottom:1px solid #999">` : ''}
      <table class="tbl small"><tbody>
        <tr><th>Typed name</th><td>${s.typedName || '-'}</td><th>Email</th><td>${s.email || '-'}</td></tr>
        <tr><th>Consent given</th><td>${when(s.consentAt)}</td><th>Code emailed</th><td>${when(s.codeSentAt)}</td></tr>
        <tr><th>Code entered</th><td>${when(s.codeVerifiedAt)}</td><th>Signed</th><td>${s.signedAt ? when(s.signedAt) : s.declinedAt ? html`Did not sign ${when(s.declinedAt)}: "${s.declineReason || ''}"` : '-'}</td></tr>
        <tr><th>IP address</th><td>${s.ip || '-'}</td><th>Method</th><td>${s.method ? (s.method === 'drawn' ? 'Drew their signature' : 'Typed their signature') : '-'}</td></tr>
      </tbody></table><p class="muted small">Device: ${s.userAgent || '-'}</p></div>`)}
    <h4>Signing record</h4>
    <table class="tbl small striped" data-cert-events><thead><tr><th>When</th><th>Who</th><th>What happened</th><th>IP</th></tr></thead>
      <tbody>${(c.events || []).map((e) => html`<tr><td class="nowrap">${when(e.at)}</td><td>${e.who || '-'}</td><td>${e.detail || e.event}</td><td>${e.ip || ''}</td></tr>`)}</tbody></table>
  </div>`, { wide: true });
}

// the certificate PDF, saved next to the signed document with the same "Who can see it"
export async function saveSignedCopy(api, r, doc) {
  const [{ certificatePdf }, cert] = await Promise.all([import('../data/esign-pdf.js?v=202612091200'), api.getSignatureCertificate(r.id)]);
  const bytes = await certificatePdf(cert);
  const name = `${baseName(r.docName)} - signature certificate.pdf`;
  const saved = await api.addDocument(r.dealId, { name, description: `Signature certificate for ${r.docName}: who signed, when, and how each signer was identified. Document fingerprint ${cert.docSha256 || ''}.`.slice(0, 500),
    mimeType: 'application/pdf', size: bytes.length, dataUrl: bytesToDataUrl(bytes), visibility: (doc && doc.visibility) || (r.docKind === 'alta_buyer' ? 'buyer' : r.docKind === 'alta_seller' ? 'seller' : 'staff') });
  await api.attachSignedCopy(r.id, saved.id);
  return saved;
}
