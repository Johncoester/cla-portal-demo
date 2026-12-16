// esign-room decision logic (ESIGN-ROOM, John Coester, Dec 10 2026: signing like DocuSign, straight from the email link).
// No service-role key and no network here: index.ts wires the Supabase service client; node tests call this file directly.
// The signer has no portal session. The long random token in the link is the credential for one signer and one document.
// ESIGN-ROOM-2: box values may be up to 100 characters (Text boxes).
// Actions: open (what the page shows), pdf (a 60-second download link for that one document), finish (sign), decline,
// hop (ESIGN-LIST: open another of the same signer's open requests on the same order; the database checks it and returns a fresh link).
// ESIGN-DONE: when the last signer finishes, the completed PDF is made (signatures, initials, dates and text drawn into their boxes, and a
// Certificate of Completion page), saved on the order, and the "Completed" emails are queued; the finish answer carries a 60-second link to it.
// done (the completed-document email link: the completed PDF, no sign-in, no code) and donepdf (from a signing link: the completed PDF of one
// of the link holder's own completed requests on the same order).
export const PORTAL_ORIGINS = ['https://testportal.clatitle.com', 'https://johncoester.github.io'];
export const GENERIC = 'This signing link is not valid. Please call C.L.A. Title & Escrow at a phone number you already know.';
export const BUSY = 'Too many tries. Wait a few minutes and open the link from your email again.';
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const ACTIONS = new Set(['open', 'pdf', 'finish', 'decline', 'hop', 'done', 'donepdf']);
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PDF_SECONDS = 60;
export const MAX_BODY = 600000;

export function corsFor(origin) {
  const headers = { 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
  const allow = PORTAL_ORIGINS.includes(origin);
  if (allow) headers['Access-Control-Allow-Origin'] = origin;
  return { allow, headers };
}
const json = (headers, status, body) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
// messages the database writes for people (P0001) are passed on; anything else becomes the generic line
const safeMessage = (e) => (e && e.code === 'P0001' && typeof e.message === 'string' && e.message.length < 300 ? e.message : 'Something went wrong. Please try again in a minute.');

export function checkBody(body) {
  if (!body || typeof body !== 'object') return null;
  const action = String(body.action || ''); const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!ACTIONS.has(action) || !TOKEN_RE.test(token)) return null;
  const out = { action, token };
  if (action === 'finish') {
    const p = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const values = p.values && typeof p.values === 'object' && !Array.isArray(p.values) ? Object.fromEntries(Object.entries(p.values).slice(0, 80).map(([k, v]) => [String(k).slice(0, 60), String(v).slice(0, 100)])) : {};
    out.payload = { consent: p.consent === true, typedName: String(p.typedName || '').slice(0, 80), initials: String(p.initials || '').slice(0, 4), method: String(p.method || '').slice(0, 10),
      style: p.style == null ? null : String(p.style).slice(0, 20), signatureImage: String(p.signatureImage || '').slice(0, 200001), initialsImage: p.initialsImage ? String(p.initialsImage).slice(0, 200001) : null, values };
  }
  if (action === 'decline') out.reason = String(body.reason || '').slice(0, 500);
  if (action === 'hop') { const id = typeof body.requestId === 'string' ? body.requestId.trim() : ''; if (!UUID_RE.test(id)) return null; out.requestId = id.toLowerCase(); }
  if (action === 'donepdf') { const id = typeof body.requestId === 'string' ? body.requestId.trim() : ''; if (id && !UUID_RE.test(id)) return null; out.requestId = id ? id.toLowerCase() : null; }
  return out;
}

// deps: { sha256(text), gate(key)->bool, open(token, ip, ua)->json, doc(token)->path|null, signedUrl(path, seconds)->url|null,
//         finish(token, payload, ip, ua)->json, decline(token, reason, ip, ua)->json, hop(token, requestId)->json,
//         complete(token)->{ name, path }|null (ESIGN-DONE: makes and saves the completed PDF once), doneOpen(token, ip, ua)->json, doneDoc(token, requestId)->{ name, path } }
//         (each RPC throws { code, message } on a database error)
export async function handleRoom(req, deps) {
  const origin = req.headers.get('origin') || '';
  const { allow, headers } = corsFor(origin);
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: origin && !allow ? 403 : 204, headers });
    if (req.method !== 'POST') return json(headers, 405, { error: GENERIC });
    if (origin && !allow) return json(headers, 403, { error: GENERIC });
    const len = Number(req.headers.get('content-length') || 0); if (len > MAX_BODY) return json(headers, 413, { error: 'That signature is too large. Draw it again a little smaller.' });
    const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 64) || 'unknown';
    const ua = String(req.headers.get('user-agent') || '').slice(0, 300);
    let raw; try { raw = await req.json(); } catch { return json(headers, 400, { error: GENERIC }); }
    const b = checkBody(raw);
    if (!(await deps.gate(await deps.sha256('esign-ip:' + ip)))) return json(headers, 429, { error: BUSY });
    if (!b) return json(headers, 400, { error: GENERIC });
    if (!(await deps.gate(await deps.sha256('esign-link:' + b.token)))) return json(headers, 429, { error: BUSY });
    try {
      if (b.action === 'open') {
        const view = await deps.open(b.token, ip, ua);
        // ESIGN-DONE: everyone signed but the completed copy was not made yet (it failed at Finish): make it now
        if (view && view.status === 'signed' && view.completePending === true && deps.complete) {
          try { const c = await deps.complete(b.token); if (c && c.name) { view.completed = { name: c.name }; view.completePending = false; } } catch { /* still pending; tried again next time */ }
        }
        return json(headers, 200, { ok: true, view });
      }
      if (b.action === 'done') {
        const view = await deps.doneOpen(b.token, ip, ua);
        if (!view || view.status !== 'ready' || !view.path) return json(headers, 200, { ok: true, view: { status: (view && view.status) || 'invalid' } });
        const url = await deps.signedUrl(view.path, PDF_SECONDS); if (!url) return json(headers, 502, { error: 'The document could not be opened. Reload the page to try again.' });
        const { path, ...rest } = view; void path;
        return json(headers, 200, { ok: true, view: rest, url });
      }
      if (b.action === 'donepdf') {
        const d = await deps.doneDoc(b.token, b.requestId); if (!d || !d.path) return json(headers, 404, { error: 'The completed document is not ready yet. Try again in a minute.' });
        const url = await deps.signedUrl(d.path, PDF_SECONDS); if (!url) return json(headers, 502, { error: 'The document could not be opened. Reload the page to try again.' });
        return json(headers, 200, { ok: true, name: d.name, url });
      }
      if (b.action === 'pdf') {
        const path = await deps.doc(b.token); if (!path) return json(headers, 404, { error: 'This signing link no longer works.' });
        const url = await deps.signedUrl(path, PDF_SECONDS); if (!url) return json(headers, 502, { error: 'The document could not be opened. Reload the page to try again.' });
        return json(headers, 200, { ok: true, url });
      }
      if (b.action === 'finish') {
        const result = await deps.finish(b.token, b.payload, ip, ua);
        // ESIGN-DONE: the last signer: make the completed PDF now and show it on their done screen
        if (result && result.allSigned && deps.complete) {
          try {
            const c = await deps.complete(b.token);
            if (c && c.path) result.completed = { name: c.name, url: await deps.signedUrl(c.path, PDF_SECONDS) };
          } catch { result.completePending = true; }
        }
        return json(headers, 200, { ok: true, result });
      }
      if (b.action === 'hop') { const r = await deps.hop(b.token, b.requestId); return json(headers, 200, { ok: true, token: r && typeof r.token === 'string' ? r.token : null }); }
      return json(headers, 200, { ok: true, result: await deps.decline(b.token, b.reason, ip, ua) });
    } catch (e) { return json(headers, 400, { error: safeMessage(e) }); }
  } catch { return json(headers, 500, { error: 'Something went wrong. Please try again in a minute.' }); }
}

// ESIGN-DONE: make the completed PDF once and save it on the order. deps: { rpc(fn, args), download(path)->Uint8Array, upload(path, bytes),
// remove(path), build(originalBytes, data)->Uint8Array (js/data/esign-done-pdf.js with pdf-lib), sha256Bytes(bytes)->hex, uuid() }
const SITE_FOLDER_RE = /^esign\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function makeComplete(deps) {
  return async function complete(token) {
    const d = await deps.rpc('service_esign_done_data', { p_token: token });
    if (!d) return null;
    if (d.doneDocumentId && d.donePath) return { name: d.doneName || 'Completed document', path: d.donePath };
    // the order's folder, or (CLA e-sign site, ESIGN-SITE-1: no order) the sender's own folder esign/<sender>
    const folder = UUID_RE.test(String(d.dealId || '')) ? String(d.dealId) : SITE_FOLDER_RE.test(String(d.siteFolder || '')) ? String(d.siteFolder) : '';
    if (!d.docPath || !folder) throw { code: 'P0001', message: 'The completed document could not be made.' };
    const original = await deps.download(d.docPath);
    const bytes = await deps.build(original, d);
    const id = deps.uuid(); const path = `${folder}/${id}/completed.pdf`;
    await deps.upload(path, bytes);
    let r;
    try { r = await deps.rpc('service_esign_done_save', { p_token: token, p_doc: id, p_path: path, p_size: bytes.length, p_sha256: await deps.sha256Bytes(bytes) }); }
    catch (e) { try { await deps.remove(path); } catch { /* left for clean-up */ } throw e; }
    if (r && r.created === false) { try { await deps.remove(path); } catch { /* another finish saved first */ } }
    return r ? { name: r.name, path: r.path } : null;
  };
}
