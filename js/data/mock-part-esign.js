/* mock adapter: CLA E-SIGN (ESIGN-1, John Coester, Dec 9 2026). Same names, shapes and rules as supabase/migrations/20261209190000_esign_cla.sql
 * (public.esign_* functions). Replaces the Oct 31 demo e-sign. Demo data only: the signing code is also returned as demoCode so the page can
 * show it (nothing is emailed from the demo). See esign.js for what makes a signature count. */
import { ESIGN_PROVIDER, ESIGN_LABEL, FRESH_LOGIN_MINUTES, MOCK_SIGNED_IN_AT_KEY, CODE_MINUTES, CODE_TRIES, CODE_RESEND_SECONDS, CODE_MAX_SENDS, normName, maskEmail, validImage, codeDigits, sha256Hex } from './esign.js?v=202612102330';
import { esignRoomMock } from './mock-part-esign-room.js?v=202612102330';

export function esignMock(x) {
  const { load, save, nid, needUser, isManager, onDeal, scopeTo, prof, nameOf, notify, log, clone, now, fail, str, localDate, C, docVisible, isStaffView } = x;
  const d0 = () => load();
  const arr = (k) => { const d = d0(); if (!d[k]) d[k] = []; return d[k]; };
  const fileText = (pid, dealId) => x.fileRoleText(pid, dealId);
  const docOf = (id) => d0().documents.find((z) => z.id === id);
  const reqOr404 = (id) => arr('signatureRequests').find((r) => r.id === id) || fail('Signature request not found.');
  const event = (r, u, ev, detail, ua = '') => arr('signatureEvents').push({ id: nid('sev'), requestId: r.id, profileId: u ? u.id : null, event: ev, detail: str(detail, 500), ip: '', userAgent: str(ua, 300), at: now() });
  // outside people with a login holding a buyer / seller / agent role on the file (a self-represented person counts as the client)
  const people = (dealId) => { const d = d0(); const out = new Map();
    d.participants.filter((p) => p.dealId === dealId && ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent'].includes(p.role)).forEach((p) => {
      const c = d.contacts.find((z) => z.id === p.contactId); const pr = c && c.profileId && prof(c.profileId);
      if (!pr || !C.isOutside(pr.role) || pr.status === 'removed' || pr.status === 'disabled') return;
      const have = out.get(pr.id); if (have && have.role.startsWith('Client-')) return;
      out.set(pr.id, { profileId: pr.id, role: p.role, participantId: p.id, side: ['Client-Buyer', 'Buyer Agent'].includes(p.role) ? 'buyer' : 'seller', email: String(pr.email || '').trim().toLowerCase() }); });
    return out; };
  const consentAt = (dealId, pid) => { const k = arr('agreementAcks').filter((a) => a.dealId === dealId && a.profileId === pid && a.code === 'e_consent').map((a) => a.at).sort(); return k.length ? k[k.length - 1] : null; };
  const docName = (id) => (docOf(id) || {}).name || 'document';
  const view = (u, r, staff) => ({ id: r.id, dealId: r.dealId, docId: r.docId, docName: docName(r.docId), docKind: r.docKind || 'document', docSha256: r.docSha256 || null,
    altaFingerprint: staff ? (r.altaFingerprint || null) : null, lenderConfirmed: !!r.lenderConfirmed, provider: r.provider, status: r.status, message: r.message,
    requestedBy: r.requestedBy, requestedByName: nameOf(r.requestedBy), requestedAt: r.requestedAt, completedAt: r.completedAt || null, cancelledAt: r.cancelledAt || null,
    signedDocumentId: r.signedDocumentId || null, signedDocumentName: r.signedDocumentId ? docName(r.signedDocumentId) : null,
    signers: r.signers.map((s) => ({ profileId: s.profileId, name: nameOf(s.profileId), roleLabel: s.roleLabel, taskId: s.taskId, status: s.status, signedAt: s.signedAt || null,
      typedName: s.typedName || null, method: s.method || null, declinedAt: s.declinedAt || null, declineReason: s.declineReason || null, isMe: s.profileId === u.id,
      canSign: s.profileId === u.id && s.status === 'requested' && r.status === 'requested' })).sort((a, b) => a.name.localeCompare(b.name)) });
  const propertyOf = (deal) => [deal.street, deal.city, [deal.state, deal.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const signerOf = (u, r) => r.signers.find((z) => z.profileId === u.id);
  // when the signer's current sign-in began, if it was in the last 30 minutes (the real database reads this from the signer's own session)
  const freshLogin = () => { const t = Number(x.sess.getItem(MOCK_SIGNED_IN_AT_KEY)); return t && Date.now() - t >= 0 && Date.now() - t < FRESH_LOGIN_MINUTES * 60000 ? new Date(t).toISOString() : null; };

  // what tasks.js puts on a Sign task (older callers); the signing page reads getSigningView
  x.signInfo = (u, t) => { const r = arr('signatureRequests').find((z) => z.id === t.signatureRequestId); return r ? clone(view(u, r, isStaffView(u))) : null; };

  const room = esignRoomMock(x, { arr, reqOr404, event, docOf, docName, propertyOf, consentAt });
  return {
    ...room.api,
    async listSignatureCandidates(docId) {
      let u = needUser(); const doc = docOf(docId); if (!doc || !doc.dealId) fail('Document not found.'); u = onDeal(u, doc.dealId);
      if (!isManager(u)) fail('Only the processor, pre-processor or coordinator can ask for signatures.');
      return clone([...people(doc.dealId).values()].map((p) => ({ profileId: p.profileId, name: nameOf(p.profileId), roleLabel: fileText(p.profileId, doc.dealId), side: p.side, fileRole: p.role,
        canSee: docVisible(scopeTo(prof(p.profileId), doc.dealId), doc, { staffShare: true }), hasEmail: !!p.email })).sort((a, b) => a.name.localeCompare(b.name)));
    },
    async requestSignature(docId, { signerIds, message, docSha256, docKind = 'document', altaFingerprint = null, lenderConfirmed = false, fields = null } = {}) {
      let u = needUser(); const d = d0(); const doc = docOf(docId); if (!doc || !doc.dealId) fail('Document not found.'); u = onDeal(u, doc.dealId);
      if (!isManager(u)) fail('Only the processor, pre-processor or coordinator can ask for signatures.');
      const kind = docKind || 'document'; if (!['document', 'alta_buyer', 'alta_seller'].includes(kind)) fail('Unknown kind of signing request.');
      if (x.isWireDoc(doc)) fail('Wire instructions are never sent for signature. Share them with the buyer alone.');
      if (String(doc.mimeType || '').toLowerCase() !== 'application/pdf' && !/\.pdf$/i.test(doc.name)) fail('Only a PDF can be sent for signature. Save the document as a PDF and upload it first.');
      if (!/^[0-9a-f]{64}$/.test(String(docSha256 || ''))) fail('The document could not be fingerprinted. Reload the page and try again.');
      const deal = d.deals.find((z) => z.id === doc.dealId) || {};
      if (kind === 'alta_buyer' && Number(deal.loanAmount || 0) > 0 && !lenderConfirmed) fail('Tick "The lender\'s closing instructions allow the buyer to e-sign the ALTA" first. If they do not, the buyer signs at closing.');
      const ids = Array.isArray(signerIds) ? signerIds : []; if (!ids.length) fail('Pick at least one person to sign.');
      const who = people(doc.dealId); const open = arr('signatureRequests').filter((r) => r.docId === docId && r.status === 'requested');
      ids.forEach((pid) => { const p = who.get(pid); if (!p) fail('Signers must be buyers, sellers or agents on this file who have a portal login.');
        if (kind === 'alta_buyer' && p.role !== 'Client-Buyer') fail(`Only the buyers sign the buyer's ALTA. ${nameOf(pid)} is not a buyer on this file.`);
        if (kind === 'alta_seller' && p.role !== 'Client-Seller') fail(`Only the sellers sign the seller's ALTA. ${nameOf(pid)} is not a seller on this file.`);
        if (!p.email) fail(`${nameOf(pid)} has no email address, so the signing code cannot be sent. Add their email first.`);
        if (!docVisible(scopeTo(prof(pid), doc.dealId), doc, { staffShare: true })) fail(`${nameOf(pid)} cannot see this document. Change "Who can see it" first.`);
        if (open.some((r) => r.signers.some((s) => s.profileId === pid && s.status === 'requested'))) fail(`${nameOf(pid)} already has an open signature request for this document.`); });
      const r = { id: nid('sig'), dealId: doc.dealId, docId, provider: ESIGN_PROVIDER, envelopeId: `cla-${nid('e').slice(-10)}`, message: str(message, 500), status: 'requested',
        requestedBy: u.id, requestedAt: now(), completedAt: null, docSha256, docKind: kind, altaFingerprint: altaFingerprint ? str(altaFingerprint, 128) : null,
        lenderConfirmed: kind === 'alta_buyer' && !!lenderConfirmed, signedDocumentId: null, signers: [] };
      event(r, u, 'requested', `Sent ${doc.name} for signature (document fingerprint ${docSha256})${r.lenderConfirmed ? '. Processor confirmed the lender allows an e-signed buyer ALTA.' : ''}`);
      [...new Set(ids)].forEach((pid) => { const p = who.get(pid);
        const t = { id: nid('t'), dealId: doc.dealId, participantId: p.participantId, templateId: null, templateCode: null, templateVersion: null, kind: 'sign', title: `Sign: ${doc.name}`,
          description: r.message || 'Please review and sign this document.', assignedRole: p.role, status: 'todo', dueDate: localDate(5), formData: {}, savedAt: null, savedBy: null, completedAt: null, completedBy: null,
          signatureRequestId: r.id, createdBy: u.id, createdAt: now() };
        d.tasks.push(t);
        r.signers.push({ profileId: pid, roleLabel: fileText(pid, doc.dealId), taskId: t.id, status: 'requested', signedAt: null, typedName: null, certificate: null, signerEmail: p.email,
          codeHash: null, codeSentAt: null, codeExpiresAt: null, codeSends: 0, codeAttempts: 0 });
        event(r, u, 'signer_added', `${nameOf(pid)} asked to sign`); });
      arr('signatureRequests').push(r);
      await room.afterRequest(u, r, deal, doc, fields);   // ESIGN-ROOM: placed fields (or the default boxes), each signer's email link
      log(doc.dealId, u.id, 'signature.requested', 'document', docId, `Signature requested on ${doc.name} from ${r.signers.map((s) => nameOf(s.profileId)).join(', ')}`);
      r.signers.forEach((s) => notify([s.profileId], { kind: 'task', dealId: doc.dealId, title: `Please sign: ${doc.name}`, link: `#/deals/${doc.dealId}/tasks/${s.taskId}` }, u.id));
      save(); return clone(view(u, r, true));
    },
    async listSignatureRequests(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const staff = isStaffView(u);
      return clone(arr('signatureRequests').filter((r) => r.dealId === dealId && (staff || r.signers.some((s) => s.profileId === u.id)))
        .map((r) => view(u, r, staff)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)));
    },
    async getSigningView({ requestId = null, taskId = null } = {}) {
      let u = needUser(); let id = requestId;
      if (!id && taskId) { const t = d0().tasks.find((z) => z.id === taskId); id = t && t.signatureRequestId; }
      const r = reqOr404(id); u = onDeal(u, r.dealId); const staff = isStaffView(u); const s = signerOf(u, r);
      if (!staff && !s) fail('Signature request not found.');
      const deal = d0().deals.find((z) => z.id === r.dealId) || {};
      const out = { ...view(u, r, staff), property: propertyOf(deal), fileNumber: deal.fileNumber || '' };
      const fresh = s ? freshLogin() : null;
      if (s) Object.assign(out, { mine: { status: s.status, signedAt: s.signedAt || null, typedName: s.typedName || null, method: s.method || null, consentAt: consentAt(r.dealId, u.id),
        codeSentAt: s.codeSentAt || null, codeExpiresAt: s.codeExpiresAt || null, codeSends: s.codeSends || 0, maskedEmail: maskEmail(s.signerEmail),
          freshLogin: !!fresh, loginAt: fresh, freshMinutes: FRESH_LOGIN_MINUTES },
        expectedName: nameOf(u.id), canSign: s.status === 'requested' && r.status === 'requested' });
      else Object.assign(out, { mine: null, expectedName: '', canSign: false });
      return clone(out);
    },
    async sendSigningCode(requestId, { userAgent = '' } = {}) {
      let u = needUser(); const r = reqOr404(requestId); u = onDeal(u, r.dealId);
      const s = signerOf(u, r) || fail('Only the person asked to sign can get a signing code.');
      if (r.status !== 'requested' || s.status !== 'requested') fail('This document is no longer waiting for your signature.');
      if (!s.signerEmail) fail('There is no email address for you on this file. Please call CLA Title.');
      if (s.codeSentAt && Date.now() - Date.parse(s.codeSentAt) < CODE_RESEND_SECONDS * 1000) fail('A code was just sent. Please wait a minute before asking for another one.');
      if ((s.codeSends || 0) >= CODE_MAX_SENDS) fail('Too many codes were sent for this document. Please call CLA Title.');
      const code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
      Object.assign(s, { codeHash: await sha256Hex(`${code}:${r.id}:${u.id}`), codeSentAt: now(), codeExpiresAt: new Date(Date.now() + CODE_MINUTES * 60000).toISOString(), codeSends: (s.codeSends || 0) + 1, codeAttempts: 0 });
      const d = d0(); if (!d.outbox) d.outbox = []; const deal = d.deals.find((z) => z.id === r.dealId) || {};
      d.outbox.push({ id: nid('ob'), channel: 'email', kind: 'esign_code', templateKey: 'esign_code', status: 'queued', sentAt: null, toEmail: s.signerEmail, toName: nameOf(u.id), toProfileId: u.id,
        subject: 'Your CLA Title signing code', body: `Your CLA Title signing code is ${code}.\n\nEnter it in the CLA Title portal to sign "${docName(r.docId)}"${deal.street ? ` for ${[deal.street, deal.city].filter(Boolean).join(', ')}` : ''}. The code works for ${CODE_MINUTES} minutes.\n\nIf you did not ask for this code, do not share it with anyone and call CLA Title at a phone number you already know.`,
        dealId: r.dealId, createdBy: u.id, createdAt: now(), senderType: 'other' });
      event(r, u, 'code_sent', `Signing code emailed to ${maskEmail(s.signerEmail)}`, userAgent);
      save(); return { maskedEmail: maskEmail(s.signerEmail), expiresAt: s.codeExpiresAt, demoCode: code };
    },
    async signDocument(requestId, { code, typedName, method, image, adopt, userAgent = '' } = {}) {
      let u = needUser(); const r = reqOr404(requestId); u = onDeal(u, r.dealId);
      const s = signerOf(u, r) || fail('Only the person asked to sign can sign. An agent cannot sign for a client.');
      if (r.status === 'cancelled') fail('This signature request was cancelled.'); if (s.status === 'signed') fail('You already signed this document.');
      if (r.status !== 'requested' || s.status !== 'requested') fail('This document is no longer waiting for your signature.');
      const doc = docOf(r.docId); if (!doc || !docVisible(u, doc)) fail('You cannot see this document any more. Please call CLA Title.');
      const consent = consentAt(r.dealId, u.id); if (!consent) fail('Please accept the Consent to Electronic Records and Signatures first.');
      const full = nameOf(u.id); if (normName(typedName) !== normName(full)) fail(`Type your full name exactly as shown: ${full}.`);
      if (!['typed', 'drawn'].includes(method)) fail('Type or draw your signature.');
      if (!validImage(image)) fail('Your signature did not come through. Type or draw it again.');
      if (!(adopt === true || adopt === 'on' || adopt === 'true')) fail('Tick "I adopt this as my signature" to sign.');
      const fresh = freshLogin();   // a sign-in in the last 30 minutes replaces the emailed code
      if (!fresh && !s.codeHash) { const e = new Error('For your security, please get a code by email first. Press "Email me a code".'); e.needCode = true; throw e; }
      if (!fresh && Date.parse(s.codeExpiresAt) < Date.now()) fail('That code has expired. Press "Email me a new code".');
      if (!fresh && (s.codeAttempts || 0) >= CODE_TRIES) fail('Too many wrong codes. Press "Email me a new code".');
      if (!fresh && await sha256Hex(`${codeDigits(code)}:${r.id}:${u.id}`) !== s.codeHash) {
        s.codeAttempts = (s.codeAttempts || 0) + 1; event(r, u, 'code_wrong', 'A wrong signing code was entered', userAgent); save();
        const left = CODE_TRIES - s.codeAttempts; fail(left > 0 ? `That code is not right. ${left} tries left.` : 'That code is not right. Press "Email me a new code".');
      }
      Object.assign(s, { status: 'signed', signedAt: now(), typedName: str(typedName, 120), method, signatureImage: image, consentAt: consent, codeVerifiedAt: fresh ? null : now(), identityMethod: fresh ? 'portal_login' : 'email_code', loginAt: fresh || null, codeHash: null,
        signerIp: '', userAgent: str(userAgent, 300), certificate: `CLA-${r.envelopeId}-${nid('c').slice(-8)}` });
      if (fresh) event(r, u, 'login_verified', `Identity confirmed: signed in to the portal ${Math.max(0, Math.floor((Date.now() - Date.parse(fresh)) / 60000))} minutes before signing (no emailed code needed)`, userAgent);
      else event(r, u, 'code_verified', 'Identity confirmed: signing code from email entered correctly', userAgent);
      event(r, u, 'signed', `${full} (${s.roleLabel}) signed by ${method === 'drawn' ? 'drawing' : 'typing'} their signature and adopting it`, userAgent);
      const t = d0().tasks.find((z) => z.id === s.taskId); if (t) { t.status = 'done'; t.completedAt = now(); t.completedBy = u.id; }
      if (r.signers.every((z) => z.status === 'signed')) { r.status = 'signed'; r.completedAt = now(); event(r, null, 'completed', 'Every signer has signed'); }
      log(r.dealId, u.id, 'signature.signed', 'document', r.docId, `${full} (${s.roleLabel}) signed ${doc.name}`);
      notify([r.requestedBy], { kind: 'task', dealId: r.dealId, title: `${full} signed ${doc.name}${r.status === 'signed' ? ' - all signatures in' : ''}`, link: `#/deals/${r.dealId}/documents` }, u.id);
      save(); return { ok: true, status: r.status };
    },
    async declineSignature(requestId, reason, { userAgent = '' } = {}) {
      let u = needUser(); const r = reqOr404(requestId); u = onDeal(u, r.dealId);
      const s = signerOf(u, r) || fail('Only the person asked to sign can decline.');
      if (r.status !== 'requested' || s.status !== 'requested') fail('This document is no longer waiting for your signature.');
      const why = str(reason, 500).trim(); if (!why) fail('Tell CLA Title what is wrong, so they can fix it.');
      Object.assign(s, { status: 'declined', declinedAt: now(), declineReason: why }); r.status = 'declined';
      r.signers.forEach((z) => { const t = d0().tasks.find((k) => k.id === z.taskId); if (t && ['todo', 'in_progress', 'blocked'].includes(t.status)) t.status = 'cancelled'; });
      event(r, u, 'declined', `${nameOf(u.id)} did not sign: ${why}`, userAgent);
      log(r.dealId, u.id, 'signature.declined', 'document', r.docId, `${nameOf(u.id)} did not sign ${docName(r.docId)}: ${why}`);
      notify([r.requestedBy], { kind: 'task', dealId: r.dealId, title: `${nameOf(u.id)} did not sign ${docName(r.docId)}: ${why.slice(0, 120)}`, link: `#/deals/${r.dealId}/documents` }, u.id);
      save(); return true;
    },
    async getSignatureCertificate(requestId) {
      let u = needUser(); const r = reqOr404(requestId); u = onDeal(u, r.dealId); const staff = isStaffView(u);
      if (!staff && !signerOf(u, r)) fail('Signature request not found.');
      const deal = d0().deals.find((z) => z.id === r.dealId) || {};
      return clone({ ...view(u, r, staff), fileNumber: deal.fileNumber || '', property: propertyOf(deal), envelopeId: r.envelopeId,
        // staff see everyone's evidence; a signer sees their own in full and only the name, status and time of anyone else (rule 27 review, PR 603)
        evidence: r.signers.map((s) => (!staff && s.profileId !== u.id ? { name: nameOf(s.profileId), roleLabel: s.roleLabel, status: s.status, signedAt: s.signedAt || null, typedName: s.typedName || null } : {
          name: nameOf(s.profileId), roleLabel: s.roleLabel, email: s.signerEmail || '', status: s.status, signedAt: s.signedAt || null, typedName: s.typedName || null,
          method: s.method || null, image: s.signatureImage || null, consentAt: s.consentAt || null, codeSentAt: s.codeSentAt || null, codeVerifiedAt: s.codeVerifiedAt || null, identityMethod: s.identityMethod || (s.codeVerifiedAt ? 'email_code' : null), loginAt: s.loginAt || null,
          ip: s.signerIp || '', userAgent: s.userAgent || '', certificate: s.certificate || null, declinedAt: s.declinedAt || null, declineReason: s.declineReason || null })).sort((a, b) => a.name.localeCompare(b.name)),
        events: arr('signatureEvents').filter((e) => e.requestId === r.id).map((e) => ({ at: e.at, event: e.event, detail: e.detail, who: e.profileId ? nameOf(e.profileId) : '', ip: e.ip })) });
    },
    async attachSignedCopy(requestId, documentId) {
      let u = needUser(); const r = reqOr404(requestId); u = onDeal(u, r.dealId);
      if (!isManager(u)) fail('Only the processor, pre-processor or coordinator can save the signed copy.');
      if (r.status !== 'signed') fail('Not everyone has signed yet.'); if (r.signedDocumentId) fail('The signed copy is already saved.');
      const doc = docOf(documentId); if (!doc || doc.dealId !== r.dealId) fail('The signed copy must be saved on the same file.');
      r.signedDocumentId = documentId; event(r, u, 'signed_copy_saved', `Signed copy saved to Documents as ${doc.name}`); save(); return true;
    },
    async cancelSignatureRequest(id) {
      let u = needUser(); const r = reqOr404(id); u = onDeal(u, r.dealId); if (!isManager(u)) fail('Only the processor or coordinator can cancel a signature request.');
      if (!['requested', 'declined'].includes(r.status)) fail('Only an open or declined request can be cancelled.');
      r.status = 'cancelled'; r.cancelledAt = now(); r.cancelledBy = u.id; 
      r.signers.forEach((s) => { const t = d0().tasks.find((z) => z.id === s.taskId); if (t && ['todo', 'in_progress', 'blocked'].includes(t.status)) t.status = 'cancelled'; });
      event(r, u, 'cancelled', `Request cancelled by ${nameOf(u.id)}`);
      log(r.dealId, u.id, 'signature.cancelled', 'document', r.docId, `Signature request on ${docName(r.docId)} cancelled`); save(); return true;
    },
    esignLabel: ESIGN_LABEL,
  };
}
