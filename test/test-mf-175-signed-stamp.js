/* MF-175 (Matt Landsberg, Dec 22 2026, tracker row 705): "e-signature should auto stamp the date and time the document was signed", for
 * both the portal's signing and the CLA e-sign site. The completed PDF prints, next to each signature, the date and time that signer
 * signed, from the server's recorded signing time (signedAt), in Eastern time with EST or EDT. Checks the stamp text, where it is placed
 * (clear of the signature, the other boxes and the document's text), several signers, small boxes, existing Date signed boxes, missing
 * signing times, and that the edge function runs the same PDF maker. Fake documents only. */
import { readFileSync } from 'node:fs';
import * as PDFLib from '../js/data/vendor/pdf-lib/pdf-lib.esm.min.js';
import { completedPdf, signedStamp, pageInk, etTime } from '../js/data/esign-done-pdf.js';
import { createPdf } from '../js/data/pdf-mini.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 1. the stamp text: Eastern time, EST in winter and EDT in summer, seconds kept so it matches the certificate's Signed line
ok(signedStamp('2026-12-11T15:53:28.700423+00:00') === '12/11/2026 10:53:28 AM EST', 'winter signing time is Eastern, labelled EST');
ok(signedStamp('2026-07-15T18:05:09Z') === '07/15/2026 2:05:09 PM EDT', 'summer signing time is Eastern, labelled EDT');
ok(signedStamp('2026-12-15T03:00:00Z') === '12/14/2026 10:00:00 PM EST', 'a signing after midnight UTC shows the Eastern date');
ok(signedStamp('2026-11-01T05:30:00Z') === '11/01/2026 1:30:00 AM EDT' && signedStamp('2026-11-01T06:30:00Z') === '11/01/2026 1:30:00 AM EST', 'the hour the clocks go back is labelled EDT before and EST after');
ok(signedStamp(null) === '' && signedStamp('') === '' && signedStamp('not a date') === '', 'no signing time, no stamp');
ok(etTime('2026-12-11T15:53:28Z') === 'Dec 11, 2026, 10:53:28 AM ET', 'the certificate still shows the same signing time');

// 2. a document with text and signature lines
const orig = (() => { const p = createPdf({ title: 'Addendum' });
  p.page(); p.text(72, 720, 'ADDENDUM (FAKE)', { size: 14 });
  for (let i = 0; i < 12; i++) p.text(72, 680 - i * 16, (i + 1) + '. Line of contract text that runs across the page for testing purposes here.', { size: 10 });
  p.page(); p.text(72, 720, 'SIGNATURES', { size: 14 }); p.text(72, 400, 'Buyer: ____________', { size: 10 });
  return p.bytes(); })();
// text positions on a finished PDF, in points from the top left, one item per word (the same words and boxes pdftotext -bbox gives).
// Read in plain Node from the PDF's own page content streams with the vendored pdf-lib (streams inflated by pdf-lib), so the check runs
// the same on GitHub Actions, where poppler-utils (pdftotext) is not installed. Each word is placed with the text and transform matrices
// in effect, sized with the standard font widths, and given the Helvetica ascender (0.718) and descender (0.207) heights.
const { PDFArray, PDFName, PDFRawStream, decodePDFRawStream } = PDFLib;

const m = await PDFLib.PDFDocument.create();
const F = { helvetica: await m.embedFont(PDFLib.StandardFonts.Helvetica), bold: await m.embedFont(PDFLib.StandardFonts.HelveticaBold),
  oblique: await m.embedFont(PDFLib.StandardFonts.HelveticaOblique), courier: await m.embedFont(PDFLib.StandardFonts.Courier) };
const kindOf = (base) => /Courier/.test(base) ? 'courier' : /Bold/.test(base) ? 'bold' : /Oblique|Italic/.test(base) ? 'oblique' : 'helvetica';

const latin1 = (u8) => Buffer.from(u8).toString('latin1');
function streamText(doc, st) {
  if (st instanceof PDFRawStream) { try { return latin1(decodePDFRawStream(st).decode()); } catch { return latin1(st.contents); } }
  return '';
}
function contentsOf(doc, node) {
  let c = null; try { c = node.Contents(); } catch { c = null; }
  if (!c) return '';
  const list = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  return list.map((st) => streamText(doc, st)).join('\n');
}
// tokens keep the raw bytes of strings so text can be decoded
function tokens(src) {
  const out = []; let i = 0; const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch) || ch === '\0') { i += 1; continue; }
    if (ch === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i += 1; continue; }
    if (ch === '(') {
      let depth = 1, j = i + 1; const bytes = [];
      while (j < n && depth > 0) { let c = src[j];
        if (c === '\\') { const d = src[j + 1];
          const esc = { n: 10, r: 13, t: 9, b: 8, f: 12 }[d];
          if (esc != null) { bytes.push(esc); j += 2; continue; }
          if (/[0-7]/.test(d)) { let o = ''; let k = j + 1; while (k < n && o.length < 3 && /[0-7]/.test(src[k])) { o += src[k]; k += 1; } bytes.push(parseInt(o, 8) & 255); j = k; continue; }
          if (d === '\n') { j += 2; continue; } if (d === '\r') { j += src[j + 2] === '\n' ? 3 : 2; continue; }
          bytes.push(d.charCodeAt(0) & 255); j += 2; continue; }
        if (c === '(') depth += 1;
        if (c === ')') { depth -= 1; if (!depth) { j += 1; break; } }
        bytes.push(c.charCodeAt(0) & 255); j += 1; }
      out.push({ t: 'str', v: bytes }); i = j; continue;
    }
    if (ch === '<' && src[i + 1] === '<') { out.push({ t: 'op', v: '<<' }); i += 2; continue; }
    if (ch === '>' && src[i + 1] === '>') { out.push({ t: 'op', v: '>>' }); i += 2; continue; }
    if (ch === '<') { const j = src.indexOf('>', i); let hx = src.slice(i + 1, j < 0 ? n : j).replace(/[^0-9A-Fa-f]/g, ''); if (hx.length % 2) hx += '0';
      const bytes = []; for (let k = 0; k < hx.length; k += 2) bytes.push(parseInt(hx.slice(k, k + 2), 16));
      out.push({ t: 'str', v: bytes }); i = (j < 0 ? n : j) + 1; continue; }
    if (ch === '[' || ch === ']') { out.push({ t: ch, v: ch }); i += 1; continue; }
    let j = src[i] === '/' ? i + 1 : i; while (j < n && !/[\s\0\[\]<>(){}/%]/.test(src[j])) j += 1;
    if (j === i) { i += 1; continue; }
    const w = src.slice(i, j); i = j;
    if (w[0] === '/') out.push({ t: 'name', v: w.slice(1) });
    else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) out.push({ t: 'num', v: parseFloat(w) }); else out.push({ t: 'op', v: w });
  }
  return out;
}
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const WIN = { 0x80: '\u20ac', 0x85: '\u2026', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c', 0x94: '\u201d', 0x96: '\u2013', 0x97: '\u2014' };

async function textItems(bytes) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  const out = [];
  doc.getPages().forEach((page, pi) => {
    const crop = page.getCropBox(); const top = crop.y + crop.height;
    const fonts = {};
    try { const fd = page.node.Resources().lookup(PDFName.of('Font'));
      for (const [k, v] of fd.entries()) { const fo = doc.context.lookup(v); fonts[String(k).slice(1)] = kindOf(String(fo.get(PDFName.of('BaseFont')) || '')); } } catch { /* no fonts listed */ }
    scan(contentsOf(doc, page.node), page.node.Resources(), [1, 0, 0, 1, 0, 0], fonts, 0);
    function scan(src, res, base, fonts, depth) {
      const toks = tokens(src);
      let ctm = base.slice(); const stack = [];
      let tm = [1, 0, 0, 1, 0, 0], tlm = tm, size = 10, leading = 0, hscale = 1, charSp = 0, wordSp = 0, rise = 0, font = 'helvetica';
      let objs = [];
      const nums = () => objs.filter((o) => o.t === 'num').map((o) => o.v);
      const widthOf = (chars) => { let w = 0; for (const c of chars) w += (F[font] || F.helvetica).widthOfTextAtSize(c, size) + charSp + (c === ' ' ? wordSp : 0); return w * hscale; };
      const show = (items) => {
        let pen = 0; let word = null;
        const flush = () => { if (word) { out.push(word); word = null; } };
        for (const it of items) {
          if (typeof it === 'number') { pen -= (it / 1000) * size * hscale; continue; }
          for (const b of it) {
            const c = WIN[b] || String.fromCharCode(b);
            if (/\s/.test(c)) { flush(); pen += widthOf([c]); continue; }
            const M = mul(mul([1, 0, 0, 1, pen, rise], tm), ctm);
            const cw = widthOf([c]);
            const sc = Math.hypot(M[2], M[3]) || 1;
            const x0 = M[4], yb = top - (M[5] - 0.207 * size * sc), yt = top - (M[5] + 0.718 * size * sc);
            if (!word) word = { page: pi + 1, str: c, x: x0, y: yt, x1: x0 + cw, yb };
            else { word.str += c; word.x1 = x0 + cw; }
            pen += cw;
          }
        }
        flush();
        tm = mul([1, 0, 0, 1, pen, 0], tm);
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
          case 'Tf': { const nm = objs.filter((o) => o.t === 'name').pop(); if (nm) font = fonts[nm.v] || 'helvetica'; if (a.length) size = Math.abs(a[a.length - 1]) || size; break; }
          case 'TL': if (a.length) leading = a[a.length - 1]; break;
          case 'Tz': if (a.length) hscale = (a[a.length - 1] || 100) / 100; break;
          case 'Tc': if (a.length) charSp = a[a.length - 1]; break;
          case 'Tw': if (a.length) wordSp = a[a.length - 1]; break;
          case 'Ts': if (a.length) rise = a[a.length - 1]; break;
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
          case 'Do': {
            const nm = objs.filter((o) => o.t === 'name').pop();
            try { const xo = res && nm ? res.lookup(PDFName.of('XObject')).lookup(PDFName.of(nm.v)) : null;
              if (xo && String(xo.dict.get(PDFName.of('Subtype'))) === '/Form' && depth < 3) {
                const mtx = xo.dict.get(PDFName.of('Matrix')); const mm = mtx ? mtx.asArray().map((v) => v.asNumber()) : [1, 0, 0, 1, 0, 0];
                const sub = xo.dict.get(PDFName.of('Resources')) ? xo.dict.lookup(PDFName.of('Resources')) : res;
                const sf = { ...fonts }; try { const fd = sub.lookup(PDFName.of('Font')); for (const [k, v] of fd.entries()) { const fo = doc.context.lookup(v); sf[String(k).slice(1)] = kindOf(String(fo.get(PDFName.of('BaseFont')) || '')); } } catch { /* no fonts listed */ }
                scan(streamText(doc, xo), sub, mul(mm, ctm), sf, depth + 1);
              } } catch { /* no fonts listed */ }
            break; }
          default: break;
        }
        objs = [];
      }
    }
  });
  return out.map((w) => ({ page: w.page, str: w.str, x: w.x, y: w.y, w: w.x1 - w.x, h: w.yb - w.y }));
}
const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
// pdftotext splits a stamp into words; join words on the same line that together read as a stamp
const stampsOf = (items) => { const out = [];
  for (const a of items) { if (!/^\d\d\/\d\d\/\d{4}$/.test(a.str)) continue;
    const line = items.filter((b) => b.page === a.page && Math.abs(b.y - a.y) < 1 && b.x >= a.x - 0.5).sort((p, q) => p.x - q.x).slice(0, 4);
    const str = line.map((b) => b.str).join(' ');
    if (/^\d\d\/\d\d\/\d{4} \d+:\d\d:\d\d [AP]M E[SD]T$/.test(str)) out.push({ page: a.page, str, x: a.x, y: Math.min(...line.map((b) => b.y)), w: Math.max(...line.map((b) => b.x + b.w)) - a.x, h: Math.max(...line.map((b) => b.y + b.h)) - a.y, words: line });
  }
  return out; };

const base = { requestId: 'r1', envelopeId: 'ENV-175', docName: 'Addendum.pdf', fileNumber: 'MD-26-1', property: '1 Main St', requestedByName: 'Pat Processor',
  requestedAt: '2026-12-10T22:00:00Z', completedAt: '2026-12-15T03:00:00Z', docSha256: 'b'.repeat(64) };
const signer = (name, signedAt, fields, values) => ({ name, email: 'x@example.test', role: 'Client-Buyer', signedAt, typedName: name, method: 'typed', fields, values });

// several signers, each with their own time; one signature sits on top of contract text; Date signed boxes keep their own values
const data = { ...base, signers: [
  signer('Bea Buyer', '2026-12-14T23:44:05Z', [{ id: 's1', kind: 'signature', page: 2, x: 0.1, y: 0.47, w: 0.3, h: 0.055 }, { id: 'd1', kind: 'date', page: 2, x: 0.62, y: 0.485, w: 0.18, h: 0.035 }], { s1: 'signature', d1: '12/14/2026' }),
  signer('Sol Seller', '2026-07-15T18:05:09Z', [{ id: 's2', kind: 'signature', page: 1, x: 0.1, y: 0.30, w: 0.3, h: 0.05 }], { s2: 'signature' }),
  signer('Lia Agent', '2026-12-15T03:00:00Z', [{ id: 's3', kind: 'signature', page: 1, x: 0.55, y: 0.62, w: 0.05, h: 0.02 }, { id: 'i3', kind: 'initial', page: 1, x: 0.8, y: 0.9, w: 0.1, h: 0.04 }], { s3: 'signature', i3: 'initial' }),
] };
const out = await completedPdf(PDFLib, orig, data);
const items = await textItems(out);
const stamps = stampsOf(items);
ok(stamps.length === 3, 'each of the 3 signatures gets one stamp (got ' + stamps.length + ')');
for (const t of ['12/14/2026 6:44:05 PM EST', '07/15/2026 2:05:09 PM EDT', '12/14/2026 10:00:00 PM EST']) ok(stamps.some((s) => s.str.trim() === t), 'stamp "' + t + '" is printed');
ok(items.some((t) => t.str.trim() === '12/14/2026'), 'the existing Date signed box still shows its date');
const docText = items.filter((t) => !stamps.some((s) => s.words.includes(t)) && t.page <= 2);
for (const s of stamps) { const over = docText.filter((t) => t.page === s.page && hit(s, t)); ok(over.length === 0, 'stamp "' + s.str.trim() + '" does not cover document text' + over.map((t) => ' ("' + t.str + '")').join('')); }
ok(stamps.every((s) => s.x >= 0 && s.x + s.w <= 612 && s.y >= 0), 'every stamp is on the page');
const certText = items.filter((t) => t.page > 2).map((t) => t.str).join(' ');
ok(/Dec 14, 2026,? 6:44:05 PM ET/.test(certText) && /Jul 15, 2026,? 2:05:09 PM ET/.test(certText), 'the certificate lists the same signing times');

const none = await textItems(await completedPdf(PDFLib, orig, { ...base, signers: [signer('No Time', null, [{ id: 's', kind: 'signature', page: 2, x: 0.1, y: 0.47, w: 0.3, h: 0.055 }], { s: 'signature' })] }));
ok(stampsOf(none).length === 0, 'no recorded signing time, no stamp');
const empty = await textItems(await completedPdf(PDFLib, orig, { ...base, signers: [signer('Empty', '2026-12-14T23:44:05Z', [{ id: 's', kind: 'signature', page: 2, x: 0.1, y: 0.47, w: 0.3, h: 0.055 }], {})] }));
ok(stampsOf(empty).length === 0, 'an empty signature box gets no stamp');

const doc0 = await PDFLib.PDFDocument.load(orig);
const ink = pageInk(PDFLib, doc0, doc0.getPages()[0]);
ok(ink.length >= 12 && ink.some((r) => r.x > 70 && r.x < 74 && r.w > 200), 'the document text lines are found on the page');

const before = Buffer.from(orig).toString('hex'); await completedPdf(PDFLib, orig, data);
ok(Buffer.from(orig).toString('hex') === before, 'the original document bytes are not changed');

ok(read('js/data/esign-done-pdf.js') === read('supabase/functions/esign-room/esign-done-pdf.js'), 'the edge function runs an exact copy of the PDF maker');
ok(!/^import /m.test(read('js/data/esign-done-pdf.js')), 'the PDF maker still imports nothing');
console.log(fail ? fail + ' failed' : 'mf-175 passed');
if (fail) process.exit(1);
