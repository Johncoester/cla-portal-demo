/* ESIGN-ROOM-2 (John Coester, Dec 10 2026: "the signing should act just like docusign"): staff drag Sign here, Initial here, Date signed and
 * Text boxes onto any page for each signer before sending; each signer has a color while placing. Checks the placement rules
 * (js/data/esign-room.js), the demo data flow for every role that signs (Client-Buyer, Client-Seller, Buyer Agent, Listing Agent), the
 * Text box on the signing page, and the wiring. The database rules are in test/test-esign-room-fields-sql.sh. Fake orders only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { bytesToDataUrl } from '../js/data/esign.js';
import { createPdf } from '../js/data/pdf-mini.js';
import { cleanField, checkPlacement, signerColor, SIGNER_COLORS, pageIn, checkFinish, FIELD_KINDS, MAX_FIELDS } from '../js/data/esign-room.js';
import { prepareShell } from '../js/pages/esign-prepare.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ` (got: ${e.message})`)); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const PNG = 'data:image/png;base64,' + 'A'.repeat(400);

// rules
ok(FIELD_KINDS.text === 'Text' && FIELD_KINDS.signature === 'Sign here', 'four kinds of box: Sign here, Initial here, Date signed, Text');
const t = cleanField({ kind: 'text', page: 2, x: 0.1, y: 0.1, label: '  Purchase price  '.padEnd(90, 'x'), signerId: 'a' }, 3);
ok(t.label.startsWith('Purchase price') && t.label.length === 60, 'a Text box keeps a label of at most 60 characters');
ok(!('label' in cleanField({ kind: 'signature', page: 1, x: 0, y: 0, label: 'x' }, 3)), 'only Text boxes carry a label');
const two = [{ profileId: 'a', name: 'Ann Buyer' }, { profileId: 'b', name: 'Bob Agent' }];
ok(checkPlacement([], two) === '', 'no boxes placed is fine (each signer gets the default boxes)');
ok(/Bob Agent/.test(checkPlacement([{ signerId: 'a', kind: 'signature' }, { signerId: 'b', kind: 'date' }], two)), 'every signer needs a Sign here box, and the message names who');
ok(/no longer signing/.test(checkPlacement([{ signerId: 'a', kind: 'signature' }, { signerId: 'b', kind: 'signature' }, { signerId: 'z', kind: 'date' }], two)), 'a box for someone not signing is caught');
ok(/at most 60/.test(checkPlacement(Array.from({ length: MAX_FIELDS + 1 }, () => ({ signerId: 'a', kind: 'signature' })), two)), 'at most 60 boxes');
ok(signerColor(0)[0] !== signerColor(1)[0] && signerColor(SIGNER_COLORS.length)[0] === signerColor(0)[0], 'each signer gets their own color (the colors repeat after six)');
ok(pageIn({ page: 9 }, 3) === 3 && pageIn({ page: 0 }, 3) === 3 && pageIn({ page: 2 }, 3) === 2, 'a box past the last page moves to the last page');
const opt = [{ id: 'i', kind: 'initial', required: false }, { id: 's', kind: 'signature', required: true }];
ok(checkFinish({ fields: opt, values: { s: 1 }, typedName: 'Ann', signatureImage: PNG, consent: true }) === '', 'optional initials left empty do not stop Finish');

// the prepare screen
const shell = toText(prepareShell({ name: 'Addendum.pdf' }, [{ profileId: 'a', name: 'Ann Buyer', roleLabel: 'Client-Buyer' }, { profileId: 'b', name: 'Bob Agent', roleLabel: 'Buyer Agent' }]));
ok(/data-esp-signer="a"/.test(shell) && /data-esp-signer="b"/.test(shell) && /--esp-fill:#fff3b0/.test(shell) && /--esp-fill:#d6e8ff/.test(shell), 'the prepare screen lists each signer with their color');
ok(['signature', 'initial', 'date', 'text'].every((k) => shell.includes(`data-esp-kind="${k}"`)), 'the prepare screen offers all four boxes');
ok(/Drag a field onto the page, or tap a field and then tap the page/.test(shell), 'it says how to place a box (drag, or tap then tap on a phone)');

// demo data: one PDF, every role that signs
const pdf = (() => { const p = createPdf({ title: 'Addendum' }); p.page(); p.text(72, 720, 'Page one', { size: 12 }); p.page(); p.text(72, 720, 'Page two', { size: 12 }); return p.bytes ? p.bytes() : p.build(); })();
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const doc = await api.addDocument('deal-1', { name: 'Addendum (FAKE).pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'all' });
const cands = await api.listSignatureCandidates(doc.id);
const roles = Object.fromEntries(cands.filter((p) => p.canSee && p.hasEmail).map((p) => [p.roleLabel, p.profileId]));
const want = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent'].filter((r) => roles[r]);
ok(want.length === 4, `the demo file has a signer for every role that signs (${Object.keys(roles).join(', ')})`);
const ids = want.map((r) => roles[r]);
const sha = 'a'.repeat(64);
await refused(api.requestSignature(doc.id, { signerIds: ids, docSha256: sha, fields: [{ signerId: ids[0], kind: 'signature', page: 1, x: 0.1, y: 0.8 }] }), /Sign here box for/, 'sending with a signer who has no Sign here box is refused');
const fields = ids.flatMap((id, i) => [{ signerId: id, kind: 'signature', page: 2, x: 0.08, y: 0.5 + i * 0.1 }, { signerId: id, kind: 'date', page: 2, x: 0.6, y: 0.51 + i * 0.1 }]);
fields.push({ signerId: ids[0], kind: 'text', page: 1, x: 0.1, y: 0.2, label: 'Buyer phone' }, { signerId: ids[0], kind: 'initial', page: 1, x: 0.8, y: 0.9, required: false });
const r = await api.requestSignature(doc.id, { signerIds: ids, docSha256: sha, fields });
ok(r && r.id, 'staff send with placed boxes');
const box = (await api.listOutbox()).filter((o) => o.templateKey === 'esign_request' || o.kind === 'esign_request');
const tokenFor = (pid) => { const o = box.find((z) => z.toProfileId === pid); const m = o && /#\/sign\/([A-Za-z0-9_-]{43})/.exec(o.body); return m && m[1]; };
for (const [i, id] of ids.entries()) {
  const tok = tokenFor(id); const v = await api.openSigningRoom(tok);
  const kinds = v.fields.map((f) => f.kind).sort().join(',');
  ok(v.status === 'ready' && kinds === (i === 0 ? 'date,initial,signature,text' : 'date,signature'), `${want[i]} opens the link and sees only their own placed boxes (${kinds})`);
  const values = Object.fromEntries(v.fields.filter((f) => f.required).map((f) => [f.id, f.kind === 'date' ? '12/10/2026' : f.kind === 'text' ? '301-555-0100' : f.kind]));
  if (i === 0) await refused(api.finishSigningRoom(tok, { consent: true, typedName: 'Signer', method: 'typed', signatureImage: PNG, values: Object.fromEntries(Object.entries(values).filter(([k]) => v.fields.find((f) => f.id === k).kind !== 'text')) }), /still empty/, 'the buyer cannot finish with the Text box empty');
  const out = await api.finishSigningRoom(tok, { consent: true, typedName: 'Signer', method: 'typed', signatureImage: PNG, values });
  ok(out && (i < ids.length - 1 ? out.allSigned === false : out.allSigned === true), `${want[i]} finishes${i === ids.length - 1 ? ' and everyone has signed' : ''}`);
}

// wiring
const ui = read('js/pages/esign-ui.js');
ok(/Next: place fields/.test(ui) && /import\('\.\/esign-prepare\.js\?v=\d+'\)/.test(ui) && /fields \}\);/.test(ui), 'Send for signature goes through the place-fields step and sends the boxes');
ok(!/enter a code emailed/.test(ui), 'the send window no longer says signers enter an emailed code');
const live = read('js/data/supabase-esign.js');
ok(/sb\.rpc\('esign_request_fields'/.test(live) && /list\.length \?/.test(live), 'the live site sends the boxes with the request in one call (no boxes: the old call)');
const prep = read('js/pages/esign-prepare.js');
ok(!/fetch\(|sb\.rpc|supabase/.test(prep), 'the prepare screen itself makes no database calls (the PDF is the one already read for the fingerprint)');
const mig = read('supabase/migrations/20261211000000_esign_room_fields.sql');
ok(/revoke all on function public\.esign_request_fields[^;]*from public, anon/.test(mig) && /grant execute on function public\.esign_request_fields[^;]*to authenticated/.test(mig), 'only signed-in staff can call esign_request_fields (the request rules still decide who)');
ok(/elsif fld ->> 'kind' = 'text' then v := left\(btrim\(v\), 100\)/.test(mig), 'Finish keeps up to 100 characters from a Text box');
ok(/slice\(0, 100\)/.test(read('supabase/functions/esign-room/logic.mjs')), 'the edge function passes Text box words up to 100 characters');

console.log(fail ? `${fail} failed` : 'esign room fields passed');
if (fail) process.exit(1);
