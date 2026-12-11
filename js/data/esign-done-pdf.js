/* ESIGN-DONE (John Coester, Dec 10 2026: "it must work just like DocuSign"; part 3 of 3). The completed PDF, made once every signer has signed:
 *   1. the original document with each signer's signature, initials, dates and text drawn into the boxes they filled, and the request id
 *      printed small at the top of every page (like DocuSign's envelope id);
 *   2. a Certificate of Completion page at the end: the request id, the document, and for each signer their name, email, role, when the
 *      request was sent, first viewed and signed (Eastern time), the IP address the signature came from, how they opened it, and the
 *      e-sign consent they accepted.
 * No imports: the caller passes pdf-lib in (the esign-room edge function uses npm:pdf-lib@1.17.1, the demo and node tests the vendored copy
 * js/data/vendor/pdf-lib). supabase/functions/esign-room/esign-done-pdf.js is an exact copy (test/test-esign-done.js checks it).
 * Box positions are fractions of the page from the top left (the same numbers the signing page uses); page 0 means the last page. */

const ET_OPTS = { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' };
export function etTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso); if (isNaN(d)) return '-';
  try { return d.toLocaleString('en-US', ET_OPTS) + ' ET'; } catch { return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'; }
}
// the standard PDF fonts only know Western characters: anything else becomes '?'
export function plain(s, max = 400) {
  return String(s == null ? '' : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...')
    .replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, '?').slice(0, max);
}
function wrapText(font, text, size, width) {
  const out = []; let line = '';
  for (const word of plain(text, 4000).split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next; else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out;
}
const isPng = (s) => typeof s === 'string' && s.startsWith('data:image/png;base64,');

// the PDF page a box is on (page 0 = last page), or null when the document has no such page
function pageFor(pages, n) { const i = Number(n) === 0 ? pages.length - 1 : Number(n) - 1; return Number.isInteger(i) && i >= 0 && i < pages.length ? pages[i] : null; }

// lib: pdf-lib's exports. pdfBytes: the original document. d: what service_esign_done_data returns.
// Returns the completed PDF's bytes (Uint8Array).
export async function completedPdf(lib, pdfBytes, d) {
  const { PDFDocument, StandardFonts, rgb } = lib;
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.05, 0.09, 0.3); const grey = rgb(0.4, 0.4, 0.4); const black = rgb(0, 0, 0);
  const pages = doc.getPages(); const imgs = new Map();
  const image = async (dataUrl) => { if (!isPng(dataUrl)) return null; if (!imgs.has(dataUrl)) { try { imgs.set(dataUrl, await doc.embedPng(dataUrl)); } catch { imgs.set(dataUrl, null); } } return imgs.get(dataUrl); };
  const envelope = plain(d.envelopeId || d.requestId || '', 80);

  // 1. the request id at the top of every page, then each signer's boxes
  for (const p of pages) {
    const b = p.getCropBox();
    p.drawText(`CLA Title e-sign request ID: ${envelope}`, { x: b.x + 18, y: b.y + b.height - 12, size: 6.5, font, color: grey });
  }
  for (const s of d.signers || []) {
    const values = s.values || {};
    for (const f of s.fields || []) {
      const v = values[f.id]; if (v == null || String(v).trim() === '') continue;
      const p = pageFor(pages, f.page); if (!p) continue;
      const b = p.getCropBox();
      const w = Math.max(4, Number(f.w) * b.width); const h = Math.max(4, Number(f.h) * b.height);
      const x = b.x + Number(f.x) * b.width; const y = b.y + b.height - (Number(f.y) + Number(f.h)) * b.height;
      if (f.kind === 'signature' || f.kind === 'initial') {
        const img = await image(f.kind === 'signature' ? s.signatureImage : s.initialsImage);
        if (img) {
          const scale = Math.min(w / img.width, h / img.height); const iw = img.width * scale; const ih = img.height * scale;
          p.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
        } else {
          const t = plain(f.kind === 'signature' ? s.typedName || s.name : s.initials || '', 80);
          const size = Math.max(5, Math.min(h * 0.7, 16)); p.drawText(t, { x: x + 2, y: y + (h - size) / 2 + 1, size, font: bold, color: ink, maxWidth: w });
        }
      } else {
        let size = Math.max(5, Math.min(h * 0.68, 11)); const t = plain(v, 100);
        while (size > 5 && font.widthOfTextAtSize(t, size) > w - 3) size -= 0.5;
        p.drawText(t, { x: x + 2, y: y + (h - size) / 2 + 1, size, font, color: black });
      }
    }
  }

  // 2. the Certificate of Completion
  const W = 612; const H = 792; const M = 44; const R = W - M;
  let page; let y;
  const newPage = (cont) => {
    page = doc.addPage([W, H]); y = H - M;
    page.drawText('Certificate of Completion' + (cont ? ' (continued)' : ''), { x: M, y: y - 14, size: cont ? 12 : 17, font: bold, color: black });
    page.drawText('C.L.A. Title & Escrow', { x: R - bold.widthOfTextAtSize('C.L.A. Title & Escrow', 9), y: y - 10, size: 9, font: bold, color: grey });
    y -= cont ? 30 : 36;
  };
  const need = (h) => { if (y - h < M + 24) newPage(true); };
  const line = (label, value, { size = 9 } = {}) => {
    const rows = wrapText(font, value || '-', size, R - (M + 150));
    need(rows.length * (size + 3) + 2);
    page.drawText(plain(label, 60), { x: M, y, size, font: bold, color: black });
    rows.forEach((r, i) => page.drawText(r, { x: M + 150, y: y - i * (size + 3), size, font, color: black }));
    y -= rows.length * (size + 3) + 2;
  };
  const heading = (t) => { need(30); y -= 8; page.drawRectangle({ x: M, y: y - 5, width: R - M, height: 17, color: rgb(0.92, 0.93, 0.96) }); page.drawText(plain(t, 90), { x: M + 5, y, size: 10, font: bold, color: black }); y -= 21; };
  const para = (t, size = 8.5) => { for (const r of wrapText(font, t, size, R - M)) { need(size + 3); page.drawText(r, { x: M, y, size, font, color: black }); y -= size + 3; } };

  newPage(false);
  heading('Summary');
  line('Request ID', envelope);
  line('Document', d.docName);
  line('File number', d.fileNumber);
  line('Property', d.property);
  line('Status', 'Completed: every signer has signed');
  line('Sent by', [d.requestedByName, d.requestedByEmail ? `(${d.requestedByEmail})` : ''].filter(Boolean).join(' '));
  line('Sent', etTime(d.requestedAt));
  line('Completed', etTime(d.completedAt));
  line('Signers', String((d.signers || []).length));
  line('Original fingerprint', d.docSha256 ? `SHA-256 ${d.docSha256}` : '-', { size: 8 });

  heading('Signer events');
  for (const s of d.signers || []) {
    const img = await image(s.signatureImage);
    need(150);
    page.drawText(plain(s.name, 80), { x: M, y, size: 10.5, font: bold, color: black }); y -= 13;
    page.drawText(plain(`${s.email || '-'}   |   ${s.role || '-'}`, 120), { x: M, y, size: 8.5, font, color: grey }); y -= 14;
    const top = y;
    if (img) { const scale = Math.min(150 / img.width, 40 / img.height); page.drawImage(img, { x: R - 160, y: top - 42, width: img.width * scale, height: img.height * scale }); }
    page.drawText(plain(`Adopted: ${s.method === 'drawn' ? 'drawn on the device' : 'typed name in a signature style'}`, 80), { x: R - 160, y: top - 52, size: 7.5, font, color: grey });
    const lineSmall = (k, v) => { page.drawText(plain(k, 40), { x: M, y, size: 8.5, font: bold, color: black }); page.drawText(plain(v, 90), { x: M + 90, y, size: 8.5, font, color: black }); y -= 12; };
    lineSmall('Sent', etTime(s.sentAt));
    lineSmall('Viewed', etTime(s.viewedAt));
    lineSmall('Signed', etTime(s.signedAt));
    lineSmall('IP address', s.ip || 'not captured');
    lineSmall('Opened from', s.signedVia || '-');
    lineSmall('Signed as', s.typedName || '-');
    y = Math.min(y, top - 58);
    para(`Agreement: accepted the "${d.consentTitle || 'Consent to Electronic Records and Signatures'}" (version ${d.consentVersion || 1}) on ${etTime(s.consentAt)}.`, 8);
    y -= 10;
  }

  heading(`Electronic record and signature disclosure: ${d.consentTitle || 'Consent to Electronic Records and Signatures'}`);
  para(d.consentText || 'Each signer agreed to use electronic records and signatures before signing.');
  y -= 6;
  para('Each signer opened the document from a link sent only to them (or from their portal sign-in), agreed to the disclosure above, adopted a signature and pressed Finish. C.L.A. Title & Escrow keeps the full signing record.', 8);

  // page numbers on the certificate pages
  const all = doc.getPages(); const first = pages.length;
  for (let i = first; i < all.length; i += 1) all[i].drawText(`Request ID ${envelope}  -  certificate page ${i - first + 1} of ${all.length - first}`, { x: M, y: 24, size: 7, font, color: grey });
  doc.setTitle(plain(`${d.docName || 'Document'} - Completed`, 200));
  doc.setSubject('Completed with CLA Title e-sign');
  doc.setProducer('CLA Title portal');
  return doc.save();
}
