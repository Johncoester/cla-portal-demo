/* ESIGN-ROOM (John Coester, Dec 10 2026: "the signing should act just like docusign or any other signing system"; the email link takes the
 * signer straight to where to sign). Checks the shared signing rules (js/data/esign-room.js), the esign-room edge function's decisions
 * (supabase/functions/esign-room/logic.mjs) and the wiring (public #/sign route, Sign task hand-off, vendored PDF.js). The database rules
 * are in test/test-esign-room-sql.sh. No hosted project, no secrets. */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { newRoomToken, isRoomToken, defaultFields, cleanField, progress, checkFinish, initialsOf, pageOf, roomLink } from '../js/data/esign-room.js';
import { handleRoom, checkBody, corsFor } from '../supabase/functions/esign-room/logic.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// the link
const t = newRoomToken(); ok(isRoomToken(t) && t.length === 43, 'a link token is 43 url-safe characters (32 random bytes)');
ok(newRoomToken() !== t, 'every link is different');
ok(!isRoomToken('abc') && !isRoomToken(t + 'x') && !isRoomToken(t.slice(0, 42) + '/'), 'short, long or odd tokens are refused before any lookup');
ok(roomLink('https://testportal.clatitle.com/', t) === `https://testportal.clatitle.com/#/sign/${t}`, 'the link is https://testportal.clatitle.com/#/sign/<token>');

// boxes
const d = defaultFields(['a', 'b']).map((f, i) => ({ ...f, id: `f${i}` }));
ok(d.length === 4 && d.every((f) => f.page === 0), 'no boxes placed: each signer gets a signature and a date box on the last page');
ok(d[0].y < d[2].y && d[0].signerId === 'a' && d[2].signerId === 'b', 'two signers get their own rows');
ok(pageOf({ page: 0 }, 5) === 5 && pageOf({ page: 2 }, 5) === 2, 'page 0 means the last page');
ok(cleanField({ kind: 'signature', page: 1, x: 0.95, y: 0.99 }, 3).x <= 0.7, 'a box dragged off the page edge is pulled back onto the page');
ok(cleanField({ kind: 'stamp', page: 1, x: 0, y: 0 }, 3) === null && cleanField({ kind: 'date', page: 9, x: 0, y: 0 }, 3) === null, 'an unknown box or a page past the end is dropped');

// Start / Next / Finish
const mine = [{ id: 's', kind: 'signature', page: 2, x: 0.1, y: 0.4, required: true }, { id: 'i', kind: 'initial', page: 1, x: 0.7, y: 0.9, required: true }, { id: 'd', kind: 'date', page: 2, x: 0.6, y: 0.41, required: true }];
ok(progress(mine, {}).next.id === 'i', 'Start goes to the first box in reading order (page 1 initials)');
ok(progress(mine, { i: 1 }, 'i').next.id === 's', 'Next goes on to the signature');
ok(progress(mine, { i: 1, s: 1, d: '12/10/2026' }).complete, 'every required box done: Finish is ready');
const png = 'data:image/png;base64,' + 'A'.repeat(300);
const base = { fields: mine, values: { i: 1, s: 1, d: 'x' }, typedName: 'Sam Seller', initials: 'SS', signatureImage: png, initialsImage: png, consent: true };
ok(checkFinish(base) === '', 'a complete signing passes');
ok(/agree/.test(checkFinish({ ...base, consent: false })), 'no consent: Finish explains what to tick');
ok(/still empty/.test(checkFinish({ ...base, values: { i: 1 } })), 'an empty box: Finish says how many are left');
ok(/initials/.test(checkFinish({ ...base, initialsImage: null })), 'initials boxes need adopted initials');
ok(initialsOf('Sam  q seller') === 'SQS', 'initials are filled in from the name');

// edge function
const hits = new Map(); const calls = [];
const deps = { sha256: async (s) => createHash('sha256').update(s).digest('hex'), gate: async (k) => { hits.set(k, (hits.get(k) || 0) + 1); return hits.get(k) <= 60; },
  open: async (tok) => { calls.push(['open', tok]); return { status: 'ready' }; }, doc: async (tok) => (tok === t ? 'deal/1/a.pdf' : null),
  signedUrl: async (p, s) => `https://x/sign/${p}?e=${s}`, finish: async () => { const e = new Error('Some required fields are still empty. Press Next to go to them.'); e.code = 'P0001'; throw e; },
  decline: async () => { const e = new Error('permission denied for table secret'); e.code = '42501'; throw e; } };
const req = (body, origin = 'https://testportal.clatitle.com', ip = '198.51.100.1') => new Request('https://fn/esign-room', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) });
const call = async (...a) => { const r = await handleRoom(req(...a), deps); return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin') }; };
let r = await call({ action: 'open', token: t });
ok(r.status === 200 && r.body.view.status === 'ready' && r.cors === 'https://testportal.clatitle.com', 'open works from the TEST portal');
r = await call({ action: 'open', token: t }, 'https://evil.example');
ok(r.status === 403, 'another website cannot call it');
r = await call({ action: 'open', token: 'short' });
ok(r.status === 400 && calls.length === 1, 'a malformed token never reaches the database');
r = await call({ action: 'pdf', token: t });
ok(r.status === 200 && /e=60$/.test(r.body.url), 'the document comes as a 60-second download link');
r = await call({ action: 'pdf', token: newRoomToken() });
ok(r.status === 404 && !r.body.url, 'a link that does not match gets no document');
r = await call({ action: 'finish', token: t, payload: { consent: true } });
ok(r.status === 400 && /still empty/.test(r.body.error), 'a plain database message reaches the signer');
r = await call({ action: 'decline', token: t, reason: 'x' });
ok(r.status === 400 && !/permission|table/.test(r.body.error), 'a technical error is never shown to the signer');
for (let i = 0; i < 70; i++) await call({ action: 'open', token: t }, 'https://testportal.clatitle.com', '203.0.113.50');
r = await call({ action: 'open', token: newRoomToken() }, 'https://testportal.clatitle.com', '203.0.113.50');
ok(r.status === 429, 'one address trying over and over is slowed down');
ok(checkBody({ action: 'finish', token: t, payload: { values: { a: 'x'.repeat(99) }, signatureImage: 'y'.repeat(300000) } }).payload.signatureImage.length === 200001, 'oversized input is cut before it reaches the database');
ok(corsFor('https://johncoester.github.io').allow, 'the Pages address is allowed too');

// wiring
const app = read('js/app.js');
ok(/const PUBLIC = new Set\([^)]*'sign'/.test(app) && /seg\[0\] === 'sign'/.test(app), '#/sign/<token> opens without a portal sign-in');
ok(/if \(p === 'sign'\) return true;/.test(read('js/data/locked-links.js')), 'the route guard lets the signing link through');
ok(/signingRoomTokenForTask/.test(read('js/pages/esign-sign.js')) && /location\.replace\(`#\/sign\//.test(read('js/pages/esign-sign.js')), 'a signer opening their Sign task goes straight to the signing page');
const sb = read('js/data/supabase-esign.js');
ok(/functions\/v1\/esign-room/.test(sb) && !/service_role|SERVICE_ROLE/.test(sb), 'the live site calls the esign-room function with the publishable key only');
const mig = read('supabase/migrations/20261210220000_esign_room.sql');
ok(/#\/sign\/' \|\| tok/.test(mig) && !/6-digit/.test(mig.split('trg_esign_room_email')[1] || ''), 'the email carries the signing link and no code');
ok(/revoke all on function public\.service_esign_room_gate[\s\S]*from public, anon, authenticated/.test(mig), 'the signing functions are service-role only');
ok(existsSync(new URL('../supabase/rollbacks/20261210220000_esign_room.sql', import.meta.url)), 'the database file has a rollback');
const vendor = JSON.parse(read('js/data/vendor/pdfjs/VENDOR.json'));
const sha = (p) => createHash('sha256').update(readFileSync(new URL('../' + p, import.meta.url))).digest('hex');
ok(vendor.version === '4.10.38' && sha('js/data/vendor/pdfjs/pdf.min.mjs') === '44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72', 'PDF.js is the recorded, unchanged copy');
ok(!/pdfjs|esign-room/.test(read('index.html')), 'the signing page code and PDF.js load only on the signing page (not at portal start)');

console.log(fail ? `${fail} failed` : 'esign room passed');
if (fail) process.exit(1);
