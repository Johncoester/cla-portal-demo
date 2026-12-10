/* ESIGN-1 PDFs (John Coester, Dec 9 2026), built in the browser with pdf-mini.js:
 *   altaPdf         the buyer's or seller's ALTA settlement statement as it stands when staff press "Send for signature"
 *   certificatePdf  the signature certificate: who signed, how they proved who they were, when, from where, and the full signing record.
 *                   It names the signed document's SHA-256 fingerprint, so anyone can check the document was not changed afterwards.
 * Together, the document and its certificate are the signed copy kept in Documents. */
import { createPdf, wrap, jpegFromDataUrl } from './pdf-mini.js?v=202612091200';
import { DOC_KINDS, identityText } from './esign.js?v=202612101730';

const money = (n) => (n == null || n === '' || Number(n) === 0 ? '' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
const ET = (iso) => { if (!iso) return ''; try { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ' ET'; } catch (e) { return String(iso); } };
const dateOnly = (s) => { if (!s) return 'Not set'; const d = new Date(`${String(s).slice(0, 10)}T12:00:00`); return isNaN(d) ? String(s) : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); };
const M = 48; const RIGHT = 612 - M;

// side: 'buyer' | 'seller'. parties: { buyers, sellers, lender } as display text
export function altaPdf({ deal, st, side, parties = {}, refi = false }) {
  const pdf = createPdf({ title: `${deal.fileNumber || 'File'} - ALTA Settlement Statement - ${side === 'buyer' ? (refi ? 'Borrower' : 'Buyer') : 'Seller'}`, subject: 'ALTA Settlement Statement' });
  const B = refi ? 'Borrower' : 'Buyer / Borrower';
  let y = 0;
  const head = (first) => {
    pdf.page(); y = 744;
    pdf.text(M, y, 'CLA Title & Escrow', { size: 9, font: 'F2' }); pdf.text(RIGHT - 120, y, first ? '' : '(continued)', { size: 8 }); y -= 18;
    pdf.text(M, y, `ALTA Settlement Statement - ${side === 'buyer' ? B : 'Seller'}`, { size: 15, font: 'F2' }); y -= 16;
    if (first) {
      const meta = [['File #', deal.fileNumber || ''], ['Property', [deal.street, deal.city, [deal.state, deal.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
        ['Settlement date', dateOnly(deal.closingDate)], [B, parties.buyers || '-'], ...(refi ? [] : [['Seller', parties.sellers || '-']]), ['Lender', deal.lenderName || parties.lender || '-'],
        ['Settlement agent', 'CLA Title & Escrow']];
      meta.forEach(([k, v]) => { pdf.text(M, y, k, { size: 8, font: 'F2' }); pdf.text(M + 92, y, v, { size: 9 }); y -= 12; });
      y -= 6;
    }
    pdf.rect(M, y - 4, RIGHT - M, 16, { fill: 0.92, stroke: false });
    pdf.text(M + 4, y, 'Description', { size: 9, font: 'F2' }); pdf.text(RIGHT - 160, y, 'Debit', { size: 9, font: 'F2' }); pdf.text(RIGHT - 36, y, 'Credit', { size: 9, font: 'F2' }); y -= 18;
  };
  const room = (need) => { if (y - need < 70) head(false); };
  const amounts = (d, c) => { pdf.textRight(RIGHT - 130, y, money(d), { size: 9 }); pdf.textRight(RIGHT - 4, y, money(c), { size: 9 }); };
  head(true);
  const pick = (r) => (side === 'buyer' ? [r.buyerDebit, r.buyerCredit] : [r.sellerDebit, r.sellerCredit]);
  (st.sections || []).forEach((s) => {
    room(30); pdf.text(M, y, s.label, { size: 9, font: 'F2' }); pdf.line(M, y - 3, RIGHT, y - 3, { gray: 0.6 }); y -= 14;
    if (!(s.rows || []).length) { pdf.text(M + 8, y, 'None', { size: 8, font: 'F4', color: [0.4, 0.4, 0.4] }); y -= 12; return; }
    s.rows.forEach((r) => { const lines = wrap(r.description + (r.memo ? ` - ${r.memo}` : ''), 9, RIGHT - M - 230); room(12 * lines.length + 2);
      const [dv, cv] = pick(r); lines.forEach((t, i) => { pdf.text(M + 8, y, t, { size: 9 }); if (i === 0) amounts(dv, cv); y -= 12; }); });
    y -= 4;
  });
  const S = st.subtotals || {}; const D = st.due || {}; const T = st.totals || {};
  room(70); y -= 4; pdf.line(M, y + 11, RIGHT, y + 11, { width: 0.8 });
  const tri = (label, d, c) => { pdf.text(M + 4, y, label, { size: 9, font: 'F2' }); amounts(d, c); y -= 14; };
  if (side === 'buyer') { tri('Subtotals', S.buyerDebit, S.buyerCredit); tri(D.toBuyer > 0 ? `Due to ${B}` : `Due from ${B}`, D.toBuyer || null, D.fromBuyer || null); tri('Totals', T.buyerDebit, T.buyerCredit); }
  else { tri('Subtotals', S.sellerDebit, S.sellerCredit); tri(D.fromSeller > 0 ? 'Due from Seller' : 'Due to Seller', D.toSeller || null, D.fromSeller || null); tri('Totals', T.sellerDebit, T.sellerCredit); }
  room(120); y -= 10;
  wrap(`I have reviewed this settlement statement. It is a true and accurate account of the money I pay and receive in this transaction, and I authorize CLA Title & Escrow to make the payments shown. `
    + 'This statement is signed electronically through the CLA Title portal. The signature certificate saved with it shows who signed, when, and how each signer was identified.', 8.5, RIGHT - M)
    .forEach((t) => { pdf.text(M, y, t, { size: 8.5 }); y -= 11; });
  y -= 24; const who = side === 'buyer' ? (parties.buyers || B) : (parties.sellers || 'Seller');
  pdf.line(M, y, M + 260, y); pdf.line(M + 300, y, RIGHT, y); y -= 11;
  pdf.text(M, y, `${who} (signed electronically)`, { size: 8 }); pdf.text(M + 300, y, 'CLA Title & Escrow, Settlement Agent', { size: 8 });
  return pdf.bytes();
}

export async function certificatePdf(cert) {
  const pdf = createPdf({ title: `Signature certificate - ${cert.docName}`, subject: 'Signature certificate' });
  let y = 0;
  const head = (first) => { pdf.page(); y = 744; pdf.text(M, y, 'CLA Title & Escrow', { size: 9, font: 'F2' }); y -= 20;
    pdf.text(M, y, first ? 'Signature certificate' : 'Signature certificate (continued)', { size: 16, font: 'F2' }); y -= 18; };
  const room = (need) => { if (y - need < 60) head(false); };
  const row = (k, v, { size = 9 } = {}) => { const lines = wrap(v || '-', size, RIGHT - M - 130); room(lines.length * 12);
    pdf.text(M, y, k, { size: 8, font: 'F2' }); lines.forEach((t) => { pdf.text(M + 130, y, t, { size }); y -= 12; }); };
  head(true);
  row('Document', cert.docName); row('Kind', DOC_KINDS[cert.docKind] || 'Document');
  room(24); pdf.text(M, y, 'Document fingerprint', { size: 8, font: 'F2' }); pdf.text(M + 130, y, 'SHA-256', { size: 8 }); y -= 11;
  pdf.text(M + 130, y, String(cert.docSha256 || '').slice(0, 32), { size: 8.5, font: 'F3' }); y -= 11; pdf.text(M + 130, y, String(cert.docSha256 || '').slice(32), { size: 8.5, font: 'F3' }); y -= 14;
  row('File', [cert.fileNumber, cert.property].filter(Boolean).join(' - ')); row('Request id', cert.envelopeId || cert.id);
  row('Sent by', `${cert.requestedByName || ''} on ${ET(cert.requestedAt)}`); row('Status', cert.status === 'signed' ? `Signed by everyone on ${ET(cert.completedAt)}` : cert.status);
  if (cert.docKind === 'alta_buyer' && cert.lenderConfirmed) row('Lender check', "The processor confirmed the lender's closing instructions allow the buyer to e-sign the ALTA.");
  y -= 6;
  room(40); wrap('How each signer was identified: they used their own login to the CLA Title portal and accepted the Consent to Electronic Records and Signatures for this file. '
    + 'They then either had signed in to the portal in the last 30 minutes or entered a one-time code emailed to them (each signer\'s box below says which), typed their full name, and adopted their signature. Every step below is kept in a permanent signing record that cannot be changed or deleted.', 8.5, RIGHT - M)
    .forEach((t) => { pdf.text(M, y, t, { size: 8.5, font: 'F4' }); y -= 11; });
  y -= 8;
  for (const s of cert.evidence || []) {
    room(170); pdf.rect(M, y - 150, RIGHT - M, 160, { stroke: true, width: 0.5 }); const top = y;
    pdf.text(M + 10, y - 4, `${s.name}  (${s.roleLabel || ''})`, { size: 11, font: 'F2' }); y -= 20;
    if (s.image) { try { const j = await jpegFromDataUrl(s.image); if (j) { const h = 42; const w = Math.min(200, (j.w / j.h) * h); pdf.image(j.bytes, j.w, j.h, M + 10, y - h + 4, w, h); } } catch (e) { /* the text below still records the signature */ } }
    pdf.line(M + 10, y - 42, M + 220, y - 42, { gray: 0.5 }); pdf.text(M + 10, y - 52, s.status === 'signed' ? `Signature (${s.method === 'drawn' ? 'drawn' : 'typed'})` : (s.status === 'declined' ? 'Did not sign' : 'Not signed yet'), { size: 7.5 });
    const facts = [['Typed name', s.typedName || '-'], ['Email', s.email || '-'], ['Consent given', ET(s.consentAt) || '-'], ['Identity', identityText(s, ET) || '-'],
      ['Code emailed', ET(s.codeSentAt) || '-'], ['Signed', ET(s.signedAt) || (s.declinedAt ? `Declined ${ET(s.declinedAt)}: ${s.declineReason || ''}` : '-')],
      ['IP address', s.ip || '-'], ['Certificate no.', s.certificate || '-']];
    let fy = top - 24; facts.forEach(([k, v]) => { pdf.text(M + 240, fy, k, { size: 7.5, font: 'F2' }); pdf.text(M + 320, fy, String(v).slice(0, 52), { size: 8 }); fy -= 11; });
    const ua = String(s.userAgent || ''); pdf.text(M + 10, top - 132, `Device: ${ua ? ua.slice(0, 110) : '-'}`, { size: 7 }); if (ua.length > 110) pdf.text(M + 10, top - 141, ua.slice(110, 220), { size: 7 });
    y = top - 168;
  }
  room(40); pdf.text(M, y, 'Signing record', { size: 11, font: 'F2' }); y -= 6; pdf.line(M, y, RIGHT, y, { gray: 0.6 }); y -= 12;
  (cert.events || []).forEach((e) => { const lines = wrap(`${e.who ? `${e.who}: ` : ''}${e.detail || e.event}`, 8, RIGHT - M - 185); room(lines.length * 10 + 2);
    pdf.text(M, y, ET(e.at), { size: 7.5 }); lines.forEach((t, i) => { pdf.text(M + 150, y, t, { size: 8 }); if (i === 0 && e.ip) pdf.textRight(RIGHT, y, e.ip, { size: 7 }); y -= 10; }); y -= 2; });
  y -= 8; room(30);
  wrap('To check the document: compute the SHA-256 of the PDF named above. It must equal the document fingerprint at the top of this certificate. A different value means the file was changed after it was sent for signature.', 7.5, RIGHT - M)
    .forEach((t) => { pdf.text(M, y, t, { size: 7.5, font: 'F4' }); y -= 10; });
  return pdf.bytes();
}
