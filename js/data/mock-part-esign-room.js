/* mock adapter: DocuSign-style signing (ESIGN-ROOM, John Coester, Dec 10 2026). Same names, shapes and rules as the esign_room_* database
 * functions and the esign-room edge function (supabase/migrations/20261210220000_esign_room.sql and 20261211030000_esign_room_fields.sql). Demo data only: nothing is emailed; the
 * "please sign" email waits in the demo outbox with its link. */
import { sha256Hex, maskEmail } from './esign.js?v=202612091200';
import { agreementOf } from './agreements.js?v=202611314100';
import { newRoomToken, isRoomToken, roomLink, cleanField, defaultFields, progress, initialsOf, checkPlacement, MAX_FIELDS, MAX_TEXT, ROOM_TOKEN_DAYS } from './esign-room.js?v=202612110400';
import { createPdf } from './pdf-mini.js?v=202612091200';

export function esignRoomMock(x, h) {
  const { load, save, nid, needUser, nameOf, notify, log, clone, now, fail, str, prof } = x;
  const { arr, reqOr404, event, docOf, docName, propertyOf, consentAt } = h;
  const d0 = () => load();
  const base = () => (globalThis.location ? `${location.origin}${location.pathname}` : 'https://testportal.clatitle.com/');
  const issue = async (s) => { const token = newRoomToken(); s.accessHash = await sha256Hex(token); s.accessExpiresAt = new Date(Date.now() + ROOM_TOKEN_DAYS * 86400000).toISOString(); return token; };
  // token -> { r, s } or a status the page can explain (never says which part was wrong)
  const find = async (token) => {
    if (!isRoomToken(token)) return { bad: 'invalid' };
    const hash = await sha256Hex(token);
    for (const r of arr('signatureRequests')) { const s = (r.signers || []).find((z) => z.accessHash === hash || z.portalHash === hash || z.hopHash === hash); if (s) {
      // ESIGN-LIST: a "next document" link (hop) counts as however the signer first came in
      const via = s.accessHash === hash ? 'email' : s.portalHash === hash ? 'portal' : (s.hopVia || 'email');
      const exp = s.accessHash === hash ? s.accessExpiresAt : s.portalHash === hash ? s.portalExpiresAt : s.hopExpiresAt;
      const live = !!exp && Date.parse(exp) >= Date.now();
      if (r.status === 'cancelled') return { bad: 'cancelled', r, s, live };
      if (s.status === 'signed') return { bad: 'signed', r, s, live }; if (s.status === 'declined') return { bad: 'declined', r, s, live };
      if (r.status !== 'requested') return { bad: r.status === 'declined' ? 'cancelled' : 'invalid' };
      if (!exp || Date.parse(exp) < Date.now()) return { bad: 'expired', r };
      return { r, s, via, live }; } }
    // a used link (signed, declined, cancelled) has its hash cleared; remember the last state for a friendly message
    return { bad: 'invalid' };
  };
  const fieldsFor = (r, s) => (r.fields || []).filter((f) => f.signerId === s.profileId).map((f) => ({ id: f.id, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required, label: f.label || '' }));
  // ESIGN-LIST: this signer's own requests on the same order (never another signer's or another order's), oldest first
  const mine = (cur, pid) => arr('signatureRequests').filter((r) => r.dealId === cur.dealId && (r.provider || 'cla') === (cur.provider || 'cla') && docOf(r.docId))
    .map((r) => ({ r, z: (r.signers || []).find((q) => q.profileId === pid) })).filter(({ r, z }) => z && (['signed', 'declined'].includes(z.status) || r.status === 'requested' || r.id === cur.id))
    .sort((a, b) => String(a.r.requestedAt || '').localeCompare(String(b.r.requestedAt || '')) || String(a.r.id).localeCompare(String(b.r.id))).slice(0, 50)
    .map(({ r, z }) => ({ requestId: r.id, docName: docName(r.docId), requestedAt: r.requestedAt || null, current: r.id === cur.id,
      status: z.status === 'signed' ? 'signed' : z.status === 'declined' ? 'declined' : r.status !== 'requested' ? 'cancelled' : 'needs' }));
  const view = (r, s, access) => { const deal = d0().deals.find((z) => z.id === r.dealId) || {}; const name = nameOf(s.profileId);
    return { status: 'ready', access, dealId: r.dealId, requestId: r.id, docName: docName(r.docId), docKind: r.docKind || 'document', fileNumber: deal.fileNumber || '', property: propertyOf(deal),
      requestedByName: nameOf(r.requestedBy), message: r.message || '', signer: { name, initials: initialsOf(name), roleLabel: s.roleLabel, maskedEmail: maskEmail(s.signerEmail), consentAt: consentAt(r.dealId, s.profileId) },
      fields: fieldsFor(r, s), myRequests: mine(r, s.profileId), others: r.signers.filter((z) => z !== s).map((z) => ({ name: nameOf(z.profileId), status: z.status })) }; };
  const hit = (token) => { const k = arr('signatureRoomHits'); const t = Date.now(); const recent = k.filter((z) => t - z.at < 60000); recent.push({ at: t }); d0().signatureRoomHits = recent.slice(-200);
    if (recent.length > 30) fail('Too many tries. Wait a minute and open the link from your email again.'); return token; };

  return {
    // called by requestSignature: keep the placed fields (or the default boxes) and give every signer their own email link
    // ESIGN-ROOM-2: placed boxes are checked before the request is made (same rules as esign_request_fields)
    checkFields(fields, ids) {
      if (!Array.isArray(fields) || !fields.length) return;
      if (fields.length > MAX_FIELDS) fail(`Use at most ${MAX_FIELDS} fields.`);
      const list = fields.map((f) => cleanField(f, 0)); if (list.some((f) => !f)) fail('A field could not be read. Place it again.');
      const problem = checkPlacement(list, ids.map((id) => ({ profileId: id, name: nameOf(id) }))); if (problem) fail(problem);
    },
    async afterRequest(u, r, deal, doc, fields) {
      const ids = r.signers.map((s) => s.profileId);
      let list = Array.isArray(fields) && fields.length ? fields.slice(0, MAX_FIELDS).map((f) => cleanField(f, 0)).filter((f) => f && ids.includes(f.signerId)) : [];
      const missing = ids.filter((id) => !list.some((f) => f.signerId === id && f.kind === 'signature')); list = list.concat(defaultFields(missing, 0));   // nobody is left without a Sign here
      r.fields = list.map((f) => ({ ...f, id: nid('fld') }));
      const d = d0(); if (!d.outbox) d.outbox = [];
      for (const s of r.signers) { const token = await issue(s); const first = String(nameOf(s.profileId)).split(' ')[0];
        d.outbox.push({ id: nid('ob'), channel: 'email', kind: 'esign_request', templateKey: 'esign_request', status: 'queued', sentAt: null, toEmail: s.signerEmail, toName: nameOf(s.profileId), toProfileId: s.profileId,
          taskId: s.taskId, fromEmail: 'testportal@clatitle.com', fromName: 'CLA Title Portal',
          subject: `You have a document to sign for ${deal.fileNumber || deal.street || 'your order'}`,
          body: `Hello ${first},\n\n${nameOf(u.id)} at C.L.A. Title & Escrow has asked you to sign a document for this order:\n\nFile number: ${deal.fileNumber || ''}\nProperty: ${propertyOf(deal)}\nDocument: ${doc.name}\n\nReview and sign here:\n${roomLink(base(), token)}\n\nThe link opens the document with yellow Sign here tags. It is just for you: please do not forward this email. For your security this email does not include the document or any wire details. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\nC.L.A. Title & Escrow\n\nTEST PORTAL: demo data, never sent.`,
          dealId: r.dealId, createdBy: u.id, createdAt: now(), senderType: 'other' }); }
    },
    api: {
      async openSigningRoom(token) {
        hit(token); const f = await find(token);
        if (f.bad) return { status: f.bad, docName: f.r && ['signed', 'declined'].includes(f.bad) ? docName(f.r.docId) : '', signedAt: f.s ? f.s.signedAt : null, dealId: f.r ? f.r.dealId : null,   // ESIGN-BACK: Go to my portal
          myRequests: f.r && f.s && f.live && ['signed', 'declined', 'cancelled'].includes(f.bad) ? mine(f.r, f.s.profileId) : [] };   // ESIGN-LIST
        event(f.r, prof(f.s.profileId), 'link_opened', `${nameOf(f.s.profileId)} opened the signing page (${f.via === 'email' ? 'email link' : 'portal sign-in'})`); save();
        return clone(view(f.r, f.s, f.via));
      },
      async signingRoomPdf(token) {
        hit(token); const f = await find(token); if (f.bad) fail('This signing link no longer works.');
        const doc = docOf(f.r.docId); const content = doc && await x.fileContent(doc);
        if (content && /^data:application\/pdf/.test(content)) return { dataUrl: content };
        const p = createPdf({ title: docName(f.r.docId) }); p.page(); p.text(72, 720, docName(f.r.docId), { size: 16, font: 'F2' }); p.text(72, 690, 'FAKE DEMO DOCUMENT - the demo file has no stored content.', { size: 11 });
        const b = p.bytes(); let bin = ''; b.forEach((c) => { bin += String.fromCharCode(c); }); return { dataUrl: `data:application/pdf;base64,${btoa(bin)}` };
      },
      // ESIGN-LIST: from a working link, open another of the same signer's open requests on the same order (a fresh 2-hour link)
      async hopSigningRoom(token, requestId) {
        hit(token); const f = await find(token);
        if (!f.r || !f.s || f.bad === 'invalid' || f.bad === 'expired' || !f.live) fail('This signing link no longer works. Open the newest email from C.L.A. Title & Escrow.');
        if (requestId === f.r.id) return token;
        const q = arr('signatureRequests').find((z) => z.id === requestId); const z = q && (q.signers || []).find((y) => y.profileId === f.s.profileId);
        if (!q || !z || q.dealId !== f.r.dealId || !docOf(q.docId)) fail('That document is not one of yours to sign.');
        if (z.status === 'signed') fail('You already signed that document.'); if (z.status === 'declined') fail('You declined that document.');
        if (q.status !== 'requested') fail('That signing request was cancelled.');
        const t = newRoomToken(); z.hopHash = await sha256Hex(t); z.hopExpiresAt = new Date(Date.now() + 2 * 3600000).toISOString(); z.hopVia = f.via || 'email'; save();
        return t;
      },
      // a signed-in signer on their Sign task: a fresh link for themselves (the old one stops working)
      async signingRoomTokenForTask(taskId) {
        const u = needUser(); const t = d0().tasks.find((z) => z.id === taskId) || fail('Signature request not found.');
        const r = reqOr404(t.signatureRequestId); const s = r.signers.find((z) => z.profileId === u.id && z.taskId === taskId);
        if (!s) fail('Only the person asked to sign can open the signing page. Agents and CLA staff cannot sign for them.');
        if (r.status !== 'requested' || s.status !== 'requested') return { token: null, status: s.status === 'signed' ? 'signed' : s.status === 'declined' ? 'declined' : 'cancelled' };
        const token = newRoomToken(); s.portalHash = await sha256Hex(token); s.portalExpiresAt = new Date(Date.now() + 2 * 3600000).toISOString(); save(); return { token, status: 'ready' };
      },
      async finishSigningRoom(token, { consent, typedName, initials, method, style, signatureImage, initialsImage, values, userAgent = '' } = {}) {
        hit(token); const f = await find(token); if (f.bad) fail(f.bad === 'signed' ? 'You already signed this document.' : 'This signing link no longer works. Call C.L.A. Title & Escrow.');
        const { r, s } = f; if (!consent) fail('Tick "I agree to use electronic records and signatures" first.');
        const name = str(typedName, 80).trim(); if (name.length < 2) fail('Adopt your signature first.');
        const mine = (r.fields || []).filter((z) => z.signerId === s.profileId); const p = progress(mine, values || {}); if (!p.complete) fail(`${p.left} required fields are still empty.`);
        const png = (v) => typeof v === 'string' && v.startsWith('data:image/png;base64,') && v.length >= 200 && v.length <= 200000;
        if (!png(signatureImage)) fail('Your signature did not come through. Adopt it again.');
        if (mine.some((z) => z.kind === 'initial' && (z.required || (values || {})[z.id])) && !png(initialsImage)) fail('Your initials did not come through. Adopt them again.');
        if (!['typed', 'drawn'].includes(method)) fail('Adopt your signature first.');
        const at = now();
        if (!consentAt(r.dealId, s.profileId)) { const a = agreementOf('e_consent'); arr('agreementAcks').push({ id: nid('ack'), dealId: r.dealId, code: 'e_consent', version: a ? a.version : 1, profileId: s.profileId, roleLabel: s.roleLabel, at }); }
        Object.assign(s, { status: 'signed', signedAt: at, typedName: name, initials: str(initials, 4), method, style: style || null, signatureImage, initialsImage: initialsImage || null,
          fieldValues: Object.fromEntries(mine.filter((z) => (values || {})[z.id]).map((z) => [z.id, z.kind === 'date' ? str((values || {})[z.id], 20) : z.kind === 'text' ? str((values || {})[z.id], MAX_TEXT) : z.kind])), consentAt: consentAt(r.dealId, s.profileId),
          signedVia: f.via === 'email' ? 'email link' : 'portal sign-in', signerIp: '', userAgent: str(userAgent, 300), certificate: `CLA-${r.envelopeId}-${nid('c').slice(-8)}` });
        event(r, prof(s.profileId), 'signed', `${nameOf(s.profileId)} (${s.roleLabel}) signed ${mine.length} field(s) by ${method === 'drawn' ? 'drawing' : 'adopting a typed'} signature`, userAgent);
        const t = d0().tasks.find((z) => z.id === s.taskId); if (t) { t.status = 'done'; t.completedAt = at; t.completedBy = s.profileId; }
        const all = r.signers.every((z) => z.status === 'signed');
        if (all) { r.status = 'signed'; r.completedAt = at; event(r, null, 'completed', 'Every signer has signed'); }
        log(r.dealId, s.profileId, 'signature.signed', 'document', r.docId, `${nameOf(s.profileId)} (${s.roleLabel}) signed ${docName(r.docId)}`);
        notify([r.requestedBy], { kind: 'task', dealId: r.dealId, title: `${nameOf(s.profileId)} signed ${docName(r.docId)}${all ? ' - all signatures in' : ''}`, link: `#/deals/${r.dealId}/documents` }, s.profileId);
        save(); return { ok: true, allSigned: all, status: r.status };
      },
      async declineSigningRoom(token, reason, { userAgent = '' } = {}) {
        hit(token); const f = await find(token); if (f.bad) fail('This signing link no longer works.');
        const { r, s } = f; const why = str(reason, 500).trim(); if (!why) fail('Tell CLA Title why you are not signing, so they can fix it.');
        Object.assign(s, { status: 'declined', declinedAt: now(), declineReason: why }); r.status = 'declined';
        r.signers.forEach((z) => { const t = d0().tasks.find((k) => k.id === z.taskId); if (t && ['todo', 'in_progress', 'blocked'].includes(t.status)) t.status = 'cancelled'; });
        event(r, prof(s.profileId), 'declined', `${nameOf(s.profileId)} declined to sign: ${why}`, userAgent);
        log(r.dealId, s.profileId, 'signature.declined', 'document', r.docId, `${nameOf(s.profileId)} declined to sign ${docName(r.docId)}: ${why}`);
        notify([r.requestedBy], { kind: 'task', dealId: r.dealId, title: `${nameOf(s.profileId)} declined to sign ${docName(r.docId)}: ${why.slice(0, 120)}`, link: `#/deals/${r.dealId}/documents` }, s.profileId);
        save(); return true;
      },
    },
  };
}
