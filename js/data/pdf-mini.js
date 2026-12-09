/* A small PDF writer (ESIGN-1, Dec 9 2026). Letter pages, the PDF standard fonts (Helvetica for words, Courier for amounts so they line up
 * without measuring), lines, boxes and JPEG pictures (signatures). No outside library: the ALTA statement sent for signature and the signature
 * certificate are built with it in the browser. Characters outside plain Latin are printed as "?". */
const W = 612, H = 792;
const esc = (s) => String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/ /g, ' ')
  .replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1');
const num = (n) => (Math.round(n * 100) / 100).toString();
const FONTS = { F1: 'Helvetica', F2: 'Helvetica-Bold', F3: 'Courier', F4: 'Helvetica-Oblique' };
// rough width of Helvetica text, for wrapping and cutting (average glyph ~0.52 em; capitals and bold a little wider)
export const approxWidth = (s, size, bold = false) => String(s || '').length * size * (bold ? 0.58 : 0.52);
export const courierWidth = (s, size) => String(s || '').length * size * 0.6;

export function wrap(text, size, maxWidth, bold = false) {
  const out = []; String(text || '').split(/\n/).forEach((para) => {
    let line = ''; para.split(/\s+/).filter(Boolean).forEach((w) => { const t = line ? `${line} ${w}` : w;
      if (approxWidth(t, size, bold) <= maxWidth || !line) line = t; else { out.push(line); line = w; } });
    out.push(line); });
  return out;
}

export function createPdf({ title = '', author = 'CLA Title & Escrow', subject = '' } = {}) {
  const pages = []; let cur = null; const images = [];
  const page = () => { cur = { ops: [], imgs: new Set() }; pages.push(cur); return api; };
  const op = (s) => { if (!cur) page(); cur.ops.push(s); };
  const api = {
    W, H, page,
    get pageCount() { return pages.length; },
    text(x, y, s, { size = 10, font = 'F1', color = null } = {}) {
      op(`BT ${color ? `${color.map(num).join(' ')} rg ` : ''}/${font} ${num(size)} Tf ${num(x)} ${num(y)} Td (${esc(s)}) Tj ET${color ? ' 0 0 0 rg' : ''}`); return api; },
    textRight(xRight, y, s, { size = 10, font = 'F3' } = {}) { return api.text(xRight - courierWidth(s, size), y, s, { size, font }); },
    line(x1, y1, x2, y2, { width = 0.5, gray = 0 } = {}) { op(`${num(gray)} G ${num(width)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S 0 G`); return api; },
    rect(x, y, w, h, { fill = null, stroke = true, width = 0.5 } = {}) {
      op(`${fill != null ? `${num(fill)} g ` : ''}${num(width)} w ${num(x)} ${num(y)} ${num(w)} ${num(h)} re ${fill != null && stroke ? 'B' : fill != null ? 'f' : 'S'} 0 g`); return api; },
    // jpeg: Uint8Array of a JPEG file; drawn into the box (x, y, w, h)
    image(jpeg, pxW, pxH, x, y, w, h) {
      if (!cur) page(); let i = images.findIndex((z) => z.bytes === jpeg); if (i < 0) { images.push({ bytes: jpeg, w: pxW, h: pxH }); i = images.length - 1; }
      cur.imgs.add(i); op(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im${i} Do Q`); return api; },
    bytes() {
      if (!pages.length) page();
      const enc = new TextEncoder(); const parts = []; const offsets = []; let pos = 0;
      const push = (u8) => { parts.push(u8); pos += u8.length; };
      const str = (s) => push(enc.encode(s));
      const obj = (n, body) => { offsets[n] = pos; if (typeof body === 'string') str(`${n} 0 obj\n${body}\nendobj\n`); else { str(`${n} 0 obj\n${body.head}\nstream\n`); push(body.data); str('\nendstream\nendobj\n'); } };
      str('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[\x80-\xff]/g, 'x'));
      // 1 catalog, 2 pages, 3 info, 4..7 fonts, then images, then per page: page + content
      const fontBase = 4; const imgBase = fontBase + 4; const pageBase = imgBase + images.length;
      const kids = pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(' ');
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
      const d = new Date(); const pdfDate = `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}${String(d.getUTCSeconds()).padStart(2, '0')}Z`;
      obj(3, `<< /Title (${esc(title)}) /Author (${esc(author)}) /Subject (${esc(subject)}) /Producer (CLA Title portal) /CreationDate (${pdfDate}) >>`);
      Object.values(FONTS).forEach((f, i) => obj(fontBase + i, `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
      images.forEach((im, i) => obj(imgBase + i, { head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>`, data: im.bytes }));
      const fontRes = Object.keys(FONTS).map((k, i) => `/${k} ${fontBase + i} 0 R`).join(' ');
      pages.forEach((p, i) => {
        const content = enc.encode(p.ops.join('\n'));
        const xo = [...p.imgs].map((k) => `/Im${k} ${imgBase + k} 0 R`).join(' ');
        obj(pageBase + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << ${fontRes} >>${xo ? ` /XObject << ${xo} >>` : ''} >> /Contents ${pageBase + i * 2 + 1} 0 R >>`);
        obj(pageBase + i * 2 + 1, { head: `<< /Length ${content.length} >>`, data: content });
      });
      const count = pageBase + pages.length * 2; const xref = pos;
      let x = `xref\n0 ${count}\n0000000000 65535 f \n`; for (let n = 1; n < count; n++) x += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
      str(`${x}trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      const out = new Uint8Array(pos); let o = 0; parts.forEach((u) => { out.set(u, o); o += u.length; }); return out;
    },
  };
  return api;
}

// a PNG/JPEG data URL -> { bytes (JPEG on white), w, h } using a canvas (browser only); null when there is no canvas
export async function jpegFromDataUrl(dataUrl, doc = globalThis.document) {
  if (!dataUrl || !doc || typeof doc.createElement !== 'function' || typeof Image === 'undefined') return null;
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The signature picture could not be read.')); i.src = dataUrl; });
  const c = doc.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
  const url = c.toDataURL('image/jpeg', 0.92); const bin = atob(url.split(',')[1]); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, w: c.width, h: c.height };
}
