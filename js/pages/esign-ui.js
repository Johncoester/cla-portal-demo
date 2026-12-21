// ESIGN-1 (John Coester, Dec 9 2026): the staff side of CLA's own e-signing, shared by Documents and the Accounting ALTA tab.
//   requestSignatureModal  send a PDF for signature: fields placed per recipient (FF-123), fingerprinted here, checked again by the database
//   signaturesTable        the requests on a file, with Certificate, Save signed copy and Cancel
//   certificateModal       the signing record of one request, on screen
//   saveSignedCopy         builds the signature certificate PDF and saves it to Documents next to the signed document
import { html, raw, $, $$, guard, modal, closeModal, options, fmtDateTime, pill, toast, plainError } from '../ui.js?v=202611161500';
import { sha256Hex, contentBytes, bytesToDataUrl, isPdf, DOC_KINDS, STATUS_LABELS, SIGNER_LABELS, LENDER_CHECK } from '../data/esign.js?v=202612091200';
import { cannotPick, fromContact, splitName, sendRecipients } from '../data/esign-recipients.js?v=202612141900';

const tone = (s) => (s === 'signed' ? 'ok' : s === 'requested' ? 'info' : s === 'declined' ? 'warn' : '');
const baseName = (n) => String(n || 'document').replace(/\.pdf$/i, '');

// doc: { id, name, mimeType, dealId }; kind: 'document' | 'alta_buyer' | 'alta_seller'
// FF-123 (Francis Santos, emails Dec 14 2026 3:08 PM and 3:42 PM ET): who signs is picked per field on the next screen, from the Order
// Contacts (with or without a portal login, spouses, lenders) or typed in. preset: profile ids already picked (the ALTA tab's buyers or sellers).
export async function requestSignatureModal({ api, doc, kind = 'document', altaFingerprint = null, financed = false, preset = [], onDone = () => {} }) {
  if (!isPdf(doc)) { toast('Only a PDF can be sent for signature. Save the document as a PDF and upload it first.', 'err'); return; }
  const alta = kind === 'alta_buyer' ? 'Client-Buyer' : kind === 'alta_seller' ? 'Client-Seller' : '';
  // an ALTA is signed only by that side's buyers or sellers (not spouses or typed-in people); the database checks it again
  const contacts = (await api.listSignatureRecipients(doc.id)).filter((c) => !alta || (c.fileRole === alta && !String(c.key).startsWith('s:')));
  const lender = kind === 'alta_buyer' && financed;
  const dealId = doc.dealId || null;
  let recips = contacts.filter((c) => String(c.key).startsWith('p:') && preset.includes(String(c.key).slice(2)) && !cannotPick(c)).map(fromContact);
  const m = modal('Send for signature', html`<form id="esf" class="form-grid">
    <p class="span2"><strong>${doc.name}</strong>${kind !== 'document' ? html`<br><span class="muted small">${DOC_KINDS[kind]}</span>` : ''}</p>
    <p class="span2 muted small" data-esign-how>Next you place the Sign here, Initials, Date and Text fields on the pages. Each time you place one, pick who it is for from the Order Contacts (buyers, sellers, spouses, agents, lenders) or add a recipient by name and email. Each signer gets an email with their own secure link that opens the document straight to where they sign; nobody needs a portal account to sign. Signers with a portal login also get a Sign task. Only they can sign; agents cannot sign for their clients.</p>
    ${alta && !contacts.length ? html`<p class="span2 muted" data-esign-nobody>${alta === 'Client-Buyer' ? 'No buyer is on this file yet. Add the buyer to the Order Contacts first.' : 'No seller is on this file yet. Add the seller to the Order Contacts first.'}</p>` : ''}
    ${lender ? html`<label class="check span2" data-esign-lender><input type="checkbox" name="lender"> ${LENDER_CHECK}. <span class="muted small">Check the closing instructions first. If they do not allow it, the buyer signs the ALTA at closing.</span></label>` : ''}
    <label class="span2">Message to the signers <span class="muted small">(optional)</span><input name="message" maxlength="500"></label>
    <p class="span2 err-text" data-esign-err role="alert"></p>
    <div class="span2"><button class="m-btn" type="submit" ${alta && !contacts.length ? raw('disabled') : ''}>Next: place fields</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  const f = $('#esf', m); const err = $('[data-esign-err]', m); let placed = []; let ordered = false;
  // "Save to Order Contacts" ticked: the person is added with the existing Add contact path (role Other), then signs as that contact
  const saveContact = kind === 'document' && dealId ? async ({ name, email }) => {
    const c = await api.createContact({ ...splitName(name), email });
    try { await api.addParticipant(dealId, c.id, 'Other'); } catch (ex) { if (!/already/i.test(ex.message || '')) throw ex; }
    return { key: `c:${c.id}`, name, roleLabel: 'Other', fileRole: 'Other', login: false, email, hasEmail: true, canSee: true };
  } : null;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; const btn = $('button[type=submit]', f);
    if (lender && !f.elements.lender.checked) { err.textContent = `Tick "${LENDER_CHECK}" first. If the lender does not allow it, the buyer signs at closing.`; return; }
    btn.disabled = true; btn.textContent = 'Opening...';
    try {
      // ESIGN-ROOM-2: staff place the fields on the pages (DocuSign's prepare step), then the request goes out with them
      const bytes = await contentBytes(await api.getDocumentContent(doc.id)); const sha = await sha256Hex(bytes);
      const { prepareFields } = await import('./esign-prepare.js?v=202612152030');
      m.style.display = 'none';
      const done = await prepareFields({ doc, signers: recips, contacts, allowManual: kind === 'document', saveContact, content: { dataUrl: bytesToDataUrl(bytes) }, initial: placed, signingOrder: ordered });
      m.style.display = '';
      if (!done) { btn.disabled = false; btn.textContent = 'Next: place fields'; return; }
      placed = done.fields; recips = done.recipients; ordered = done.signingOrder; btn.textContent = 'Sending...';
      const fields = done.fields;
      await api.requestSignature(doc.id, { recipients: sendRecipients(done.recipients, fields, done.signingOrder), signingOrder: done.signingOrder, message: f.elements.message.value, docSha256: sha, docKind: kind, altaFingerprint, lenderConfirmed: lender && f.elements.lender.checked, fields });
      closeModal(); toast(done.signingOrder ? 'Sent for signature. The first signer gets their email now; each next signer when the one before finishes.' : 'Sent for signature. Each signer gets an email with their own signing link.'); onDone();
    } catch (ex) { m.style.display = ''; err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Next: place fields'; }
  });
}

// ESIGN-DONE: the completed PDF the portal makes when everyone has signed ("<name> - Completed.pdf", with the Certificate of Completion)
const folderNameOf = (docId, docs) => { const d = (docs || []).find((x) => x.id === docId); return d ? (d.folderName || 'Unfiled') : 'see Documents'; };
const isCompletedCopy = (r) => !!r.signedDocumentName && / - Completed\.pdf$/i.test(r.signedDocumentName);
// FF-125 (Francis Santos, Dec 15 2026 "Move Received Signed Documents to Folders", confirmed Dec 18 2026 9:21 AM ET):
// staff who manage the file's folders get "Save to folder" on each received signed document (the completed copy, or the signed copy
// saved with "Save signed copy"). Only that document's folder changes (moveDocument), so the signature request, the signed copy link,
// the certificate and the signing record stay exactly as they were.
// Suggested folder, by the document type (then the name) of the document that was sent:
const FOLDER_HINTS = [
  [/payoff|invoice/i, [/payoff/i, /lender/i]],
  [/hoa|utilit/i, [/hoa/i, /payoff/i]],
  [/lender|loan|closing instruction|mortgage/i, [/lender/i]],
  [/wire|commission|funds|deposit|earnest/i, [/fund|wire|commission/i]],
  [/record|deed/i, [/record/i, /^closing$/i]],
  [/settlement|closing disclosure|\bcd\b|alta|hud/i, [/final closing/i, /^closing$/i]],
  [/title|commitment|survey|tax/i, [/title/i]],
  [/contract|addend|agreement|amendment/i, [/processing/i, /contract/i]],
  [/\bid\b|photo id|licen[cs]e|passport/i, [/ids? &|personal/i]],
];
const FINAL_SIGNED = [/final signed|post closing/i, /^closing$/i];
export function signedFolderSuggestion(r, folders = [], docs = []) {
  const real = (folders || []).filter((f) => f && f.id && !f.virtual);
  if (!real.length) return '';
  const orig = (docs || []).find((d) => d.id === r.docId) || {};
  const type = [r.docKind && r.docKind !== 'document' ? 'settlement' : '', orig.docType || ''].join(' ');
  const name = String(r.docName || orig.name || '');
  for (const text of [type, name]) {
    if (!text.trim()) continue;
    for (const [what, folder] of FOLDER_HINTS) {
      if (!what.test(text)) continue;
      for (const want of folder) { const hit = real.find((f) => want.test(f.name)); if (hit) return hit.id; }
    }
  }
  for (const want of FINAL_SIGNED) { const fin = real.find((f) => want.test(f.name)); if (fin) return fin.id; }
  return '';
}
// staff: true for CLA staff (Certificate for every request; Save signed copy and Cancel when manage)
// canFile: staff who may move documents into folders (Processor, Preprocessor, Transaction Coordinator, Admin, Super admin)
export function signaturesTable(sigs, { manage = false, staff = false, stale = {}, canFile = false, folders = [], docs = [] } = {}) {
  if (!sigs.length) return '';
  const rows = sigs.map((r) => html`<tr data-sigreq="${r.id}"><td>${r.docName}${r.docKind && r.docKind !== 'document' ? html`<br><span class="muted small">${DOC_KINDS[r.docKind]}</span>` : ''}
      ${stale[r.id] ? html`<br>${pill('figures changed since it was sent', 'warn')} <span class="muted small" data-sig-stale>Send a new ALTA for signature.</span>` : ''}</td>
    <td>${r.signingOrder ? html`<span class="muted small" data-sig-ordered>Signing order: one after another</span>` : ''}${r.signers.map((s) => html`<div>${r.signingOrder && s.signOrder ? html`<span data-sig-order>${s.signOrder}.</span> ` : ''}${s.name} <span class="muted small">(${s.roleLabel})</span>${s.guest ? html` <span class="muted small" data-sig-guest>email link, no portal account</span>` : ''} ${pill(SIGNER_LABELS[s.status] || s.status, tone(s.status))}${s.signedAt ? html` <span class="muted small">${fmtDateTime(s.signedAt)}</span>` : ''}${s.declineReason ? html`<br><span class="small" data-sig-declined>"${s.declineReason}"</span>` : ''}</div>`)}</td>
    <td>${pill(r.status === 'signed' && isCompletedCopy(r) ? 'Completed' : STATUS_LABELS[r.status] || r.status, tone(r.status))}<br><span class="muted small">sent by ${r.requestedByName} ${fmtDateTime(r.requestedAt)}</span>${r.signedDocumentName ? html`<br><span class="small" data-sig-copy>${isCompletedCopy(r) ? 'Completed copy' : 'Signed copy'}: ${r.signedDocumentName}</span>` : ''}${canFile && r.status === 'signed' && r.signedDocumentId ? html`<br><span class="muted small" data-sig-folder-now="${r.id}">Folder: ${folderNameOf(r.signedDocumentId, docs)}</span>` : ''}</td>
    <td class="nowrap">${staff || r.signers.some((s) => s.isMe) ? html`<button class="ghost" data-sigcert="${r.id}">Certificate</button>` : ''}
      ${manage && r.status === 'signed' && !r.signedDocumentId ? html` <button class="ghost" data-sigsave="${r.id}">Save signed copy</button>` : ''}
      ${canFile && r.status === 'signed' && r.signedDocumentId ? html` <button class="ghost" data-sigfolder="${r.id}">Save to folder</button>` : ''}
      ${manage && (r.status === 'requested' || r.status === 'declined') ? html` <button class="ghost" data-sigcancel="${r.id}">Cancel request</button>` : ''}</td></tr>`);
  return html`<div class="box-title"><h2><span class="h-ico"></span>Signatures</h2></div>
    <p class="muted small" data-esign-note>Signed through the CLA Title portal: each signer accepted the e-sign consent, used their own login and a code emailed to them. The certificate shows the full signing record.</p>
    <table class="tbl striped" id="sigtable"><thead><tr><th>Document</th><th>Signers</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function mountSignatures(root, { api, sigs, docs = [], folders = [], canFile = false, refresh }) {
  $$('[data-sigcancel]', root).forEach((b) => b.addEventListener('click', guard(async () => { if (!confirm('Cancel this signature request? The signers\' Sign tasks are cancelled too.')) return; await api.cancelSignatureRequest(b.dataset.sigcancel); toast('Request cancelled'); refresh(); })));
  $$('[data-sigcert]', root).forEach((b) => b.addEventListener('click', guard(() => certificateModal(api, b.dataset.sigcert))));
  $$('[data-sigsave]', root).forEach((b) => b.addEventListener('click', guard(async () => {
    const r = sigs.find((z) => z.id === b.dataset.sigsave); if (!r) return; b.disabled = true; b.textContent = 'Saving...';
    try { const saved = await saveSignedCopy(api, r, docs.find((d) => d.id === r.docId)); toast(`Saved to Documents: ${saved.name}`); refresh(); }
    catch (ex) { toast(ex.message, 'err'); b.disabled = false; b.textContent = 'Save signed copy'; }
  })));
  // FF-125: Save to folder on a received signed document
  if (canFile) $$('[data-sigfolder]', root).forEach((b) => b.addEventListener('click', guard(() => signedFolderModal(api, sigs.find((z) => z.id === b.dataset.sigfolder), { docs, folders, refresh }))));
}

export function signedFolderModal(api, r, { docs = [], folders = [], refresh = () => {} } = {}) {
  if (!r || !r.signedDocumentId) { toast('The signed copy is not saved on this file yet.', 'err'); return; }
  const real = (folders || []).filter((f) => f && f.id && !f.virtual).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  if (!real.length) { toast('This file has no folders yet. Add a folder on the Folders tab first.', 'err'); return; }
  const signed = (docs || []).find((d) => d.id === r.signedDocumentId) || null;
  const current = signed ? (signed.folderId || '') : null;
  const suggested = signedFolderSuggestion(r, real, docs);
  const pick = current || suggested;
  const copyName = r.signedDocumentName || (signed && signed.name) || r.docName;
  const m = modal('Save signed document to folder', html`<form id="sigfolder" class="form-grid" data-sig-folder-form novalidate>
    <p class="span2"><strong>${copyName}</strong>${signed ? html`<br><span class="muted small">Now in: ${signed.folderName || 'Unfiled'}</span>` : ''}</p>
    <label class="span2">Save into folder<select name="folderId" data-sig-folder-pick><option value="">Unfiled</option>${options(real, pick, (f) => f.name, (f) => f.id)}</select></label>
    ${suggested && suggested !== current ? html`<p class="span2 muted small" data-sig-folder-suggested>Suggested from the document type: ${(real.find((f) => f.id === suggested) || {}).name}</p>` : ''}
    <p class="span2 muted small">The signed document moves to that folder. Its signatures, certificate and signing record stay with it.</p>
    <p class="span2 err-text" data-sig-folder-err role="alert"></p>
    <div class="span2"><button class="m-btn" type="submit">Save to folder</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  const f = $('#sigfolder', m); const err = $('[data-sig-folder-err]', f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sel = f.querySelector('[name=folderId]'); const folderId = (sel && sel.value) || null;
    if (current !== null && (current || null) === folderId) { err.textContent = 'This signed document is already in that folder. Choose a different folder.'; return; }
    const btn = $('button[type=submit]', f); if (btn.disabled) return; btn.disabled = true; err.textContent = '';
    try {
      await api.moveDocument(r.signedDocumentId, folderId);
      const name = folderId ? ((real.find((x) => x.id === folderId) || {}).name || 'the folder') : 'Unfiled';
      closeModal(); toast(`Saved ${copyName} to ${name}`); refresh();
    } catch (ex) { err.textContent = plainError(ex).text || 'The signed document could not be moved. Please try again.'; btn.disabled = false; }
  });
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
