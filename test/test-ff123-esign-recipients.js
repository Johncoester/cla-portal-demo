/* FF-123 (Francis Santos, emails "Send for signature functionality" Mon Dec 14 2026 3:08 PM ET and her answers 3:42 PM ET):
 *  A. placing a Signature / Initials / Date / Text field opens a popup that picks who it is for, from the Order Contacts (buyers / borrowers,
 *     sellers, spouses, agents, lenders; with or without a portal login), with role tags and search; several recipients per document.
 *  B. + Add Recipient: a name and email for someone not on the order; everyone signs from their own emailed link, no portal account needed.
 *  1. everyone signs at once (default) or one after another with "Set signing order".
 *  2. "Save to Order Contacts" adds the typed-in person to the order's contacts; otherwise used for this document only.
 *  3. the completed copy with the Certificate of Completion is saved to Documents (unchanged).
 * Rules (js/data/esign-recipients.js), the popup, the demo data flow, the signing page's Waiting card, and the wiring. The database rules are
 * in test/test-ff123-esign-recipients-sql.sh. Fake orders, fake people and fake addresses only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { bytesToDataUrl } from '../js/data/esign.js';
import { createPdf } from '../js/data/pdf-mini.js';
import { PICK_TABS, pickTitle, filterRecipients, cannotPick, fromContact, checkManual, manualRecipient, splitName, moveRecipient, usedRecipients, checkRecipients, sendRecipients, MAX_RECIPIENTS } from '../js/data/esign-recipients.js';
import { pickerHtml, pickList, prepareShell } from '../js/pages/esign-prepare.js';
import { roomMessage } from '../js/pages/esign-room.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ' (got: ' + e.message + ')')); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const PNG = 'data:image/png;base64,' + 'A'.repeat(400);

// rules
const book = [{ key: 'p:b', name: 'Ben Buyer', roleLabel: 'Buyer', login: true, email: 'ben@example.test', hasEmail: true, canSee: true },
  { key: 's:x', name: 'Bo Buyer', roleLabel: 'Buyer Spouse', login: false, email: 'bo@example.test', hasEmail: true, canSee: true },
  { key: 'c:l', name: 'Linda Lender', roleLabel: 'Lender', login: false, email: 'Linda@Example.test', hasEmail: true, canSee: true },
  { key: 'c:n', name: 'Nora Nomail', roleLabel: 'Seller', login: false, email: '', hasEmail: false, canSee: true },
  { key: 'p:h', name: 'Hal Hidden', roleLabel: 'Seller', login: true, email: 'hal@example.test', hasEmail: true, canSee: false }];
ok(PICK_TABS.map((t) => t[1]).join('/') === 'Signature/Initials/Date/Text', 'A: the popup tabs are Signature / Initials / Date / Text');
ok(pickTitle('signature') === 'Add Signature Line for' && pickTitle('initial') === 'Add Initials for' && pickTitle('date') === 'Add Date for' && pickTitle('text') === 'Add Text for', 'A: "Add Signature Line for" (and Initials, Date, Text)');
ok(filterRecipients(book, 'lend').map((r) => r.name).join() === 'Linda Lender' && filterRecipients(book, 'spouse').map((r) => r.name).join() === 'Bo Buyer' && filterRecipients(book, 'BUYER').length === 2, 'A: search by name or role tag');
ok(cannotPick(book[3]) === 'no email address' && cannotPick(book[4]) === 'cannot see this document' && cannotPick(book[2]) === '', 'A: a contact with no email, or a login who cannot see the document, cannot be picked');
ok(fromContact(book[2]).email === 'linda@example.test' && fromContact(book[2]).profileId === 'c:l' && fromContact(book[2]).login === false, 'A: a picked contact keeps its key and lower-case email');
ok(checkManual({ name: 'M', email: 'm@example.test' }) !== '' && checkManual({ name: 'Max Manual', email: 'nope' }) !== '' && checkManual({ name: 'Max Manual', email: 'max@example.test' }) === '', 'B: + Add Recipient needs a name and a valid email');
ok(/already a recipient/.test(checkManual({ name: 'Linda Again', email: 'LINDA@example.test' }, [fromContact(book[2])])), 'B: the same email twice is caught');
ok(/at most 20/.test(checkManual({ name: 'One More', email: 'more@example.test' }, Array.from({ length: MAX_RECIPIENTS }, (_, i) => ({ email: i + '@example.test' })))), 'B: at most 20 recipients');
const man = manualRecipient({ name: '  Max   Manual ', email: 'Max@Example.test' }, 1);
ok(man.profileId === 'm1' && man.key === '' && man.name === 'Max Manual' && man.email === 'max@example.test' && man.manual, 'B: a typed-in recipient is for this document only (no key)');
ok(splitName('Sal  Q Saved').firstName === 'Sal' && splitName('Sal  Q Saved').lastName === 'Q Saved', '2: Save to Order Contacts splits the name for the contact');
const three = [fromContact(book[0]), fromContact(book[2]), man];
ok(moveRecipient(three, 'm1', -1).map((r) => r.profileId).join() === 'p:b,m1,c:l' && moveRecipient(three, 'p:b', -1).map((r) => r.profileId).join() === 'p:b,c:l,m1', '1: up / down changes the signing order');
const fields = [{ signerId: 'p:b', kind: 'signature' }, { signerId: 'c:l', kind: 'signature' }, { signerId: 'm1', kind: 'signature' }];
ok(JSON.stringify(sendRecipients(three, fields, false)) === JSON.stringify([{ ref: 'p:b', key: 'p:b' }, { ref: 'c:l', key: 'c:l' }, { ref: 'm1', key: '', name: 'Max Manual', email: 'max@example.test' }]), '1: everyone at once: no order is sent');
ok(sendRecipients(three, fields, true).map((r) => r.order).join() === '1,2,3', '1: with a signing order each recipient gets their place');
ok(usedRecipients(three, fields.slice(0, 2)).length === 2 && usedRecipients(three, []).length === 3, 'a recipient whose boxes were all removed is not sent (no boxes at all: everyone gets the default boxes)');
ok(/Place a Sign here field/.test(checkRecipients([], [])) && checkRecipients(three, fields) === '', 'Send needs at least one recipient');

// the popup and the sidebar
const pop = toText(pickerHtml({ kind: 'signature', onDoc: [fromContact(book[0])], contacts: book, allowManual: true, canSave: true }));
ok(['data-esp-tab="signature"', 'data-esp-tab="initial"', 'data-esp-tab="date"', 'data-esp-tab="text"'].every((s) => pop.includes(s)) && /Add Signature Line for/.test(pop), 'A: the popup: tabs and "Add Signature Line for"');
ok(/placeholder="Search contacts..."/.test(pop) && /Order Contacts/.test(pop) && /On this document/.test(pop), 'A: the popup: Search contacts..., the Order Contacts and who is already on this document');
ok(/\+ Add Recipient/.test(pop) && /data-esp-pick-ok>Add</.test(pop) && /data-esp-pick-cancel>Cancel</.test(pop), 'A/B: + Add Recipient, Add and Cancel');
ok(/Save to Order Contacts/.test(pop) && /used for this document only/.test(pop), '2: the Save to Order Contacts checkbox, otherwise for this document only');
ok(/Buyer Spouse/.test(pop) && /Lender/.test(pop) && (pop.match(/data-esp-tag/g) || []).length === 5, 'A: every name has its role tag');
ok(/value="c:n" disabled/.test(pop) && /no email address/.test(pop) && /value="p:h" disabled/.test(pop), 'A: a contact who cannot get a link is shown but cannot be picked, with the reason');
ok((pop.match(/value="p:b"/g) || []).length === 1, 'someone already on the document is listed once');
ok(!/Add Recipient/.test(toText(pickerHtml({ kind: 'signature', contacts: book, allowManual: false }))), 'an ALTA offers no typed-in recipients');
ok(/No contact matches/.test(toText(pickList([], book, 'zzz'))), 'search with no match says so');
const side = toText(prepareShell({ name: 'Addendum.pdf' }, three, { contacts: book, signingOrder: true }));
ok(/data-esp-order checked/.test(side) && /Set signing order/.test(side) && /data-esp-up="c:l"/.test(side) && /data-esp-ord>3</.test(side), '1: the sidebar has Set signing order, the numbers and up / down');
ok(/signs by email link, no portal account/.test(side) && /data-esp-for/.test(side), 'the sidebar marks who signs without a portal account; a selected field can change recipient');
ok(/data-esp-signer="a"/.test(toText(prepareShell({ name: 'A.pdf' }, [{ profileId: 'a', name: 'Ann', roleLabel: 'Client-Buyer' }]))) && !/Set signing order/.test(toText(prepareShell({ name: 'A.pdf' }, [{ profileId: 'a', name: 'Ann' }]))), 'without contacts the prepare screen is as before');

// the signing page: waiting for the signers before
const wait = toText(roomMessage({ status: 'waiting', docName: 'Payoff (FAKE).pdf', waitingFor: ['Linda Lender'] }));
ok(/data-esr-state="waiting"/.test(wait) && /not your turn/.test(wait) && /Linda Lender/.test(wait) && /email you when it is your turn/.test(wait), '1: a signer whose turn has not come sees who they are waiting for');

// demo data: the lender (no login), the buyer (login), a typed-in person
const pdf = (() => { const p = createPdf({ title: 'Addendum' }); p.page(); p.text(72, 720, 'Page one', { size: 12 }); return p.bytes ? p.bytes() : p.build(); })();
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const mkDoc = (n) => api.addDocument('deal-1', { name: n, mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'all' });
const doc = await mkDoc('Addendum (FAKE).pdf');
const list = await api.listSignatureRecipients(doc.id);
const lender = list.find((r) => r.roleLabel === 'Lender' && !r.login); const buyer = list.find((r) => r.roleLabel === 'Buyer' && r.login);
ok(lender && buyer && list.every((r) => r.key && r.roleLabel), 'A: the demo order lists the buyer (login) and the lender (no login), each with a role tag');
const sha = 'a'.repeat(64);
const box = (ref, y) => ({ signerId: ref, kind: 'signature', page: 1, x: 0.1, y, w: 0.3, h: 0.05 });
const recs = [{ ref: buyer.key, key: buyer.key }, { ref: lender.key, key: lender.key }, { ref: 'm1', key: '', name: 'Max Manual', email: 'max.manual@example.test' }];
await refused(api.requestSignature(doc.id, { recipients: recs, docSha256: sha, fields: [box(buyer.key, 0.1), box(lender.key, 0.3)] }), /Sign here box for Max Manual/, 'every recipient needs a Sign here box');
await refused(api.requestSignature(doc.id, { recipients: [...recs.slice(0, 2), { ref: 'm2', key: '', name: 'Lin Twice', email: lender.email }], docSha256: sha, fields: [] }), /twice/, 'the same email twice is refused');
const r1 = await api.requestSignature(doc.id, { recipients: recs, docSha256: sha, fields: [box(buyer.key, 0.1), box(lender.key, 0.3), { signerId: lender.key, kind: 'date', page: 1, x: 0.5, y: 0.3, w: 0.18, h: 0.035 }, box('m1', 0.6)] });
ok(r1.signers.length === 3 && r1.signers.filter((s) => s.guest).length === 2 && r1.signers.filter((s) => s.taskId).length === 1, 'B: the buyer gets a Sign task; the lender and the typed-in person sign without one');
const out = () => api.listOutbox();
const tokFrom = (o) => { const m = o && /#\/sign\/([A-Za-z0-9_-]{43})/.exec(o.body); return m && m[1]; };
const tokOf = async (email, re = /./) => tokFrom((await out()).filter((z) => z.templateKey === 'esign_request' && z.toEmail === email && re.test(z.body)).pop());
const buyerMail = (await out()).find((z) => z.templateKey === 'esign_request' && z.toProfileId === buyer.key.slice(2));
const tB = tokFrom(buyerMail); const tL = await tokOf(lender.email); const tM = await tokOf('max.manual@example.test');
ok(tB && tL && tM && new Set([tB, tL, tM]).size === 3, '1: everyone at once: all three get their own link now');
ok((await out()).filter((z) => z.templateKey === 'esign_request' && !z.toProfileId && /You do not need a portal account/.test(z.body)).length === 2, 'B: the no-login signers are told no portal account is needed');
const vL = await api.openSigningRoom(tL);
ok(vL.status === 'ready' && vL.guest === true && vL.signer.name === lender.name && vL.fields.map((f) => f.kind).sort().join() === 'date,signature', 'B: the lender\'s link opens with only the lender\'s boxes');
ok((await api.openSigningRoom(tM)).fields.length === 1, 'B: the typed-in recipient sees only their own box');
const fin = async (tok, name) => { const v = await api.openSigningRoom(tok); return api.finishSigningRoom(tok, { consent: true, typedName: name, method: 'typed', signatureImage: PNG, values: Object.fromEntries(v.fields.map((f) => [f.id, f.kind === 'date' ? '12/14/2026' : f.kind])) }); };
await fin(tL, lender.name); await fin(tM, 'Max Manual');
const done = await fin(tB, 'Ben Buyer');
ok(done.allSigned === true, '3: all three signed');
const docs = await api.listDocuments('deal-1');
ok(docs.some((z) => z.name === 'Addendum (FAKE) - Completed.pdf'), '3: the completed copy with the certificate is saved to Documents');
ok((await out()).filter((z) => z.templateKey === 'esign_completed' && ['max.manual@example.test', lender.email].includes(z.toEmail)).length === 2, '3: the guests get the Completed email too');

// 1. signing order: lender first, then the buyer
const doc2 = await mkDoc('Payoff (FAKE).pdf');
const r2 = await api.requestSignature(doc2.id, { recipients: [{ ref: buyer.key, key: buyer.key, order: 2 }, { ref: lender.key, key: lender.key, order: 1 }], signingOrder: true, docSha256: sha, fields: [box(buyer.key, 0.1), box(lender.key, 0.3)] });
ok(r2.signingOrder === true && r2.signers.map((s) => s.signOrder).join() === '1,2', '1: the order is kept');
const mails2 = async () => (await out()).filter((z) => z.templateKey === 'esign_request' && /Payoff/.test(z.body)).map((z) => z.toEmail);
ok((await mails2()).join() === lender.email, '1: only the first signer is emailed');
await api.signInDev(buyer.key.slice(2));
const portalTok = (await api.signingRoomTokenForTask(r2.signers.find((s) => !s.guest).taskId)).token;
await api.signInDev('u-proc');
const early = await api.openSigningRoom(portalTok);
ok(early.status === 'waiting' && (early.waitingFor || []).join() === lender.name, '1: the buyer opening early is told to wait for the lender');
await refused(api.finishSigningRoom(portalTok, { consent: true, typedName: 'Ben Buyer', method: 'typed', signatureImage: PNG, values: {} }), /not your turn/, '1: nobody signs before their turn');
await fin(await tokOf(lender.email, /Payoff/), lender.name);
ok((await mails2()).length === 2, '1: when the lender finishes, the buyer is emailed');
ok((await api.openSigningRoom(portalTok)).status === 'ready', '1: then it is the buyer\'s turn');

// 2. Save to Order Contacts uses the existing Add contact path; the person is in the list next time
const c = await api.createContact({ firstName: 'Sal', lastName: 'Saved', email: 'sal.saved@example.test' });
await api.addParticipant('deal-1', c.id, 'Other');
ok((await api.listSignatureRecipients(doc2.id)).some((r) => r.key === 'c:' + c.id && r.roleLabel === 'Other' && !r.login), '2: a saved recipient is in the Order Contacts list next time');

// who may list
await api.signInDev(buyer.key.slice(2));
await refused(api.listSignatureRecipients(doc2.id), /Only the processor/, 'a buyer cannot list the order\'s contacts');
await api.signInDev('u-proc');

// wiring
const ui = read('js/pages/esign-ui.js');
ok(/api\.listSignatureRecipients\(doc\.id\)/.test(ui) && /recipients: sendRecipients\(/.test(ui) && /signingOrder: done\.signingOrder/.test(ui) && /fields \}\);/.test(ui), 'Send for signature lists the Order Contacts and sends the recipients, the order and the boxes');
ok(/api\.createContact\(/.test(ui) && /api\.addParticipant\(dealId, c\.id, 'Other'\)/.test(ui), '2: Save to Order Contacts goes through the existing Add contact path');
const live = read('js/data/supabase-esign.js');
ok(/sb\.rpc\('esign_send'/.test(live) && /sb\.rpc\('esign_recipients'/.test(live) && /p_signing_order: !!signingOrder/.test(live), 'the live site calls esign_recipients and esign_send');
const prep = read('js/pages/esign-prepare.js');
ok(!/fetch\(|sb\.rpc|supabase/.test(prep), 'the prepare screen itself makes no database calls');
const mig = read('supabase/migrations/20261214180000_ff123_esign_recipients.sql');
ok(/revoke all on table public\.signature_guests from public, anon, authenticated/.test(mig) && /alter table public\.signature_guests enable row level security/.test(mig), 'the guests table is closed to everyone but the definer functions');
ok(/grant execute on function public\.esign_send[^;]*to authenticated/.test(mig) && /revoke all on function public\.esign_send[^;]*from public, anon/.test(mig), 'only signed-in staff can call esign_send (the database decides who)');
ok(/Wire instructions are never sent for signature/.test(mig) && /is_viewing_as\(\)/.test(mig) && /private\.is_manager\(\)/.test(mig), 'esign_send keeps the wire, View as and processor checks');
ok(/set local lock_timeout = '3s'/.test(mig) && /search_path/.test(mig), 'the migration waits at most 3 seconds for a lock and pins search_path');
ok(read('supabase/rollbacks/20261214180000_ff123_esign_recipients.sql').includes('CREATE OR REPLACE FUNCTION private.esign_room_finish'), 'the rollback restores the signing functions as they were');

console.log(fail ? fail + ' failed' : 'ff123 esign recipients passed');
if (fail) process.exit(1);
