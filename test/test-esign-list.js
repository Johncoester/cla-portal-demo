/* ESIGN-LIST (John Coester, test video Dec 10 2026 7:04 PM ET): the signing page lists this signer's signature requests on the same order
 * (Signed / Needs signing) and a click opens the next one, with no portal sign-in. Checks the panel and buttons, the edge function's 'hop'
 * action, the demo data rules (only the signer's own requests on that order) and the wiring. Database rules: test/test-esign-list-sql.sh. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { listPanel, myList, nextToSign, roomMessage, roomBody } from '../js/pages/esign-room.js';
import { handleRoom, checkBody } from '../supabase/functions/esign-room/logic.mjs';
import { newRoomToken } from '../js/data/esign-room.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const R1 = '11111111-1111-4111-8111-111111111111'; const R2 = '22222222-2222-4222-8222-222222222222'; const R3 = '33333333-3333-4333-8333-333333333333';
const list = [{ requestId: R1, docName: 'ALTA Seller.pdf', status: 'needs', current: true }, { requestId: R2, docName: 'Payoff <b>.pdf', status: 'needs', current: false },
  { requestId: R3, docName: 'Deed.pdf', status: 'signed', current: false }];

// panel
const p = String(listPanel({ myRequests: list }));
ok(p.includes('Your documents on this order') && p.includes('2 to sign'), 'the panel is titled and counts what is left to sign');
ok((p.match(/data-esr-item=/g) || []).length === 3, 'one row per request');
ok(p.includes(`data-esr-hop="${R2}"`) && !p.includes(`data-esr-hop="${R1}"`) && !p.includes(`data-esr-hop="${R3}"`), 'only another document that still needs signing is clickable');
ok(/ALTA Seller\.pdf<\/strong><span class="esr-li-st">Open now/.test(p) && /Deed\.pdf<\/strong><span class="esr-li-st">Signed/.test(p), 'statuses read Open now / Needs signing / Signed');
ok(p.includes('Payoff &lt;b&gt;.pdf') && !p.includes('<b>.pdf'), 'document names are escaped');
ok(String(listPanel({ myRequests: [list[0]] })) === '' && String(listPanel({})) === '', 'one document only: no panel');
ok(myList({ myRequests: [{ requestId: 'x', status: 'weird' }, null, list[0]] }).length === 1, 'odd rows are dropped');
ok(nextToSign({ myRequests: list }).requestId === R2 && nextToSign({ myRequests: [list[0], list[2]] }) === null, 'the next one is the first other document still to sign');

// screens
const ready = { status: 'ready', access: 'email', docName: 'ALTA Seller.pdf', fileNumber: 'MD-1', property: '1 Main', requestedByName: 'Pat', message: '', signer: { name: 'Sam', initials: 'S', consentAt: null }, fields: [], myRequests: list };
const rb = String(roomBody(ready));
ok(rb.includes('esr has-list') === false && rb.includes('class="esr esr-has-list"') && rb.includes('data-esr-list'), 'the signing page shows the panel');
ok(!String(roomBody({ ...ready, myRequests: [list[0]] })).includes('esr-has-list'), 'no panel, no side space');
const signed = String(roomMessage({ status: 'signed', dealId: 'deal-1', docName: 'ALTA Seller.pdf', myRequests: [{ ...list[0], status: 'signed' }, list[1]] }));
ok(signed.includes(`data-esr-hop="${R2}"`) && signed.includes('Sign the next document: Payoff'), 'already signed: offers the next document');
ok(signed.indexOf('Sign the next document') < signed.indexOf('Go to my portal'), 'the next document comes before Go to my portal');
ok(!String(roomMessage({ status: 'signed', dealId: 'deal-1', myRequests: [{ ...list[0], status: 'signed' }, list[2]] })).includes('Sign the next'), 'all signed: no next button');
ok(!String(roomMessage({ status: 'expired', dealId: 'deal-1', myRequests: list })).includes('data-esr-list'), 'an expired link shows no list');
const page = read('js/pages/esign-room.js');
ok(/const done = \{ \.\.\.v, myRequests: myList\(v\)\.map\(\(z\) => \(z\.current \? \{ \.\.\.z, status: 'signed' \}/.test(page) && /\$\{nextBtn\(done\)\}/.test(page), 'after Finish, this one shows Signed and the next is offered');

// edge function
const t = newRoomToken();
ok(checkBody({ action: 'hop', token: t, requestId: R2 }).requestId === R2, 'hop takes a request id');
ok(checkBody({ action: 'hop', token: t, requestId: 'x' }) === null && checkBody({ action: 'hop', token: t }) === null && checkBody({ action: 'hop', token: t, requestId: `${R2}' or 1=1` }) === null, 'a bad request id is refused before any lookup');
const hits = new Map(); const calls = [];
const deps = { sha256: async (s) => createHash('sha256').update(s).digest('hex'), gate: async (k) => { hits.set(k, (hits.get(k) || 0) + 1); return hits.get(k) <= 60; },
  open: async () => ({}), doc: async () => null, signedUrl: async () => null, finish: async () => ({}), decline: async () => ({}),
  hop: async (tok, id) => { calls.push([tok, id]); if (id === R3) { const e = new Error('That document is not one of yours to sign.'); e.code = 'P0001'; throw e; } return { token: 'N'.repeat(43) }; } };
const req = (body, origin = 'https://testportal.clatitle.com') => new Request('https://fn/esign-room', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.4' }, body: JSON.stringify(body) });
const call = async (b, o) => { const r = await handleRoom(req(b, o), deps); return { status: r.status, body: await r.json() }; };
let r = await call({ action: 'hop', token: t, requestId: R2 });
ok(r.status === 200 && r.body.token === 'N'.repeat(43) && calls[0][0] === t && calls[0][1] === R2, 'hop returns the new link from the database');
r = await call({ action: 'hop', token: t, requestId: R3 });
ok(r.status === 400 && r.body.error === 'That document is not one of yours to sign.', 'the database refusal is shown in plain words');
r = await call({ action: 'hop', token: t, requestId: R2 }, 'https://evil.example');
ok(r.status === 403, 'other websites cannot call it');
for (let i = 0; i < 60; i++) await call({ action: 'hop', token: t, requestId: R2 });
ok((await call({ action: 'hop', token: t, requestId: R2 })).status === 429, 'hop is rate-limited like every action');

// wiring
const link = read('js/pages/esign-link.js');
ok(/api\.hopSigningRoom\(token, b\.getAttribute\('data-esr-hop'\)\)/.test(link) && /location\.hash = `#\/sign\/\$\{t\}`/.test(link), 'a click asks the server, then opens the new link');
ok(/removeEventListener\('click', onHop\)/.test(link) && /unmount\(\) \{ off\(\); stop\(\); \}/.test(link), 'the click handler is removed when the page closes');
ok(/confirm\('Open the other document\? What you filled in on this one is not saved until you press Finish\.'\)/.test(link), 'leaving a half-filled document asks first');
ok(/max-width: 700px\)'\)\.matches\) root\.querySelectorAll\('\[data-esr-list\]'\)\.forEach\(\(d\) => d\.removeAttribute\('open'\)\)/.test(link), 'on a phone the list starts folded');
ok(/hopSigningRoom\(token, requestId\) \{ return \(await room\(sb, \{ action: 'hop', token, requestId \}\)\)\.token; \}/.test(read('js/data/supabase-esign.js')), 'the live adapter calls the edge function');
ok(/hop: \(token: string, requestId: string\) => rpc\('service_esign_room_hop', \{ p_token: token, p_request: requestId \}\)/.test(read('supabase/functions/esign-room/index.ts')), 'the edge function calls the service-role database function');
const mock = read('js/data/mock-part-esign-room.js');
ok(/async hopSigningRoom\(token, requestId\)/.test(mock) && /r\.dealId === cur\.dealId/.test(mock) && /q\.dealId !== f\.r\.dealId/.test(mock), 'demo data: same order only');
const sql = read('supabase/migrations/20261211020000_esign_list.sql');
ok(/join public\.signature_signers z on z\.request_id = r\.id and z\.profile_id = p_profile/.test(sql) && /r\.deal_id = c\.deal_id/.test(sql), 'database: only the signer\'s own requests on that order');
ok(/q\.deal_id <> src\.deal_id/.test(sql) && /perform private\.assert_esign_service\(\)/.test(sql), 'database: hop is same-order and edge-function only');
ok(read('supabase/rollbacks/20261211020000_esign_list.sql').includes('drop function if exists private.esign_room_hop(text, uuid)'), 'rollback included');
// the stylesheet's stamp moves with every CSS change (a pin on one exact number would break on each restamp, so check the shape and that the page loads that stylesheet)
ok(/const CSS = 'css\/esign-room\.css\?v=\d{12}'/.test(page) && /ESIGN-LIST: this signer's documents on the order/.test(read('css/esign-room.css')), 'the list styles are in the stylesheet the page loads, with a stamp');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('esign list passed');
