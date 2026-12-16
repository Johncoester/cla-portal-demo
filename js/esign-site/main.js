// CLA e-sign site (ESIGN-SITE-1, John Coester, Dec 15 2026): esign.html. Sign in, upload a PDF, place the Sign here boxes (the portal's
// own prepare step), email it to anyone for signature, follow it, download the completed copy and its certificate. Admins also see
// everyone's documents and invite or remove users. Signers sign on the portal's signing page through their emailed link.
import { html, raw, $, $$, toText, toast, guard, modal, closeModal, fmtDateTime, fmtSize, pill } from '../ui.js?v=202611161500';
import { sendRecipients } from '../data/esign-recipients.js?v=202612141900';
import { createSiteApi } from './site-api.js?v=202612152030';
import { SITE_NAME, parseRoute, pdfProblem, statusOf, signerLine, canCancel, documentRows, inviteProblem, passwordProblem, bytesToDataUrl, boxesFrom } from './site-data.js?v=202612152030';

const root = () => document.getElementById('site');
const el = (form, name) => form.querySelector(`[name="${name}"]`);   // a form's field by name
let api = null; let me = null; let recovering = false;

const logo = html`<img class="es-logo login-logo" src="assets/img/login-logo-new.png" alt="C.L.A. Title & Escrow">`;
const card = (inner) => html`<div class="login-page es-login"><div class="login-card">${logo}<h2>${SITE_NAME}</h2>${inner}</div></div>`;
const show = (body) => { root().innerHTML = toText(body); };
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = name || 'document.pdf'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ---- signed out: sign in, forgot password, invite, new password, two-step code
function loginPage(note = '') {
  show(card(html`${note ? html`<p class="es-note" data-es-note>${note}</p>` : ''}<p class="muted">Sign in with the email and password for your CLA e-sign or CLA portal login.</p>
    <form id="es-login" class="stack" novalidate><label>Email<input name="email" type="email" autocomplete="username" required></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="err-text" data-err role="alert"></p><button class="m-btn" type="submit">Sign in</button></form>
    <p><button type="button" class="link-btn" data-forgot>Forgot password?</button></p>
    <form id="es-reset" class="stack" hidden novalidate><label>Email for the reset link<input name="email" type="email" required></label>
      <p class="err-text" data-reset-err role="alert"></p><button class="ghost" type="submit">Email me a reset link</button></form>`));
  const f = $('#es-login'); const err = $('[data-err]');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; const email = el(f, 'email').value.trim(); const pw = el(f, 'password').value;
    if (!email || !pw) { err.textContent = 'Enter your email and password.'; return; }
    const b = $('button[type=submit]', f); b.disabled = true; b.textContent = 'Signing in...';
    try { await api.signIn(email, pw); go('#/'); } catch (ex) { err.textContent = ex.message; b.disabled = false; b.textContent = 'Sign in'; }
  });
  $('[data-forgot]').addEventListener('click', () => { const r = $('#es-reset'); r.hidden = !r.hidden; });
  $('#es-reset').addEventListener('submit', async (e) => {
    e.preventDefault(); const r = e.target; const re = $('[data-reset-err]'); re.textContent = '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el(r, 'email').value.trim())) { re.textContent = 'Enter a valid email address.'; return; }
    try { await api.requestReset(el(r, 'email').value); $('button', r).textContent = 'Reset email sent: check your inbox'; $('button', r).disabled = true; }
    catch (ex) { re.textContent = ex.message; }
  });
}

function newPasswordPage({ title, intro, onSave }) {
  show(card(html`<p class="muted">${intro}</p><form id="es-pw" class="stack" novalidate>
    <label>New password<input name="pw" type="password" autocomplete="new-password" minlength="8" required></label>
    <label>Type it again<input name="again" type="password" autocomplete="new-password" minlength="8" required></label>
    <p class="err-text" data-err role="alert"></p><button class="m-btn" type="submit">${title}</button></form>`));
  const f = $('#es-pw'); const err = $('[data-err]');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; const p = passwordProblem(el(f, 'pw').value, el(f, 'again').value);
    if (p) { err.textContent = p; return; }
    const b = $('button', f); b.disabled = true;
    try { await onSave(el(f, 'pw').value); } catch (ex) { err.textContent = ex.message; b.disabled = false; }
  });
}

function invitePage(token) {
  if (!token) { loginPage('This invite link is not complete. Open the link from your invite email again, or ask the person who invited you to send a new one.'); return; }
  newPasswordPage({ title: 'Set my password', intro: 'Welcome to CLA e-sign. Choose a password for your new login (at least 8 characters).',
    onSave: async (pw) => { await api.acceptInvite(token, pw); history.replaceState(null, '', location.pathname + '#/login'); loginPage('Your password is set. Sign in with your email and the password you just chose.'); } });
}

function codePage(factorId) {
  show(card(html`<p class="muted">You turned on two-step login. Enter the 6-digit code from Google Authenticator on your phone.</p>
    <form id="es-code" class="stack" novalidate><label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
    <p class="err-text" data-err role="alert"></p><button class="m-btn" type="submit">Continue</button> <button class="ghost" type="button" data-out>Sign out</button></form>`));
  $('#es-code').addEventListener('submit', async (e) => {
    e.preventDefault(); const err = $('[data-err]'); err.textContent = '';
    try { await api.enterCode(factorId, el(e.target, 'code').value); render(); } catch (ex) { err.textContent = ex.message; }
  });
  $('[data-out]').addEventListener('click', async () => { await api.signOut(); go('#/login'); });
}

// ---- signed in
function shell(active, body) {
  const tab = (key, label, href) => html`<a href="${href}" class="es-tab ${active === key ? 'on' : ''}" ${active === key ? raw('aria-current="page"') : ''}>${label}</a>`;
  return html`<header class="es-top">${logo}<strong class="es-name">${SITE_NAME}</strong>
      <nav class="es-tabs" aria-label="CLA e-sign">${tab('mine', 'My documents', '#/')}${me.admin ? html`${tab('all', 'Everyone\'s documents', '#/all')}${tab('users', 'Users', '#/users')}` : ''}</nav>
      <span class="es-me muted small">${me.firstName} ${me.lastName}</span><button class="ghost small" type="button" data-signout>Sign out</button></header>
    <main class="es-main">${body}</main>`;
}
const wireShell = () => { const b = $('[data-signout]'); if (b) b.addEventListener('click', guard(async () => { await api.signOut(); me = null; go('#/login'); })); };

function requestCell(r) {
  const [label, tone] = statusOf(r);
  return html`<div class="es-req" data-req="${r.id}">${pill(label, tone)} <span class="muted small">sent ${fmtDateTime(r.requestedAt)}${r.signingOrder ? ' · signing order' : ''}</span>
    <ul class="es-signers">${(r.signers || []).map((s) => html`<li><strong>${s.name}</strong> <span class="muted small">${signerLine(s, fmtDateTime)}</span></li>`)}</ul>
    <div class="es-actions">${r.signedDocumentPath ? html`<button class="m-btn small" type="button" data-dl="${r.signedDocumentPath}" data-name="${(r.docName || 'document').replace(/\.pdf$/i, '')} - Completed.pdf">Download signed copy</button>` : ''}
      <button class="ghost small" type="button" data-cert="${r.id}">Certificate</button>
      ${canCancel(r) ? html`<button class="ghost small danger" type="button" data-cancel="${r.id}">Cancel request</button>` : ''}</div></div>`;
}

function docsTable(rows, { everyone = false } = {}) {
  if (!rows.length) return html`<p class="muted es-empty" data-es-empty>${everyone ? 'Nobody has uploaded a document yet.' : 'No documents yet. Press Send a document to upload a PDF and send it for signature.'}</p>`;
  return html`<table class="tbl es-docs"><thead><tr><th>Document</th>${everyone ? html`<th>Owner</th>` : ''}<th>Signatures</th><th></th></tr></thead><tbody>
    ${rows.map((d) => html`<tr data-doc="${d.id}"><td data-label="Document"><strong>${d.name}</strong><br><span class="muted small">${fmtSize(d.size)} · uploaded ${fmtDateTime(d.uploadedAt)}</span></td>
      ${everyone ? html`<td data-label="Owner">${d.ownerName}</td>` : ''}
      <td data-label="Signatures">${d.requests.length ? d.requests.map(requestCell) : html`<span class="muted small">Not sent yet</span>`}</td>
      <td class="nowrap"><button class="ghost small" type="button" data-dl="${d.path}" data-name="${d.name}">Download</button>
        ${!everyone && d.ownerId === me.id ? html` <button class="ghost small" type="button" data-send="${d.id}" data-path="${d.path}" data-name="${d.name}">Send for signature</button>` : ''}</td></tr>`)}
    </tbody></table>`;
}

async function docsPage(everyone) {
  const ov = await api.overview(everyone);
  const rows = documentRows(ov);
  show(shell(everyone ? 'all' : 'mine', html`<div class="es-head"><h1>${everyone ? 'Everyone\'s documents' : 'My documents'}</h1>
      ${everyone ? '' : html`<label class="m-btn es-upload">Send a document<input type="file" accept="application/pdf,.pdf" data-upload hidden></label>`}</div>
    ${everyone ? html`<p class="muted small">Every CLA e-sign user's documents. Only CLA e-sign administrators see this page.</p>` : html`<p class="muted small">Upload a PDF, place the Sign here boxes, and each person gets an email with their own signing link. Only you and CLA e-sign administrators can see your documents.</p>`}
    ${docsTable(rows, { everyone })}`));
  wireShell(); wireDocs();
}

function wireDocs() {
  const up = $('[data-upload]');
  if (up) up.addEventListener('change', guard(async () => {
    const file = up.files && up.files[0]; up.value = '';
    const p = pdfProblem(file); if (p) { toast(p, 'err'); return; }
    toast('Uploading...');
    const doc = await api.uploadPdf(file);
    await sendFlow(doc);
  }));
  $$('[data-dl]').forEach((b) => b.addEventListener('click', guard(async () => download(await api.fileBytes(b.dataset.dl), b.dataset.name))));
  $$('[data-send]').forEach((b) => b.addEventListener('click', guard(async () => {
    const bytes = await api.fileBytes(b.dataset.path);
    const { sha256Hex } = await import('./site-data.js?v=202612152030');
    await sendFlow({ id: b.dataset.send, name: b.dataset.name, bytes, sha: await sha256Hex(bytes) });
  })));
  $$('[data-cancel]').forEach((b) => b.addEventListener('click', guard(async () => {
    if (!confirmBox('Cancel this signature request? The signing links stop working.')) return;
    await api.cancel(b.dataset.cancel); toast('Request cancelled.'); render();
  })));
  $$('[data-cert]').forEach((b) => b.addEventListener('click', guard(async () => certificate(await api.certificate(b.dataset.cert)))));
}
const confirmBox = (msg) => (typeof globalThis.confirm === 'function' ? globalThis.confirm(msg) : true);

// the send step: an optional message, then the portal's prepare step (place boxes, add each recipient by name and email), then send
async function sendFlow(doc) {
  const m = modal('Send for signature', html`<form id="es-send" class="stack"><p><strong>${doc.name}</strong></p>
    <label>Message to the signers (optional)<textarea name="message" rows="3" maxlength="500" placeholder="Please review and sign."></textarea></label>
    <p class="muted small">Next you place the Sign here, Initial, Date and Text boxes and add who signs each one (name and email). Nobody needs an account to sign.</p>
    <p class="err-text" data-err role="alert"></p><div><button class="m-btn" type="submit">Next: place fields</button> <button class="ghost" type="button" data-close>Cancel</button></div></form>`);
  const f = $('#es-send', m); const err = $('[data-err]', m); let placed = []; let recips = []; let ordered = false;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; const btn = $('button[type=submit]', f); btn.disabled = true; btn.textContent = 'Opening...';
    try {
      const { prepareFields } = await import('../pages/esign-prepare.js?v=202612152030');
      m.style.display = 'none';
      const done = await prepareFields({ doc, signers: recips, contacts: [], allowManual: true, noBook: true, content: { dataUrl: bytesToDataUrl(doc.bytes) }, initial: placed, signingOrder: ordered });
      m.style.display = '';
      if (!done) { btn.disabled = false; btn.textContent = 'Next: place fields'; return; }
      placed = done.fields; recips = done.recipients; ordered = done.signingOrder; btn.textContent = 'Sending...';
      await api.send(doc.id, { recipients: sendRecipients(done.recipients, done.fields, done.signingOrder), fields: boxesFrom(done.fields), signingOrder: done.signingOrder,
        message: el(f, 'message').value, sha: doc.sha });
      closeModal(); toast(done.signingOrder ? 'Sent. The first signer gets their email now; each next signer when the one before finishes.' : 'Sent. Each signer gets an email with their own signing link.');
      render();
    } catch (ex) { m.style.display = ''; err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Next: place fields'; }
  });
}

function certificate(c) {
  modal('Certificate', html`<div class="es-cert" data-es-cert><p><strong>${c.docName}</strong><br><span class="muted small">Request ${c.envelopeId || c.id} · sent by ${c.requestedByName} ${fmtDateTime(c.requestedAt)}</span></p>
    <table class="tbl"><thead><tr><th>Signer</th><th>Status</th></tr></thead><tbody>${(c.evidence || []).map((s) => html`<tr><td>${s.name}<br><span class="muted small">${s.email || ''}</span></td>
      <td>${signerLine(s, fmtDateTime)}${s.ip ? html`<br><span class="muted small">IP ${s.ip}</span>` : ''}</td></tr>`)}</tbody></table>
    <h4>Signing record</h4><ul class="es-events">${(c.events || []).map((v) => html`<li><span class="muted small">${fmtDateTime(v.at)}</span> ${v.detail}</li>`)}</ul></div>`, { wide: true });
}

async function usersPage() {
  const u = await api.users();
  show(shell('users', html`<div class="es-head"><h1>Users</h1></div>
    <form id="es-invite" class="es-invite" novalidate><h2>Invite someone</h2>
      <p class="muted small">They get an email to choose a password. Someone who already has a CLA portal login is added at once and signs in with it.</p>
      <div class="es-row"><label>Email<input name="email" type="email" required></label><label>First name<input name="first"></label><label>Last name<input name="last"></label></div>
      <p class="err-text" data-err role="alert"></p><button class="m-btn" type="submit">Send invite</button></form>
    <h2>People who can use CLA e-sign</h2>
    <table class="tbl es-users"><thead><tr><th>Name</th><th>Email</th><th>Documents</th><th></th></tr></thead><tbody>${u.users.map((p) => html`<tr data-user="${p.id}">
      <td data-label="Name">${p.name}${p.admin ? html` ${pill('Admin', 'info')}` : ''}</td><td data-label="Email">${p.email}</td><td data-label="Documents">${p.documents}</td>
      <td class="nowrap">${p.id === me.id ? html`<span class="muted small">You</span>` : html`<button class="ghost small" type="button" data-admin="${p.id}" data-on="${p.admin ? '' : '1'}" data-name="${p.name}">${p.admin ? 'Remove admin' : 'Make admin'}</button>
        <button class="ghost small danger" type="button" data-remove="${p.id}" data-name="${p.name}">Remove</button>`}</td></tr>`)}</tbody></table>
    <p class="muted small">An administrator sees every user's documents and manages this list. Only people on this list can use CLA e-sign; a portal login alone is not enough.</p>
    ${u.invites.length ? html`<h2>Invites not used yet</h2><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Invited</th><th></th></tr></thead><tbody>
      ${u.invites.map((i) => html`<tr><td data-label="Name">${i.name}</td><td data-label="Email">${i.email}</td><td data-label="Invited">${fmtDateTime(i.invitedAt)}</td>
        <td><button class="ghost small" type="button" data-revoke="${i.id}">Cancel invite</button></td></tr>`)}</tbody></table>` : ''}`));
  wireShell();
  const f = $('#es-invite'); const err = $('[data-err]', f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const v = { email: el(f, 'email').value.trim(), firstName: el(f, 'first').value.trim() };
    const p = inviteProblem(v, { needName: false }); if (p) { err.textContent = p; return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const r = await api.invite(v.email, v.firstName, el(f, 'last').value.trim());
      toast(r.added ? `${r.name} can now use CLA e-sign. They were emailed where to sign in.` : `Invite sent to ${v.email}.`); render();
    } catch (ex) { err.textContent = ex.message; b.disabled = false; }   // what was typed stays in the form
  });
  $$('[data-remove]').forEach((b) => b.addEventListener('click', guard(async () => {
    if (!confirmBox(`Remove ${b.dataset.name} from CLA e-sign? Their documents are kept and you can still see them.`)) return;
    await api.removeUser(b.dataset.remove); toast('Removed.'); render();
  })));
  $$('[data-admin]').forEach((b) => b.addEventListener('click', guard(async () => {
    const on = !!b.dataset.on;
    if (on && !confirmBox(`Make ${b.dataset.name} an administrator? They will see every user's documents, including HR files and NDAs.`)) return;
    await api.setAdmin(b.dataset.admin, on); toast(on ? `${b.dataset.name} is now an administrator.` : `${b.dataset.name} is no longer an administrator.`); render();
  })));
  $$('[data-revoke]').forEach((b) => b.addEventListener('click', guard(async () => { await api.revokeInvite(b.dataset.revoke); toast('Invite cancelled.'); render(); })));
}

export async function render() {
  const route = parseRoute(location.hash);
  try {
    if (recovering) { newPasswordPage({ title: 'Save new password', intro: 'Choose a new password for your login.', onSave: async (pw) => { await api.updatePassword(pw); recovering = false; toast('Password changed.'); go('#/'); } }); return; }
    if (route.page === 'invite') { invitePage(route.token); return; }
    const s = await api.session();
    if (!s) { if (route.page !== 'login') history.replaceState(null, '', location.pathname + '#/login'); loginPage(); return; }
    const factor = await api.codeNeeded(); if (factor) { codePage(factor); return; }
    me = await api.me();
    if (!me || !me.member) {
      show(card(html`<p data-es-denied>You do not have access to ${SITE_NAME} yet. Ask a CLA Title administrator to invite you.</p><button class="ghost" type="button" data-out>Sign out</button>`));
      $('[data-out]').addEventListener('click', async () => { await api.signOut(); go('#/login'); }); return;
    }
    if (route.page === 'login') { history.replaceState(null, '', location.pathname + '#/'); }
    if ((route.page === 'all' || route.page === 'users') && !me.admin) { history.replaceState(null, '', location.pathname + '#/'); await docsPage(false); return; }
    if (route.page === 'users') await usersPage(); else await docsPage(route.page === 'all');
  } catch (e) {
    show(card(html`<p class="err-text" role="alert">${e.message || 'Something went wrong.'}</p><button class="m-btn" type="button" data-retry>Try again</button>`));
    $('[data-retry]').addEventListener('click', () => render());
  }
}

export async function start(cfg = globalThis.CLA_PORTAL_CONFIG || {}, makeApi = createSiteApi) {
  api = await makeApi(cfg);
  api.onRecovery(() => { recovering = true; render(); });
  globalThis.addEventListener('hashchange', () => render());
  await render();
  return api;
}
