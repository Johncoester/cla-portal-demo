// ESIGN-SITE-1 (John Coester, Dec 15 2026): the CLA e-sign site (esign.html). The rules, the demo data layer with the same refusals the
// database gives, the pages (sign in, invite, My documents, Everyone's documents, Users), and the edge-function and outbox changes.
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { cleanPdfName, sitePath, pdfProblem, parseRoute, signerLine, documentRows, inviteProblem, passwordProblem, boxesFrom, canCancel, statusOf, looksLikePdf } from '../js/esign-site/site-data.js';
import { createMockSiteApi, plainMessage } from '../js/esign-site/site-api.js';
import { checkBody } from '../supabase/functions/accept-invite/logic.mjs';
import { makeComplete } from '../supabase/functions/esign-room/logic.mjs';
import { pickSender, senderIdFor, OWN_SENDER_TEMPLATES, NO_ORDER_TEMPLATES } from '../supabase/functions/_shared/outbox-core.mjs';
import { pickerHtml } from '../js/pages/esign-prepare.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const U = '11111111-1111-4111-8111-111111111111'; const D = '22222222-2222-4222-8222-222222222222';

// 1. the rules
ok(cleanPdfName('a/b\\c.PDF') === 'a-b-c.PDF' && cleanPdfName('Offer letter') === 'Offer letter.pdf' && cleanPdfName('x'.repeat(300) + '.pdf').length === 200, 'file names: no slashes, end in .pdf, at most 200 letters');
ok(sitePath(U, D, 'Offer.pdf') === `esign/${U}/${D}/Offer.pdf`, 'a document goes in the uploader\'s own folder');
let threw = false; try { sitePath('x', D, 'a.pdf'); } catch (e) { threw = /could not be saved/.test(e.message); } ok(threw, 'a bad folder is refused');
ok(pdfProblem(null) === 'Choose a PDF first.' && /Only a PDF/.test(pdfProblem({ name: 'a.docx', type: 'application/msword', size: 10 })) && /empty/.test(pdfProblem({ name: 'a.pdf', size: 0 }))
  && /50 MB/.test(pdfProblem({ name: 'a.pdf', size: 60e6 })) && pdfProblem({ name: 'a.pdf', type: 'application/pdf', size: 10 }) === '', 'the upload check: PDF only, not empty, under 50 MB');
ok(looksLikePdf(new TextEncoder().encode('%PDF-1.4')) && !looksLikePdf(new TextEncoder().encode('hello')), 'the bytes must be a real PDF');
const tok = 'a'.repeat(64);
ok(parseRoute(`#/invite/${tok}`).token === tok && parseRoute('#/invite/zzz').token === '' && parseRoute('#/users').page === 'users' && parseRoute('#/all').page === 'all'
  && parseRoute('').page === 'mine' && parseRoute('#/login').page === 'login' && parseRoute('#access_token=x&type=recovery').page === 'mine', 'the site\'s addresses');
ok(signerLine({ status: 'signed', signedAt: 'T' }, (x) => x) === 'Signed T' && signerLine({ status: 'declined', declineReason: 'wrong name' }) === 'Declined: wrong name'
  && signerLine({ status: 'requested', signOrder: 2 }) === 'Waiting (signs #2)', 'each signer\'s line');
ok(canCancel({ status: 'requested' }) && canCancel({ status: 'declined' }) && !canCancel({ status: 'signed' }) && statusOf({ status: 'signed' })[0] === 'Completed', 'status labels and when Cancel shows');
ok(/valid email/.test(inviteProblem({ email: 'x' })) && /first name/.test(inviteProblem({ email: 'a@b.co' })) && inviteProblem({ email: 'a@b.co' }, { needName: false }) === '', 'the invite form check');
ok(/8 characters/.test(passwordProblem('short', 'short')) && /do not match/.test(passwordProblem('password1', 'password2')) && passwordProblem('password1', 'password1') === '', 'the password check');
ok(JSON.stringify(boxesFrom([{ signerId: 'm1', kind: 'signature', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.05 }])) === JSON.stringify([{ signer: 'm1', kind: 'signature', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.05, required: true, label: '' }]), 'boxes in the database\'s shape');
ok(plainMessage({ message: 'permission denied for function x' }) === 'Something went wrong. Please try again in a minute.' && plainMessage({ message: 'Document not found.' }) === 'Document not found.', 'technical errors become plain words (rule 12)');

// 2. the demo data layer: the same refusals as the database
const pdf = new TextEncoder().encode('%PDF-1.4 fake document');
const file = (name = 'Offer letter.pdf', bytes = pdf) => ({ name, type: 'application/pdf', size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(0) });
const api = createMockSiteApi();
let msg = ''; try { await api.signIn('hana.fake@example.test', 'nope'); } catch (e) { msg = e.message; } ok(/do not match/.test(msg), 'a wrong password says so');
await api.signIn('hana.fake@example.test', 'password1');
ok((await api.me()).member && !(await api.me()).admin, 'Hana is an e-sign user, not an admin');
msg = ''; try { await api.overview(true); } catch (e) { msg = e.message; } ok(/Only an administrator/.test(msg), 'a user cannot see everyone\'s documents');
msg = ''; try { await api.uploadPdf(file('fake.pdf', new TextEncoder().encode('not a pdf'))); } catch (e) { msg = e.message; } ok(/not a PDF/.test(msg), 'a file that is not a PDF is refused');
const doc = await api.uploadPdf(file());
ok(doc.path.startsWith('esign/') && /^[0-9a-f]{64}$/.test(doc.sha), 'the upload is kept in Hana\'s folder with its fingerprint');
msg = ''; try { await api.send(doc.id, { recipients: [{ ref: 'm1', name: 'Gail Guest', email: 'gail@example.test' }], fields: [{ signer: 'm1', kind: 'date' }], sha: doc.sha }); } catch (e) { msg = e.message; }
ok(/Sign here box for Gail Guest/.test(msg), 'everyone needs a Sign here box');
const rid = await api.send(doc.id, { recipients: [{ ref: 'm1', name: 'Gail Guest', email: 'Gail@Example.test', order: 1 }, { ref: 'm2', name: 'Otto Other', email: 'otto@example.test', order: 2 }],
  fields: [{ signer: 'm1', kind: 'signature' }, { signer: 'm2', kind: 'signature' }], signingOrder: true, sha: doc.sha });
ok(api.sent.filter((s) => s.subject === 'Please sign: Offer letter.pdf').map((s) => s.to).join() === 'gail@example.test', 'with a signing order only the first signer is emailed');
let ov = await api.overview(); ok(documentRows(ov).length === 1 && documentRows(ov)[0].requests[0].status === 'requested', 'My documents: the document and its open request');
await api.demoSign(rid, 'gail@example.test'); await api.demoSign(rid, 'otto@example.test');
ov = await api.overview(); const rows = documentRows(ov);
ok(ov.documents.length === 2 && rows.length === 1 && rows[0].requests[0].status === 'signed' && /completed\.pdf$/.test(rows[0].requests[0].signedDocumentPath), 'when everyone signs, the completed copy is kept and listed under its request (not as a second row)');
ok((await api.fileBytes(rows[0].requests[0].signedDocumentPath)).length === pdf.length, 'the signed copy downloads');
msg = ''; try { await api.cancel(rid); } catch (e) { msg = e.message; } ok(/open or declined/.test(msg), 'a completed request cannot be cancelled');
await api.signOut();
await api.signIn('john.fake@example.test', 'password1');
ok((await api.overview(true)).documents.length === 2 && (await api.overview(false)).documents.length === 0, 'the Admin sees everyone\'s documents and has none of his own');
ok((await api.fileBytes(doc.path)).length === pdf.length, 'the Admin can open Hana\'s document');
msg = ''; try { await api.send(doc.id, { recipients: [{ ref: 'a', name: 'Ann', email: 'ann@example.test' }], sha: doc.sha }); } catch (e) { msg = e.message; } ok(msg === 'Document not found.', 'only the owner sends their own document');
const inv = await api.invite('New.Person@Example.test', 'Nia', 'New');
ok(inv.invited && (await api.users()).invites.length === 1, 'an invite to someone new waits for them');
msg = ''; try { await api.invite('hana.fake@example.test'); } catch (e) { msg = e.message; } ok(/already use CLA e-sign/.test(msg), 'inviting someone twice says so');
msg = ''; try { await api.removeUser('00000000-0000-4000-8000-0000000000a1'); } catch (e) { msg = e.message; } ok(/cannot remove yourself/.test(msg), 'nobody removes themselves');
msg = ''; try { await api.setAdmin('00000000-0000-4000-8000-0000000000a1', false); } catch (e) { msg = e.message; } ok(/your own administrator/.test(msg), 'nobody takes away their own admin access');
const token = api.sent.find((s) => s.to === 'new.person@example.test').token;
await api.signOut();
msg = ''; try { await api.acceptInvite(token, 'short'); } catch (e) { msg = e.message; } ok(/8 characters/.test(msg), 'the invite needs a real password');
await api.acceptInvite(token, 'password9');
msg = ''; try { await api.acceptInvite(token, 'password9'); } catch (e) { msg = e.message; } ok(/not valid or has expired/.test(msg), 'an invite link works once');
await api.signIn('new.person@example.test', 'password9');
ok((await api.me()).member && (await api.overview()).documents.length === 0, 'the new user signs in and sees only their own (none yet)');
msg = ''; try { await api.fileBytes(doc.path); } catch (e) { msg = e.message; } ok(/could not be opened/.test(msg), 'another user cannot open Hana\'s document');
await api.signOut();

// 3. the pages (demo data)
const { window, document } = parseHTML('<!doctype html><html><head></head><body><div id="site"></div></body></html>');
let hash = '';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); window.dispatchEvent(new window.Event('hashchange')); }, pathname: '/esign.html', search: '' };
Object.assign(globalThis, { window, document, location, history: { replaceState: (a, b, u) => { hash = String(u).replace(/^[^#]*/, ''); } }, HTMLElement: window.HTMLElement, Node: window.Node });
globalThis.addEventListener = window.addEventListener.bind(window);
globalThis.confirm = () => true;
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const main = await import('../js/esign-site/main.js');
const site = await main.start({ mode: 'mock' }, async () => api);   // the same demo data as above
await wait();
ok(hash === '#/login' && !!document.querySelector('#es-login') && /CLA e-sign/.test(document.body.textContent), 'signed out: the sign-in page');
const lf = document.querySelector('#es-login');
lf.dispatchEvent(new window.Event('submit')); await wait();
ok(/Enter your email and password/.test(document.querySelector('[data-err]').textContent), 'a blank sign-in says what to fill in');
lf.querySelector('[name=\"email\"]').value = 'hana.fake@example.test'; lf.querySelector('[name=\"password\"]').value = 'password1';
lf.dispatchEvent(new window.Event('submit')); await wait(60);
ok(/My documents/.test(document.body.textContent) && document.querySelectorAll('[data-doc]').length === 1 && !document.querySelector('a[href="#/users"]'), 'Hana sees My documents, no Users tab');
ok(/Completed/.test(document.body.textContent) && !!document.querySelector('[data-dl$="completed.pdf"]') && !!document.querySelector('[data-cert]') && !document.querySelector('[data-cancel]'), 'the completed request: Download signed copy and Certificate, no Cancel');
ok(!!document.querySelector('input[type=file][data-upload][accept*="pdf"]'), 'Send a document takes a PDF');
document.querySelector('[data-cert]').dispatchEvent(new window.Event('click')); await wait();
ok(!!document.querySelector('[data-es-cert]') && /Gail Guest/.test(document.querySelector('[data-es-cert]').textContent), 'the Certificate lists the signers');
document.querySelector('[data-signout]').dispatchEvent(new window.Event('click')); await wait(40);
ok(hash === '#/login' && !!document.querySelector('#es-login'), 'Sign out goes back to the sign-in page');
await site.signIn('john.fake@example.test', 'password1'); hash = '#/users'; await main.render();
ok(!!document.querySelector('[data-admin][data-on="1"]') && /You/.test(document.querySelector('[data-user]').textContent + document.body.textContent), 'Users: Make admin for others, not for yourself');
ok(/People who can use CLA e-sign/.test(document.body.textContent) && document.querySelectorAll('[data-user]').length === 3 && !!document.querySelector('a[href="#/all"]'), 'the Admin: Users page with everyone, and the Everyone\'s documents tab');
const iv = document.querySelector('#es-invite'); iv.querySelector('[name=\"email\"]').value = 'bad';
iv.dispatchEvent(new window.Event('submit')); await wait();
ok(/valid email/.test(iv.querySelector('[data-err]').textContent) && iv.querySelector('[name=\"email\"]').value === 'bad', 'a bad email is explained and what was typed stays');
iv.querySelector('[name=\"email\"]').value = 'someone@example.test'; iv.dispatchEvent(new window.Event('submit')); await wait();
ok(/first name/.test(iv.querySelector('[data-err]').textContent), 'someone new needs a first name (the server says so)');
hash = '#/all'; await main.render();
ok(/Everyone's documents/.test(document.body.textContent) && /Hana HR/.test(document.body.textContent) && !document.querySelector('[data-send]'), 'Everyone\'s documents shows the owner and no Send button');
await site.signOut(); await site.signIn('new.person@example.test', 'password9'); hash = '#/users'; await main.render();
ok(!/People who can use/.test(document.body.textContent) && /My documents/.test(document.body.textContent), 'a user who opens #/users gets My documents');
let codeSeen = ''; site.codeNeeded = async () => (codeSeen ? null : 'f1'); site.enterCode = async (f, c) => { codeSeen = `${f}:${c}`; };
hash = '#/'; await main.render();
ok(!!document.querySelector('#es-code'), 'someone with two-step login on is asked for their code');
document.querySelector('#es-code [name="code"]').value = '123456'; document.querySelector('#es-code').dispatchEvent(new window.Event('submit')); await wait(40);
ok(codeSeen === 'f1:123456' && /My documents/.test(document.body.textContent), 'the code is checked, then the site opens');
hash = `#/invite/${'b'.repeat(64)}`; await main.render();
ok(!!document.querySelector('#es-pw') && /Set my password/.test(document.body.textContent), 'the invite link asks for a password');
const pw = document.querySelector('#es-pw'); pw.querySelector('[name=\"pw\"]').value = 'password1'; pw.querySelector('[name=\"again\"]').value = 'password2';
pw.dispatchEvent(new window.Event('submit')); await wait();
ok(/do not match/.test(pw.querySelector('[data-err]').textContent), 'mismatched passwords are explained');

const pk = toText(pickerHtml({ kind: 'signature', onDoc: [], contacts: [], noBook: true }));
ok(!/Order Contacts|Search contacts/.test(pk) && /data-esp-new >|data-esp-new>/.test(pk) && /do not need an account/.test(pk), 'the site\'s picker: no Order Contacts or search, the name and email boxes open');
ok(/Order Contacts/.test(toText(pickerHtml({ kind: 'signature', contacts: [] }))), 'the portal\'s picker is unchanged');

// 4. the site page, the edge functions and the outbox
const htmlPage = readFileSync('esign.html', 'utf8');
ok(/js\/esign-site\/main\.js\?v=\d+/.test(htmlPage) && /config\.js/.test(htmlPage) && /css\/portal\.css/.test(htmlPage), 'esign.html loads the site, the portal\'s styles and the TEST config');
ok(checkBody({ kind: 'esign', token: 'c'.repeat(64), password: 'password1' }).ok && !checkBody({ kind: 'other', token: 'c'.repeat(64), password: 'password1' }).ok, 'accept-invite takes the new kind esign');
const store = new Map();
const complete = makeComplete({ rpc: async (fn, a) => (fn === 'service_esign_done_data' ? { dealId: null, siteFolder: `esign/${U}`, docPath: `esign/${U}/${D}/a.pdf`, signers: [] } : { created: true, name: 'a - Completed.pdf', path: a.p_path }),
  download: async () => pdf, upload: async (p, b) => store.set(p, b), remove: async () => {}, build: () => pdf, sha256Bytes: async () => 'a'.repeat(64), uuid: () => '33333333-3333-4333-8333-333333333333' });
ok((await complete('t')).path === `esign/${U}/33333333-3333-4333-8333-333333333333/completed.pdf`, 'the completed copy of a site document goes in the sender\'s folder');
const bad = makeComplete({ rpc: async () => ({ dealId: null, siteFolder: 'esign/../x', docPath: 'a.pdf', signers: [] }), download: async () => pdf, upload: async () => {}, remove: async () => {}, build: () => pdf, sha256Bytes: async () => '', uuid: () => D });
msg = ''; try { await bad('t'); } catch (e) { msg = e.message; } ok(/could not be made/.test(msg), 'a malformed folder is refused');
ok(OWN_SENDER_TEMPLATES.includes('esign_site_invite') && OWN_SENDER_TEMPLATES.includes('esign_site_access') && senderIdFor({ template_key: 'esign_site_invite', sender_profile_id: 'box' }, null) === 'box', 'invites go from the portal mailbox');
ok(!NO_ORDER_TEMPLATES.includes('added_to_order') && !NO_ORDER_TEMPLATES.includes('portal_access') && NO_ORDER_TEMPLATES.includes('esign_site_invite') && /NO_ORDER_TEMPLATES\.includes\(o\.template_key\)/.test(readFileSync('supabase/functions/outbox-send/index.ts', 'utf8')), 'only the site\'s emails may go out with no order');
ok(pickSender({ dealId: null, standalone: true, processorId: 'box', processorName: 'Portal Mailbox', processorStatus: 'active' }).ok && !pickSender({ dealId: null }).ok, 'an e-sign site email with no order is sent; any other email with no order still is not');
const sql = readFileSync('supabase/migrations/20261215200000_esign_site.sql', 'utf8');
ok(/documents_esign_site_owner on public\.documents as restrictive for select to authenticated\s+using \(deal_id is not null or storage_path is null or storage_path not like 'esign\/%' or private\.esign_site_doc_ok\(id\)\)/.test(sql)
  && /signature_requests_esign_site on public\.signature_requests as restrictive/.test(sql) && /signature_signers_esign_site on public\.signature_signers as restrictive/.test(sql) && /esign_site_objects_read on storage\.objects as restrictive/.test(sql), 'site documents are closed to everyone but the owner and Admins (restrictive rules)');
const fns = ['me', 'add_document', 'send', 'overview', 'cancel', 'certificate', 'users', 'invite', 'remove_user', 'revoke_invite', 'set_admin'];
const js = readFileSync('js/esign-site/site-api.js', 'utf8');
ok(fns.every((f) => sql.includes(`function public.esign_site_${f}(`) && js.includes(`'esign_site_${f}'`)), 'every function the site calls exists in the migration');

console.log(fail ? `${fail} failed` : 'esign site passed');
process.exit(fail ? 1 : 0);
