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
// text positions on a finished PDF, in points from the top left (pdftotext -bbox, from poppler-utils)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(tmpdir(), 'mf175-'));
let seq = 0;
async function textItems(bytes) {
  const f = path.join(tmp, 'doc' + (seq++) + '.pdf'); writeFileSync(f, bytes);
  const xml = execFileSync('pdftotext', ['-bbox', f, '-'], { encoding: 'utf8' });
  const out = []; let page = 0;
  for (const m of xml.matchAll(/<page |<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)) {
    if (m[0] === '<page ') { page += 1; continue; }
    const [x0, y0, x1, y1] = m.slice(1, 5).map(Number);
    out.push({ page, str: m[5], x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  return out;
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
