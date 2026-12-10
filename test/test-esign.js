/* ESIGN-1 (John Coester, Dec 9 2026): CLA's own e-signing on demo data (mock adapter), the PDFs it builds, the staff table, and that the
 * live site's calls match the database functions in supabase/migrations/20261209190000_esign_cla.sql. Fake orders only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { sha256Hex, contentBytes, bytesToDataUrl, altaFingerprint, maskEmail, isPdf, validImage, identityText, signingSteps, MOCK_SIGNED_IN_AT_KEY } from '../js/data/esign.js';
import { altaPdf, certificatePdf } from '../js/data/esign-pdf.js';
import { signaturesTable } from '../js/pages/esign-ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ` (got: ${e.message})`)); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const PNG = 'data:image/png;base64,' + 'A'.repeat(400);

ok(await sha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'SHA-256 matches the standard test value');
ok(maskEmail('sally.seller@example.test') === 's***@example.test', 'emails are masked on screen');
ok(isPdf({ name: 'x.PDF' }) && !isPdf({ name: 'x.docx', mimeType: 'application/msword' }), 'only PDFs');
ok(validImage(PNG) && !validImage('data:image/jpeg;base64,xx'), 'a signature is a PNG picture');

// a small real PDF as the document to sign
const deal = { fileNumber: 'MD-26-97183', street: '1 Main St', city: 'Rockville', state: 'MD', zip: '20850', closingDate: '2026-12-20' };
const st = { view: 'seller', sections: [{ key: 'financial', label: 'Financial', rows: [{ description: 'Sale Price of Property', sellerCredit: 388000 }] }, { key: 'misc', label: 'Miscellaneous', rows: [] }],
  subtotals: { sellerDebit: 0, sellerCredit: 388000 }, due: { toSeller: 388000, fromSeller: 0 }, totals: { sellerDebit: 388000, sellerCredit: 388000 } };
const pdf = altaPdf({ deal, st, side: 'seller', parties: { sellers: 'Sally Seller' } });
const head = new TextDecoder().decode(pdf.slice(0, 8)); const tail = new TextDecoder().decode(pdf.slice(-40));
ok(head.startsWith('%PDF-1.4') && tail.includes('startxref') && tail.trim().endsWith('%%EOF'), 'the ALTA PDF is a complete PDF file');
const xrefAt = Number(/startxref\n(\d+)/.exec(new TextDecoder().decode(pdf.slice(-60)))[1]);
ok(new TextDecoder().decode(pdf.slice(xrefAt, xrefAt + 4)) === 'xref', 'the PDF index points at its table');
ok(new TextDecoder('latin1').decode(pdf).includes('ALTA Settlement Statement - Seller') && new TextDecoder('latin1').decode(pdf).includes('$388,000.00'), 'the ALTA PDF holds the title and the figures');
const fp1 = await altaFingerprint(st); const fp2 = await altaFingerprint({ ...st, totals: { sellerDebit: 1, sellerCredit: 388000 } });
ok(fp1.length === 32 && fp1 !== fp2, 'a change in the figures changes the ALTA fingerprint');

const sess = mem();
const api = createMockAdapter({ storage: mem(), sessionStorage: sess });
// ESIGN-SIMPLE (rule 5): signing in on demo data now counts as a fresh sign-in, which replaces the emailed code. The existing code checks below are
// about the code path, so they age the sign-in first (45 minutes old, as the database sees an old session). The fresh path has its own checks further down.
const aged = (minutes) => sess.setItem(MOCK_SIGNED_IN_AT_KEY, String(Date.now() - minutes * 60000));
await api.signInDev('u-proc');
const doc = await api.addDocument('deal-1', { name: 'MD-26-97183 - ALTA Settlement Statement - Seller.pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'seller' });
const sha = await sha256Hex(await contentBytes(await api.getDocumentContent(doc.id)));
ok(sha === await sha256Hex(pdf), 'the fingerprint is taken from the stored file');
const cands = await api.listSignatureCandidates(doc.id);
ok(cands.some((p) => p.profileId === 'u-seller' && p.canSee && p.hasEmail) && cands.some((p) => p.profileId === 'u-buyer' && !p.canSee), 'candidates: the seller can see it, the buyer cannot');
await refused(api.requestSignature(doc.id, { signerIds: ['u-lagent'], docSha256: sha, docKind: 'alta_seller' }), /Only the sellers/, 'only sellers sign the seller ALTA');
await refused(api.requestSignature(doc.id, { signerIds: ['u-seller'], docSha256: 'nope', docKind: 'alta_seller' }), /fingerprinted/, 'a bad fingerprint is refused');
const bdoc = await api.addDocument('deal-1', { name: 'Buyer ALTA.pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'buyer' });
await refused(api.requestSignature(bdoc.id, { signerIds: ['u-buyer'], docSha256: sha, docKind: 'alta_buyer' }), /closing instructions/, 'a financed buyer ALTA needs the lender check');
const word = await api.addDocument('deal-1', { name: 'notes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 10, dataUrl: 'data:text/plain,hi', visibility: 'all' });
await refused(api.requestSignature(word.id, { signerIds: ['u-seller'], docSha256: sha }), /Only a PDF/, 'a Word file cannot be sent');
const req = await api.requestSignature(doc.id, { signerIds: ['u-seller'], message: 'Please sign the seller statement', docSha256: sha, docKind: 'alta_seller', altaFingerprint: fp1 });
ok(req.status === 'requested' && req.docKind === 'alta_seller' && req.docSha256 === sha && req.provider === 'cla', 'the processor sends the seller ALTA');
await refused(api.requestSignature(doc.id, { signerIds: ['u-seller'], docSha256: sha, docKind: 'alta_seller' }), /already has an open/, 'no second open request for the same person');
const taskId = req.signers[0].taskId;

await api.signInDev('u-seller'); aged(45);
let v = await api.getSigningView({ taskId });
ok(v.canSign && v.mine.freshLogin === false && v.mine.maskedEmail === 's***@example.test' && v.expectedName === 'Sally Seller' && !v.mine.consentAt, 'the seller opens the signing page');
await refused(api.signDocument(req.id, { code: '123456', typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }), /Consent/, 'signing waits for the e-sign consent');
await api.acknowledgeAgreement('deal-1', 'e_consent');
v = await api.getSigningView({ requestId: req.id });
ok(!!v.mine.consentAt, 'the consent is recorded');
await refused(api.signDocument(req.id, { code: '123456', typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }), /Email me a code/, 'with an old sign-in signing needs a code');
try { await api.signDocument(req.id, { code: '', typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }); ok(false, 'no code, old sign-in: refused'); } catch (e) { ok(e.needCode === true, 'the refusal says the code is needed, so the page can show the code box'); }
const sent = await api.sendSigningCode(req.id);
ok(/^\d{6}$/.test(sent.demoCode) && sent.maskedEmail === 's***@example.test', 'a 6-digit code is sent (shown on demo data only)');
await refused(api.sendSigningCode(req.id), /wait a minute/, 'no second code within a minute');
const wrong = sent.demoCode === '000000' ? '111111' : '000000';
await refused(api.signDocument(req.id, { code: wrong, typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }), /4 tries left/, 'a wrong code is counted');
await refused(api.signDocument(req.id, { code: sent.demoCode, typedName: 'Somebody Else', method: 'typed', image: PNG, adopt: true }), /exactly as shown/, 'the typed name must match');
await refused(api.signDocument(req.id, { code: sent.demoCode, typedName: 'Sally Seller', method: 'typed', image: 'data:image/png;base64,x', adopt: true }), /did not come through/, 'an empty signature is refused');
await refused(api.signDocument(req.id, { code: sent.demoCode, typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: false }), /adopt/, 'the signer must adopt the signature');

await api.signInDev('u-lagent');
await refused(api.signDocument(req.id, { code: sent.demoCode, typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }), /agent cannot sign/i, 'an agent cannot sign for the seller');

await api.signInDev('u-seller'); aged(45);
const done = await api.signDocument(req.id, { code: ` ${sent.demoCode.slice(0, 3)} ${sent.demoCode.slice(3)} `, typedName: 'sally  seller', method: 'drawn', image: PNG, adopt: true, userAgent: 'TestAgent/1' });
ok(done.status === 'signed', 'the seller signs (spaces in the code and name are fine)');
await refused(api.signDocument(req.id, { code: sent.demoCode, typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true }), /already signed/, 'no second signature');
const task = await api.getTask(taskId);
ok(task.status === 'done', 'the Sign task is done');

await api.signInDev('u-proc');
const cert = await api.getSignatureCertificate(req.id);
ok(cert.events.map((e) => e.event).join(',') === 'requested,signer_added,code_sent,code_wrong,code_verified,signed,completed', 'every step is in the signing record');
ok(cert.evidence[0].method === 'drawn' && cert.evidence[0].image === PNG && !!cert.evidence[0].consentAt && !!cert.evidence[0].codeVerifiedAt, 'the certificate holds the signature, consent and code check');
const certBytes = await certificatePdf(cert);
ok(new TextDecoder('latin1').decode(certBytes).includes(sha.slice(0, 32)) && new TextDecoder('latin1').decode(certBytes).includes('Signature certificate'), 'the certificate PDF names the document fingerprint');
const list = await api.listSignatureRequests('deal-1');
const tableHtml = toText(signaturesTable(list, { manage: true, staff: true }));
ok(tableHtml.includes('data-sigcert') && tableHtml.includes('data-sigsave') && !/Demo e-sign/i.test(tableHtml), 'staff see Certificate and Save signed copy, no demo warning');
ok(toText(signaturesTable(list, { manage: true, staff: true, stale: { [req.id]: true } })).includes('figures changed since it was sent'), 'a changed ALTA is flagged');
const copy = await api.addDocument('deal-1', { name: 'certificate.pdf', mimeType: 'application/pdf', size: certBytes.length, dataUrl: bytesToDataUrl(certBytes), visibility: 'seller' });
await api.attachSignedCopy(req.id, copy.id);
await refused(api.attachSignedCopy(req.id, copy.id), /already saved/, 'the signed copy is linked once');
ok((await api.listSignatureRequests('deal-1'))[0].signedDocumentName === 'certificate.pdf', 'the signed copy shows on the request');

// decline and cancel
const req2 = await api.requestSignature(doc.id, { signerIds: ['u-seller'], docSha256: sha, docKind: 'alta_seller' });
await api.signInDev('u-seller');
await refused(api.declineSignature(req2.id, '  '), /what is wrong/, 'declining needs a reason');
await api.declineSignature(req2.id, 'The payoff is wrong');
await api.signInDev('u-proc');
ok((await api.listSignatureRequests('deal-1')).find((r) => r.id === req2.id).status === 'declined', 'the seller declines with a reason');
await api.cancelSignatureRequest(req2.id);
ok((await api.listSignatureRequests('deal-1')).find((r) => r.id === req2.id).status === 'cancelled', 'a declined request can be cancelled');
await api.signInDev('u-buyer');
ok((await api.listSignatureRequests('deal-1')).length === 0, 'the buyer sees none of the seller requests');

// two signers: each sees only their own evidence on the certificate (rule 27 review on PR 603)
const pdoc = await (async () => { await api.signInDev('u-proc'); return api.addDocument('deal-1', { name: 'Payoff authorization.pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'seller' }); })();
const req3 = await api.requestSignature(pdoc.id, { signerIds: ['u-seller', 'u-lagent'], docSha256: await sha256Hex(pdf) });
await api.signInDev('u-lagent');
const mineOnly = (await api.getSignatureCertificate(req3.id)).evidence;
ok(mineOnly.filter((e) => 'email' in e).length === 1 && mineOnly.find((e) => 'email' in e).name !== 'Sally Seller', "a co-signer's email, IP and device stay hidden");
await api.signInDev('u-proc');
ok((await api.getSignatureCertificate(req3.id)).evidence.every((e) => 'email' in e), 'staff see every signer\'s evidence');

// ESIGN-SIMPLE (John, Dec 10 2026 3:50-3:53 PM ET): a portal sign-in from the last 30 minutes replaces the emailed code
ok(cert.evidence[0].identityMethod === 'email_code' && identityText(cert.evidence[0]).startsWith('Emailed code entered'), 'an old sign-in with the code is recorded as the emailed code');
await api.signInDev('u-proc');
const fdoc = await api.addDocument('deal-1', { name: 'Fresh sign.pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'seller' });
const reqF = await api.requestSignature(fdoc.id, { signerIds: ['u-seller', 'u-lagent'], docSha256: await sha256Hex(pdf) });
await api.signInDev('u-seller');
const vf = await api.getSigningView({ requestId: reqF.id });
ok(vf.mine.freshLogin === true && vf.mine.freshMinutes === 30 && !!vf.mine.loginAt && vf.expectedName === 'Sally Seller' && signingSteps(vf).freshLogin && !signingSteps(vf).needsCode, 'just signed in: the page is told no code is needed, and the profile name is there to prefill');
const sf = await api.signDocument(reqF.id, { code: '', typedName: 'Sally Seller', method: 'typed', image: PNG, adopt: true });
ok(sf.status === 'requested', 'the seller signs with no code (one co-signer is still to sign)');
await api.signInDev('u-lagent'); aged(31);
await api.acknowledgeAgreement('deal-1', 'e_consent');
try { await api.signDocument(reqF.id, { code: '', typedName: 'Larry Listing-Agent', method: 'typed', image: PNG, adopt: true }); ok(false, 'a 31-minute-old sign-in is refused without a code'); } catch (e) { ok(e.needCode === true, 'a 31-minute-old sign-in still needs the code'); }
ok((await api.getSigningView({ requestId: reqF.id })).mine.freshLogin === false, 'the page is told the code is needed after 31 minutes');
await api.signInDev('u-lagent');
ok((await api.signDocument(reqF.id, { code: '', typedName: 'Larry Listing-Agent', method: 'drawn', image: PNG, adopt: true })).status === 'signed', 'a listing agent who signs in again signs with no code (every signer has signed)');
await api.signInDev('u-proc');
const certF = await api.getSignatureCertificate(reqF.id);
ok(certF.evidence.every((e) => e.identityMethod === 'portal_login' && !!e.loginAt && !e.codeVerifiedAt), 'the certificate says each signer was identified by a portal sign-in, with its time');
ok(certF.events.map((e) => e.event).join(',') === 'requested,signer_added,signer_added,login_verified,signed,login_verified,signed,completed' && !certF.events.some((e) => e.event === 'code_verified'), 'the signing record shows the sign-in check, not a code');
ok(/^Signed in to the portal /.test(identityText(certF.evidence[0], (t) => t)), 'the certificate wording for a portal sign-in');
ok(new TextDecoder('latin1').decode(await certificatePdf(certF)).includes('Signed in to the portal'), 'the certificate PDF says how each signer was identified');
ok(toText(signaturesTable(await api.listSignatureRequests('deal-1'), { staff: true })).includes('a sign-in in the last 30 minutes, or a code emailed'), 'the staff note explains both ways');
// the database file reads the sign-in from the verified session, never from the browser
const fsql = readFileSync('supabase/migrations/20261210170000_esign_fresh_login.sql', 'utf8'); const fsign = fsql.slice(fsql.indexOf('create or replace function private.rpc_esign_sign('));
ok(/request\.jwt\.claims/.test(fsql) && /from auth\.sessions/.test(fsql) && /interval '30 minutes'/.test(fsql) && /auth\.uid\(\) is distinct from p_profile/.test(fsql), 'the 30-minute check reads the verified session and the signer');
ok(/fresh_at := private\.esign_fresh_login\(me\)/.test(fsign) && !/p_fresh|p_login|p_skip/.test(fsql), 'signing asks the database function; the browser passes no time or skip flag');
ok(/revoke all on function private\.esign_fresh_login\(uuid\) from public, anon, authenticated/.test(fsql) && /drop function if exists private\.esign_fresh_login/.test(readFileSync('supabase/rollbacks/20261210170000_esign_fresh_login.sql', 'utf8')), 'the helper is private and the rollback drops it');

// the live site calls exactly the database functions the migration creates
const sql = readFileSync('supabase/migrations/20261209190000_esign_cla.sql', 'utf8') + readFileSync('supabase/migrations/20261210220000_esign_room.sql', 'utf8'); const live = readFileSync('js/data/supabase-esign.js', 'utf8');
for (const fn of [...live.matchAll(/sb\.rpc\('([a-z_]+)'/g)].map((m) => m[1])) ok(fn === 'cancel_signature_request' || sql.includes(`create or replace function public.${fn}(`), `public.${fn} exists in the migration`);
const adapter = readFileSync('js/data/supabase-adapter.js', 'utf8');
ok(adapter.includes('Object.assign(a, esignSupabase({ sb, ok }))') && !adapter.includes('E-sign is not enabled on CLA Portal Live Test'), 'the live site uses CLA e-sign');
ok(!/Demo e-sign|DEMO e-signature/.test(readFileSync('js/pages/dealdocs.js', 'utf8') + readFileSync('js/pages/dealtaskform.js', 'utf8')), 'no demo e-sign wording left on the pages');
ok(/drop function if exists public\.sign_document/.test(sql) && /create or replace function public\.sign_document/i.test(readFileSync('supabase/rollbacks/20261209190000_esign_cla.sql', 'utf8')), 'the demo functions are dropped and the rollback restores them');

console.log(fail ? fail + ' failed' : 'esign passed');
if (fail) process.exit(1);
