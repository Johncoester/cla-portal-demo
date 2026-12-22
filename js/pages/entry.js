import { raw, html, $, guard, options, esc } from '../ui.js?v=202611161500';
import { roleLabel, fileRolesLabel, isOutside, accountTypeLabel } from '../data/constants.js?v=202612080470';
import { devPickerOn, PLAIN_URL_NOTICE } from '../data/locked-links.js?v=202612171215';
import { clearSessionWs } from '../workspace.js?v=202612151830';
import { readSavedFileReturn, agentAfterLoginHash } from '../data/agent-open-tasks.js?v=202612210800';
import { enhancePasswordFields } from '../data/password-toggle.js?v=202611310300';

export async function render({ api, go }) {
  // Supabase mode is a real login. No person picker, no ?as= identity, no sign-up.
  if (api.mode === 'supabase') {
    const recovery = sessionStorage.getItem('cla-portal-recovery') === '1';
    const prefill = new URLSearchParams((location.hash || '').split('?')[1] || '').get('email') || '';
    const card = (inner) => html`<div class="login-page" data-supabase-login><div class="login-card"><img class="login-logo" src="assets/img/login-logo-new.png" alt="CLA Portal Live Test"><h2 data-site-name="CLA Portal Live Test">CLA Portal Live Test</h2><p class="dev-banner" data-test-environment>TEST ENVIRONMENT &middot; FAKE DATA ONLY</p>${inner}</div></div>`;
    const body = recovery
      ? card(html`<p>Choose a new password for CLA Portal Live Test. Registration is closed.</p><form id="new-password" class="stack" data-new-password><label>New password <span class="req" aria-hidden="true">*</span><input name="password" type="password" autocomplete="new-password" required minlength="8"></label><p class="err-text" data-form-err></p><button class="m-btn" type="submit">Save password</button></form>`)
      : card(html`<p>Registration is closed. Sign in with the login an administrator provisioned.</p><form id="login-form" class="stack" data-login-email="${prefill}"><label>Email <span class="req" aria-hidden="true">*</span><input name="email" type="email" autocomplete="username" required value="${prefill}"></label><label>Password <span class="req" aria-hidden="true">*</span><input name="password" type="password" autocomplete="current-password" required></label><p class="err-text" data-form-err></p><button class="m-btn" type="submit">Sign in</button></form><p><button type="button" class="linkish" data-forgot>Forgot password</button></p><form id="reset-form" class="stack" data-reset-form hidden><label>Email <span class="req" aria-hidden="true">*</span><input name="email" type="email" autocomplete="username" required value="${prefill}"></label><p class="muted small">If this email has a login, a reset message is on its way. It opens CLA Portal Live Test.</p><button class="m-btn" type="submit">Send reset email</button></form>`);
    return { title: '', body, mount(root) { wireLogin(root, api, go); } };
  }
  // NO PICKER ON THE PUBLIC DEMO (John, Nov 4): without the test-harness flag the plain URL shows only the notice; nobody can pick a fake user here
  if (!devPickerOn()) return { title: '', body: raw(`<div class="login-page" data-test-portal-notice><div class="login-card"><img class="login-logo" src="assets/img/login-logo-new.png" alt="CLA Portal Live Test"><h2 data-site-name="CLA Portal Live Test">CLA Portal Live Test</h2><p class="dev-banner" data-test-environment>TEST ENVIRONMENT &middot; FAKE DATA ONLY</p><p data-notice-text>${PLAIN_URL_NOTICE}</p></div></div>`) };
  const users = await api.listDevUsers();
  const wanted = (new URLSearchParams((location.hash || '').split('?')[1] || '').get('email') || '').trim().toLowerCase();
  const picked = wanted ? users.find((u) => String(u.email || '').toLowerCase() === wanted) : null;
  const tpl = await (await fetch('partials/entry.html?v=202611070139')).text();
  const opts = options(users, picked ? picked.id : '', (x) => `${x.firstName} ${x.lastName} \u2014 ${isOutside(x.role) ? accountTypeLabel(x) : roleLabel(x)}`, (x) => x.id);
  const body = raw(tpl.replace('</select>', opts.toString() + '</select>').replace('<form id="pickform"', `<form id="pickform" data-login-email="${esc(picked ? picked.email : '')}"`));
  return { title: 'Welcome', body, mount: (root) => wire(root, api, go) };
}

async function goAfterLogin(api, go, signed) {
  const user = (signed && signed.role) ? signed : (api.getSession ? await api.getSession() : signed);
  const dest = (await agentAfterLoginHash(api, user, readSavedFileReturn({ consume: true }))) || '#/dashboard';
  go(dest.startsWith('#') ? dest.slice(1) : dest);
}

function wireLogin(root, api, go) {
  enhancePasswordFields(root);
  const login = $('#login-form', root);
  if (login) login.addEventListener('submit', guard(async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const err = $('[data-form-err]', root); err.textContent = '';
    let signed;
    try { signed = await api.signIn(String(f.get('email') || ''), String(f.get('password') || '')); } catch (ex) { err.textContent = ex.message; throw ex; }
    clearSessionWs();
    await goAfterLogin(api, go, signed);
  }));
  const forgot = $('[data-forgot]', root); const reset = $('#reset-form', root);
  if (forgot && reset) forgot.addEventListener('click', () => { reset.hidden = !reset.hidden; });
  if (reset) reset.addEventListener('submit', guard(async (e) => {
    e.preventDefault(); const err = $('[data-form-err]', root); if (err) err.textContent = '';
    await api.requestPasswordReset(new FormData(e.target).get('email'));
    reset.querySelector('button').textContent = 'Reset email requested';
  }));
  const fresh = $('#new-password', root);
  if (fresh) fresh.addEventListener('submit', guard(async (e) => {
    e.preventDefault(); const err = $('[data-form-err]', root); err.textContent = '';
    let signed;
    try { signed = await api.updatePassword(new FormData(e.target).get('password')); } catch (ex) { err.textContent = ex.message; throw ex; }
    sessionStorage.removeItem('cla-portal-recovery'); clearSessionWs();
    await goAfterLogin(api, go, signed);
  }));
}

function wire(root, api, go) {
  $('#pickform', root).addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const who = new FormData(e.target).get('who');
    if (!who) throw new Error('Choose a sample person first.');
    const signed = await api.pickPerson(who); clearSessionWs();   // John, Nov 4: every new sign-in lands on the neutral Home first
    // invite deep link ("Complete Requests Now"): go back to the order page that was asked for, if any. MF-126 does not steal that return.
    await goAfterLogin(api, go, signed);
  }));
}
