// TWO-STEP LOGIN (MFA-1, John Coester, Dec 14 2026: "Let's use Google"). Three places:
//   1. the sign-in screen that asks for the 6-digit code (or sets up Google Authenticator when an admin requires it) - gateHtml / mountGate
//   2. Profile Setting > Two-step login: turn it on or off for yourself - cardHtml / mountCard
//   3. Admin > Two-Step Login: who has set it up, reset a lost phone, and the "Require it for all CLA staff" switch - render
import { html, raw, $, $$, guard, toast, fmtDateTime, pill } from '../ui.js?v=202611161500';
import { APP_NAME, APP_LINKS, LOST_PHONE, STAFF_ROLES_NOTE, codeOk, canManageTwoStep } from '../data/two-step.js?v=202612151830';

const codeField = (name = 'code') => html`<label>6-digit code<input name="${name}" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]*" required style="max-width:10em" data-two-step-code></label>`;

// set-up steps: a QR code to scan (or the key to type in), then the first code
function setupHtml(e) {
  return html`<div data-two-step-setup>
    <ol class="stack small">
      <li>On your phone, install <strong>${APP_NAME}</strong> (free): <a href="${APP_LINKS.iphone}" target="_blank" rel="noopener">iPhone</a> · <a href="${APP_LINKS.android}" target="_blank" rel="noopener">Android</a>.</li>
      <li>Open it, tap <strong>+</strong>, then <strong>Scan a QR code</strong>, and scan this code.${e.qr ? '' : ' (Or choose "Enter a setup key".)'}</li>
      <li>Type the 6-digit code it shows for <strong>CLA Title Portal</strong> below.</li>
    </ol>
    ${e.qr ? html`<p><img src="${e.qr}" alt="QR code for ${APP_NAME}" width="200" height="200" data-two-step-qr style="background:#fff;padding:8px;border:1px solid #ccc;border-radius:6px"></p>` : ''}
    <p class="small">Can't scan it? In ${APP_NAME} choose <strong>Enter a setup key</strong>, name it CLA Title Portal, and type this key:<br><code data-two-step-secret style="word-break:break-all;font-size:1.05em">${e.secret}</code></p>
  </div>`;
}

// 1. sign-in screen
export function gateHtml(gate) {
  const setup = gate.step === 'setup';
  return html`<div class="login-page" data-two-step-gate="${gate.step}"><div class="login-card"><img class="login-logo" src="assets/img/login-logo-new.png" alt="CLA Title">
    <h2>Two-step login</h2>
    ${setup ? html`<p>CLA Title requires two-step login for staff. It keeps your account safe even if someone learns your password. It takes about two minutes.</p>
        <div data-two-step-start><button type="button" class="m-btn" data-two-step-begin>Set up ${APP_NAME}</button></div>`
      : html`<p>Open <strong>${APP_NAME}</strong> on your phone and enter the 6-digit code for <strong>CLA Title Portal</strong>.</p>`}
    <form id="two-step-form" class="stack" ${setup ? raw('hidden') : ''}>${codeField()}<p class="err-text" data-form-err role="alert"></p><button class="m-btn" type="submit">Verify</button></form>
    <p class="muted small">${LOST_PHONE}</p>
    <p class="small"><a href="#" data-two-step-signout>Sign out</a></p></div></div>`;
}
export function mountGate(root, api, gate, { done, signOut }) {
  let factorId = gate.factorId || null;
  const f = $('#two-step-form', root); const err = $('[data-form-err]', root);
  const begin = $('[data-two-step-begin]', root);
  if (begin) begin.addEventListener('click', guard(async () => {
    begin.disabled = true; const e = await api.twoStepEnroll(); factorId = e.factorId;
    const box = $('[data-two-step-start]', root); box.innerHTML = setupHtml(e).toString(); f.hidden = false; f.elements.code.focus();
  }));
  f.addEventListener('submit', guard(async (ev) => {
    ev.preventDefault(); err.textContent = ''; const code = f.elements.code.value;
    if (!codeOk(code)) { err.textContent = `Enter the 6-digit code from ${APP_NAME}.`; return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try { await api.twoStepVerify(factorId, code); done(); } catch (ex) { err.textContent = ex.message; b.disabled = false; f.elements.code.select(); }
  }));
  $('[data-two-step-signout]', root).addEventListener('click', guard(async (ev) => { ev.preventDefault(); await signOut(); }));
}

// 2. Profile Setting card
export function cardHtml(st) {
  return html`<div class="card" data-two-step-card="${st.enrolled ? 'on' : 'off'}"><h3>Two-step login</h3>
    ${st.enrolled ? html`<p>${pill('On', 'ok')} Each sign-in asks for a 6-digit code from ${APP_NAME} on your phone.</p>
        ${st.required ? html`<p class="muted small" data-two-step-required>CLA Title requires it for staff, so it stays on. ${LOST_PHONE}</p>`
          : html`<p><button type="button" class="ghost" data-two-step-off>Turn off two-step login</button></p>`}`
      : html`<p>${pill('Off')} Add a second step to your sign-in: after your password, a 6-digit code from ${APP_NAME} on your phone. Someone who learns your password still cannot get in.</p>
        <div data-two-step-start><button type="button" class="m-btn" data-two-step-begin>Turn on two-step login</button></div>
        <form id="two-step-card-form" class="stack" hidden>${codeField()}<p class="err-text" data-form-err role="alert"></p><button class="m-btn" type="submit">Verify and turn on</button></form>`}
  </div>`;
}
export function mountCard(root, api, refresh) {
  const off = $('[data-two-step-off]', root);
  if (off) off.addEventListener('click', guard(async () => { if (!confirm('Turn off two-step login? Your account will be protected by your password only.')) return; await api.twoStepTurnOff(); toast('Two-step login is off'); refresh(); }));
  const begin = $('[data-two-step-begin]', root); const f = $('#two-step-card-form', root); if (!begin || !f) return;
  let factorId = null;
  begin.addEventListener('click', guard(async () => { begin.disabled = true; const e = await api.twoStepEnroll(); factorId = e.factorId;
    $('[data-two-step-start]', root).innerHTML = setupHtml(e).toString(); f.hidden = false; f.elements.code.focus(); }));
  f.addEventListener('submit', guard(async (ev) => { ev.preventDefault(); const err = $('[data-form-err]', f); err.textContent = ''; const code = f.elements.code.value;
    if (!codeOk(code)) { err.textContent = `Enter the 6-digit code from ${APP_NAME}.`; return; }
    try { await api.twoStepVerify(factorId, code); toast('Two-step login is on'); refresh(); } catch (ex) { err.textContent = ex.message; } }));
}

// 3. Admin > Two-Step Login
export async function render({ api, user, refresh }) {
  if (!canManageTwoStep(user) || !api.listStaffTwoStep) throw new Error('That page does not exist.');
  let rows = []; let failed = '';
  try { rows = await api.listStaffTwoStep(); } catch (e) { failed = e.message; }
  const me = api.twoStepStatus ? await api.twoStepStatus().catch(() => null) : null;
  const required = rows.length ? rows[0].staffRequired : false; const missing = rows.filter((r) => !r.enrolled);
  const name = (r) => `${r.firstName || ''} ${r.lastName || ''}`.trim() || r.email;
  const tr = (r) => html`<tr data-two-step-row="${r.profileId}" data-two-step-state="${r.enrolled ? 'on' : 'off'}"><td><strong>${name(r)}</strong><br><span class="muted small">${r.email}</span></td><td>${r.role}</td>
    <td>${r.enrolled ? pill('Set up', 'ok') : pill('Not set up', 'warn')}${r.enrolledAt ? html`<br><span class="muted small">since ${fmtDateTime(r.enrolledAt)}</span>` : ''}</td>
    <td class="nowrap">${r.lastResetAt ? fmtDateTime(r.lastResetAt) : ''}</td>
    <td>${r.enrolled ? html`<button type="button" class="ghost" data-two-step-reset="${r.profileId}" data-name="${name(r)}">Reset (lost phone)</button>` : ''}</td></tr>`;
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Two-Step Login</h2></div>
    <p class="notice info">Two-step login asks for a 6-digit code from ${APP_NAME} after the password, so a stolen password alone cannot get into the portal. Staff set it up under Profile Setting, or at their next sign-in once it is required. ${STAFF_ROLES_NOTE}</p>
    ${failed ? html`<p class="notice warn" role="alert" data-two-step-error>Two-step login status didn't load: ${failed}</p>` : html`
    <div class="card" data-two-step-switch="${required ? 'on' : 'off'}"><h3>Require two-step login for all CLA staff</h3>
      <p>${required ? html`${pill('On', 'ok')} Staff cannot see or change anything until they enter their code.` : html`${pill('Off')} Staff may set it up, but are not made to.`}</p>
      ${!required && missing.length ? html`<p class="notice warn small" data-two-step-missing>${missing.length} staff ${missing.length === 1 ? 'has' : 'have'} not set it up yet. When you turn this on, they will be asked to set it up at their next sign-in before they can do anything else.</p>` : ''}
      ${!required && me && me.level !== 'aal2' ? html`<p class="small" data-two-step-self>First set up two-step login on your own account (Profile Setting) and sign in again with the code, so you cannot lock yourself out.</p>` : ''}
      <button type="button" class="${required ? 'ghost' : 'm-btn'}" data-two-step-toggle="${required ? 'off' : 'on'}" ${!required && me && me.level !== 'aal2' ? raw('disabled') : ''}>${required ? 'Turn off the requirement' : 'Require two-step login for staff'}</button></div>
    <p data-two-step-counts><strong>${rows.length - missing.length}</strong> of ${rows.length} staff have set it up.</p>
    <div class="tbl-wrap"><table class="tbl striped" data-two-step-table><thead><tr><th>Staff member</th><th>Role</th><th>Two-step login</th><th>Last reset</th><th></th></tr></thead><tbody>${rows.map(tr)}</tbody></table></div>`}`;
  return { title: 'Two-Step Login', crumbs: [['Two-Step Login']], body, mount(root) {
    const t = $('[data-two-step-toggle]', root);
    if (t) t.addEventListener('click', guard(async () => { const on = t.dataset.twoStepToggle === 'on';
      if (!confirm(on ? `Require two-step login for all CLA staff?${missing.length ? ` ${missing.length} staff will have to set it up at their next sign-in.` : ''}` : 'Stop requiring two-step login for staff? People who set it up keep using it.')) return;
      await api.setStaffTwoStepRequired(on); toast(on ? 'Two-step login is now required for staff' : 'Two-step login is no longer required'); refresh(); }));
    $$('[data-two-step-reset]', root).forEach((b) => b.addEventListener('click', guard(async () => {
      const why = prompt(`Reset two-step login for ${b.dataset.name}? They will set it up again at their next sign-in.\n\nWhy? (for example "new phone")`); if (why == null) return;
      await api.resetTwoStep(b.dataset.twoStepReset, why); toast(`Two-step login reset for ${b.dataset.name}`); refresh(); })));
  } };
}
