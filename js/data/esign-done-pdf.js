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

// MF-175 (Matt Landsberg, Dec 22 2026): "e-signature should auto stamp the date and time the document was signed", for both the portal's
// signing and the CLA e-sign site. Next to each signature the completed PDF prints when that signer signed, from the server's recorded
// signing time (signedAt), in Eastern time with EST or EDT as it was on that date. The signer cannot type or change it.
const STAMP_OPTS = { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' };
export function signedStamp(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d)) return '';
  try { return d.toLocaleString('en-US', STAMP_OPTS).replace(',', ''); } catch { return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'; }
}
const overlaps = (a, c, pad = 0) => a.x < c.x + c.w + pad && c.x < a.x + a.w + pad && a.y < c.y + c.h + pad && c.y < a.y + a.h + pad;

// ---- MF-175: where the document's own text, lines and pictures are, read from the page's drawing instructions (best effort) ----
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function boxOf(points) {
  const xs = points.map((q) => q[0]); const ys = points.map((q) => q[1]);
  const x = Math.min(...xs); const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function latin1(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }
function streamText(lib, doc, st) {
  const { PDFRawStream, decodePDFRawStream } = lib;
  if (st instanceof PDFRawStream) { try { return latin1(decodePDFRawStream(st).decode()); } catch { return latin1(st.contents); } }
  return '';
}
function contentsOf(lib, doc, node) {
  const { PDFArray } = lib;
  let c = null; try { c = node.Contents(); } catch { c = null; }
  if (!c) return '';
  const list = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  return list.map((st) => streamText(lib, doc, st)).join('\n');
}
// tokens: numbers, names, strings, array marks, and operators
function tokens(src) {
  const out = []; let i = 0; const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch <= ' ') { i += 1; continue; }
    if (ch === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i += 1; continue; }
    if (ch === '(') {
      let depth = 1; let j = i + 1; let s = '';
      while (j < n && depth > 0) { const c = src[j];
        if (c === '\\') { s += 'x'; j += 2; continue; }
        if (c === '(') depth += 1; if (c === ')') { depth -= 1; if (!depth) break; }
        s += c; j += 1; }
      out.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (ch === '<' && src[i + 1] === '<') { out.push({ t: 'op', v: '<<' }); i += 2; continue; }
    if (ch === '>' && src[i + 1] === '>') { out.push({ t: 'op', v: '>>' }); i += 2; continue; }
    if (ch === '<') { const j = src.indexOf('>', i); const hx = src.slice(i + 1, j < 0 ? n : j).replace(/\s+/g, '');
      out.push({ t: 'str', v: 'x'.repeat(Math.ceil(hx.length / 2)) }); i = (j < 0 ? n : j) + 1; continue; }
    if (ch === '[' || ch === ']') { out.push({ t: ch, v: ch }); i += 1; continue; }
    let j = i; while (j < n && !/[\s[\]<>(){}/%]/.test(src[j])) j += 1;
    if (j === i) { i += 1; continue; }
    const w = src.slice(i, j); i = j;
    if (w[0] === '/') out.push({ t: 'name', v: w.slice(1) });
    else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) out.push({ t: 'num', v: parseFloat(w) }); else out.push({ t: 'op', v: w });
  }
  return out;
}
// rectangles in PDF points. depth limits Form XObjects inside Form XObjects.
export function pageInk(lib, doc, page, depth = 0) {
  const out = [];
  try { scanContent(lib, doc, contentsOf(lib, doc, page.node), page.node.Resources(), [1, 0, 0, 1, 0, 0], out, depth, page.getCropBox()); } catch { /* best effort */ }
  return out;
}
function scanContent(lib, doc, src, res, base, out, depth, crop) {
  const toks = tokens(src);
  let ctm = base.slice(); const stack = [];
  let tm = [1, 0, 0, 1, 0, 0]; let tlm = tm; let fontSize = 10; let leading = 0; let hscale = 1; let charSp = 0; let wordSp = 0;
  let path = [];
  let objs = [];
  const nums = () => objs.filter((o) => o.t === 'num').map((o) => o.v);
  const show = (items) => {
    let width = 0; let glyphs = 0;
    for (const it of items) {
      if (typeof it === 'number') { width -= (it / 1000) * fontSize; continue; }
      for (const c of it) { if (c !== ' ') glyphs += 1; width += 0.52 * fontSize + charSp + (c === ' ' ? wordSp : 0); }
    }
    width *= hscale;
    if (glyphs > 0) {
      const m = mul(tm, ctm); const up = fontSize * 0.8; const down = -fontSize * 0.25;
      out.push(boxOf([apply(m, 0, down), apply(m, width, down), apply(m, 0, up), apply(m, width, up)]));
    }
    tm = mul([1, 0, 0, 1, width, 0], tm);
  };
  const newline = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };
  for (const tk of toks) {
    if (tk.t !== 'op') { objs.push(tk); continue; }
    const op = tk.v; const a = nums();
    switch (op) {
      case 'q': stack.push(ctm.slice()); break;
      case 'Q': if (stack.length) ctm = stack.pop(); break;
      case 'cm': if (a.length >= 6) ctm = mul(a.slice(-6), ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
      case 'Tf': if (a.length) fontSize = Math.abs(a[a.length - 1]) || fontSize; break;
      case 'TL': if (a.length) leading = a[a.length - 1]; break;
      case 'Tz': if (a.length) hscale = (a[a.length - 1] || 100) / 100; break;
      case 'Tc': if (a.length) charSp = a[a.length - 1]; break;
      case 'Tw': if (a.length) wordSp = a[a.length - 1]; break;
      case 'Td': if (a.length >= 2) newline(a[a.length - 2], a[a.length - 1]); break;
      case 'TD': if (a.length >= 2) { leading = -a[a.length - 1]; newline(a[a.length - 2], a[a.length - 1]); } break;
      case 'Tm': if (a.length >= 6) { tlm = a.slice(-6); tm = tlm; } break;
      case 'T*': newline(0, -leading); break;
      case 'Tj': case "'": case '"': {
        if (op !== 'Tj') newline(0, -leading);
        if (op === '"' && a.length >= 2) { wordSp = a[a.length - 2]; charSp = a[a.length - 1]; }
        const strs = objs.filter((o) => o.t === 'str'); if (strs.length) show([strs[strs.length - 1].v]);
        break; }
      case 'TJ': { const k = objs.findIndex((o) => o.t === '['); const items = [];
        if (k >= 0) for (let z = k + 1; z < objs.length && objs[z].t !== ']'; z += 1) items.push(objs[z].t === 'num' ? objs[z].v : objs[z].v);
        show(items); break; }
      case 'm': case 'l': if (a.length >= 2) path.push(apply(ctm, a[a.length - 2], a[a.length - 1])); break;
      case 'c': if (a.length >= 6) { for (let z = 6; z >= 2; z -= 2) path.push(apply(ctm, a[a.length - z], a[a.length - z + 1])); } break;
      case 'v': case 'y': if (a.length >= 4) { path.push(apply(ctm, a[a.length - 4], a[a.length - 3])); path.push(apply(ctm, a[a.length - 2], a[a.length - 1])); } break;
      case 're': if (a.length >= 4) { const [x, y, w, h] = a.slice(-4); [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([px, py]) => path.push(apply(ctm, px, py))); } break;
      case 'n': path = []; break;
      case 'S': case 's': case 'f': case 'F': case 'f*': case 'B': case 'B*': case 'b': case 'b*': {
        if (path.length) { const bx = boxOf(path);
          const big = crop && bx.w > crop.width * 0.9 && bx.h > crop.height * 0.9;   // a page-sized fill is a background
          if (!big) out.push({ x: bx.x, y: bx.y, w: Math.max(bx.w, 0.5), h: Math.max(bx.h, 0.5) }); }
        path = []; break; }
      case 'Do': {
        const nm = objs.filter((o) => o.t === 'name').pop();
        let handled = false;
        try {
          const xo = res && nm ? res.lookup(lib.PDFName.of('XObject')).lookup(lib.PDFName.of(nm.v)) : null;
          if (xo && String(xo.dict.get(lib.PDFName.of('Subtype'))) === '/Form' && depth < 3) {
            const mtx = xo.dict.get(lib.PDFName.of('Matrix'));
            const m = mtx ? mtx.asArray().map((v) => v.asNumber()) : [1, 0, 0, 1, 0, 0];
            const sub = xo.dict.get(lib.PDFName.of('Resources')) ? xo.dict.lookup(lib.PDFName.of('Resources')) : res;
            scanContent(lib, doc, streamText(lib, doc, xo), sub, mul(m, ctm), out, depth + 1, crop); handled = true;
          }
        } catch { handled = false; }
        if (!handled) out.push(boxOf([apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)]));
        break; }
      default: break;
    }
    objs = [];
  }
}

// MF-175: where the date-time stamp goes for one signature box. It tries, nearest first: just under the box, just above it, to its right,
// to its left, and a second row just beyond the first row under or above. A place must be on the page, clear of every other box, and clear
// of the document's own text and lines. If no place outside is clear, the stamp goes inside the bottom of the box and the signature moves up
// into the rest of the box.
export function stampSpot(box, lines, size, textW, others, page, ink) {
  const gap = 1.5; const lh = size + 1; const h = lines * lh + 0.5; const w = textW + 1;
  const pw = page.width ?? page.w; const ph = page.height ?? page.h;   // a pdf-lib crop box has width/height
  const onPage = (r) => r.x >= page.x + 2 && r.y >= page.y + 2 && r.x + r.w <= page.x + pw - 2 && r.y + r.h <= page.y + ph - 2;
  const clear = (r) => onPage(r) && !others.some((o) => overlaps(r, o, 1)) && !(ink || []).some((o) => overlaps(r, o, 0.5));
  const rightX = Math.min(box.x, page.x + pw - 2 - w);
  const below1 = box.y - gap - h; const above1 = box.y + box.h + gap;
  const tries = [
    { x: box.x, y: below1, d: 0 }, { x: rightX, y: below1, d: 0 },
    { x: box.x, y: above1, d: 0 }, { x: rightX, y: above1, d: 0 },
    { x: box.x + box.w + 3, y: box.y + (box.h - h) / 2, d: 0 },
    { x: box.x - 3 - w, y: box.y + (box.h - h) / 2, d: 0 },
    { x: box.x, y: below1 - gap - h, d: 1 }, { x: rightX, y: below1 - gap - h, d: 1 },
    { x: box.x, y: above1 + gap + h, d: 1 }, { x: rightX, y: above1 + gap + h, d: 1 },
  ];
  for (const pass of [0, 1]) for (const r of tries) {
    if (r.d !== pass) continue;
    const c = { x: r.x, y: r.y, w, h }; if (clear(c)) return { ...c, inside: false };
  }
  // nowhere clear outside: inside the box, unless that strip has document text and a farther place just under or above the text is clear
  const insideSpot = { x: box.x + 1, y: box.y + 0.5, w: Math.max(1, box.w - 2), h, inside: true };
  const strip = { x: box.x, y: box.y, w, h: Math.min(h, box.h) };
  if (!(ink || []).some((o) => overlaps(strip, o, 0.5))) return insideSpot;
  for (let k = 2; k <= 8; k += 1) {
    for (const y of [below1 - k * (gap + h), above1 + k * (gap + h)]) for (const x of [box.x, rightX]) {
      const c = { x, y, w, h }; if (clear(c)) return { ...c, inside: false };
    }
  }
  return insideSpot;
}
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
  // MF-175: every filled box on each page, so a signature's stamp can avoid the other boxes
  const boxesOn = new Map();
  const rectOf = (p, f) => { const b = p.getCropBox(); const w = Math.max(4, Number(f.w) * b.width); const h = Math.max(4, Number(f.h) * b.height);
    return { x: b.x + Number(f.x) * b.width, y: b.y + b.height - (Number(f.y) + Number(f.h)) * b.height, w, h }; };
  for (const s of d.signers || []) for (const f of s.fields || []) {
    const v = (s.values || {})[f.id]; if (v == null || String(v).trim() === '') continue;
    const p = pageFor(pages, f.page); if (!p) continue;
    if (!boxesOn.has(p)) boxesOn.set(p, []); boxesOn.get(p).push({ f, r: rectOf(p, f) });
  }
  // MF-175: the document's own text and lines, read before anything is drawn, only for pages that carry a signature
  const inkOn = new Map();
  for (const [p] of boxesOn) {
    const needs = (d.signers || []).some((s) => signedStamp(s.signedAt) && (s.fields || []).some((f) => f.kind === 'signature' && String((s.values || {})[f.id] || '').trim() !== '' && pageFor(pages, f.page) === p));
    if (needs) inkOn.set(p, pageInk(lib, doc, p));
  }
  for (const s of d.signers || []) {
    const values = s.values || {};
    const stamp = signedStamp(s.signedAt);
    for (const f of s.fields || []) {
      const v = values[f.id]; if (v == null || String(v).trim() === '') continue;
      const p = pageFor(pages, f.page); if (!p) continue;
      const { x, y, w, h } = rectOf(p, f);
      // MF-175: a signature gets its signer's date and time; find the spot before drawing so the signature can move up if needed
      let spot = null; let size = 6; let lines = [stamp];
      if (f.kind === 'signature' && stamp) {
        const b = p.getCropBox();
        size = Math.max(5, Math.min(6.5, h * 0.2));
        const others = (boxesOn.get(p) || []).filter((z) => z.f !== f).map((z) => z.r);
        spot = stampSpot({ x, y, w, h }, 1, size, font.widthOfTextAtSize(stamp, size), others, b, inkOn.get(p));
        if (spot.inside) {
          // inside a narrow box the stamp goes on two lines: the date, then the time with EST/EDT
          const parts = stamp.split(' '); const two = parts.length >= 4 ? [parts[0], parts.slice(1).join(' ')] : [stamp];
          const fits = (ls, sz) => ls.every((t) => font.widthOfTextAtSize(t, sz) <= w - 2);
          if (!fits(lines, size) && two.length === 2) lines = two;
          while (size > 2.5 && !fits(lines, size)) size -= 0.25;
          spot = { ...spot, h: lines.length * (size + 1) + 0.5 };
        }
      }
      const lift = spot && spot.inside ? Math.min(spot.h, h * 0.6) : 0;   // the strip at the bottom of the box kept for the stamp
      if (f.kind === 'signature' || f.kind === 'initial') {
        const img = await image(f.kind === 'signature' ? s.signatureImage : s.initialsImage);
        if (img) {
          const scale = Math.min(w / img.width, (h - lift) / img.height); const iw = img.width * scale; const ih = img.height * scale;
          p.drawImage(img, { x: x + (w - iw) / 2, y: y + lift + (h - lift - ih) / 2, width: iw, height: ih });
        } else {
          const t = plain(f.kind === 'signature' ? s.typedName || s.name : s.initials || '', 80);
          const tsize = Math.max(5, Math.min((h - lift) * 0.7, 16)); p.drawText(t, { x: x + 2, y: y + lift + (h - lift - tsize) / 2 + 1, size: tsize, font: bold, color: ink, maxWidth: w });
        }
        if (spot) lines.forEach((t, i) => p.drawText(t, { x: spot.x, y: spot.y + 0.8 + (lines.length - 1 - i) * (size + 1), size, font, color: grey }));
      } else {
        let dsize = Math.max(5, Math.min(h * 0.68, 11)); const t = plain(v, 100);
        while (dsize > 5 && font.widthOfTextAtSize(t, dsize) > w - 3) dsize -= 0.5;
        p.drawText(t, { x: x + 2, y: y + (h - dsize) / 2 + 1, size: dsize, font, color: black });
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
