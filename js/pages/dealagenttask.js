// Agent task page (Francis, Nov 3; Qualia Connect): Confirm Client Contact Information / Your Transaction Information / Home Warranty Information.
// Edit -> Submit -> "Task Complete". A completed task opens as View Submission (read-only) with Modify, which turns the button into Submit Revision.
// "About This Task" sidebar with Send Message (a conversation with the processor tied to this task). Leaving with unsaved edits asks first.
import { html, raw, toText, $, $$, guard, toast, fmtDate, fmtDateTime, fmtMoney, pill } from '../ui.js?v=202611161500';
import { MARITAL } from '../data/agent-portal.js?v=202612121610';
import { CLS, LABEL } from './dealtasks.js?v=202612171715';
import { nextTaskHref } from '../data/next-task.js?v=202612121540';   // MF-144
import { SCHEDULE_CODE, SCHEDULE_TIMES, scheduleTimeLabel, defaultSchedule, sideOfRole, askLabel, OTHER_LABEL, RON_LABEL, PLACE_OFFICE, PLACE_OTHER, PLACE_RON, placeSummary } from '../data/scheduling-details.js?v=202612080470';

const yn = (name, val, label) => html`<fieldset class="span2 yn" data-k="${name}"><legend>${label}</legend>${['Yes', 'No'].map((o) => html`<label class="check"><input type="radio" name="${name}" value="${o}" ${val === o ? raw('checked') : ''}> ${o}</label>`)}<span class="ferr"></span></fieldset>`;
const inp = (name, label, val, type = 'text', extra = '') => html`<label class="fld" data-k="${name}">${label}<input name="${name}" type="${type}" value="${val == null ? '' : val}" ${raw(extra)}><span class="ferr"></span></label>`;
const sel = (name, label, opts, val) => html`<label class="fld" data-k="${name}">${label}<select name="${name}"><option value="">Choose&hellip;</option>${opts.map((o) => html`<option ${o === val ? raw('selected') : ''}>${o}</option>`)}</select><span class="ferr"></span></label>`;
const PH = 'inputmode="tel" placeholder="xxx-xxx-xxxx" data-phone';
const personFields = (k, p = {}, { married = true } = {}) => html`${inp(`${k}.firstName`, 'First Name', p.firstName)}${inp(`${k}.lastName`, 'Last Name', p.lastName)}${inp(`${k}.email`, 'Email', p.email, 'email')}${inp(`${k}.phone`, 'Phone', p.phone, 'tel', PH)}
// MF-142 (Matt, Dec 11 2026 item 4): with Married picked, the spouse row is Email on the left and Phone on the right, like the client row above it.
  ${married ? html`${sel(`${k}.maritalStatus`, 'Marital Status', MARITAL, p.maritalStatus)}<div class="span2 form-grid" data-spouse="${k}" ${p.maritalStatus === 'Married' ? '' : raw('hidden')}><h4 class="span2">Spouse</h4>${inp(`${k}.spouse.firstName`, 'Spouse First Name', (p.spouse || {}).firstName)}${inp(`${k}.spouse.lastName`, 'Spouse Last Name', (p.spouse || {}).lastName)}${inp(`${k}.spouse.email`, 'Spouse Email', (p.spouse || {}).email, 'email')}${inp(`${k}.spouse.phone`, 'Spouse Phone', (p.spouse || {}).phone, 'tel', PH)}</div>` : ''}`;

function editForm(t, a, dealId = '') {
  if (t.code === 'agent_client_contacts' && isProvided(a)) return html`<dl class="answers" data-view-already-provided>${row('Client contact information', 'Already provided')}</dl>`;   // MF-143
  if (t.code === 'agent_client_contacts') return html`<label class="span2 check" data-k="alreadyProvided" data-already-provided><input type="checkbox" name="alreadyProvided" value="true" ${isProvided(a) ? raw('checked') : ''}> <strong>Already provided</strong> <span class="muted small">(CLA Title already has my clients' contact information; complete this task)</span><span class="ferr"></span></label><div class="span2 form-grid" data-ap-rest ${isProvided(a) ? raw('hidden') : ''}><h3 class="span2">Do you represent the following ${t.assignedRole === 'Listing Agent' ? 'sellers' : 'buyers'}?</h3>
    ${(a.clients || []).map((c, i) => { const cl = t.clients.find((z) => z.participantId === c.participantId) || {}; return html`<div class="span2 form-grid card" data-client="${i}"><input type="hidden" name="clients.${i}.participantId" value="${c.participantId}">
      ${yn(`clients.${i}.represent`, c.represent, `Do you represent ${cl.name}?`)}<div class="span2 form-grid" data-represent="${i}" ${c.represent === 'Yes' ? '' : raw('hidden')}>${personFields(`clients.${i}`, c)}</div></div>`; })}
    ${(a.added || []).map((c, i) => html`<div class="span2 form-grid card" data-added="${i}"><h4 class="span2">Added client contact ${i + 1} <button type="button" class="ghost" data-del-row="added.${i}">Remove</button></h4>${personFields(`added.${i}`, c)}</div>`)}
    <div class="span2"><button type="button" class="ghost" data-add-row="added">+ Add Client Contact</button></div></div>`;
  if (t.code === 'agent_transaction_info') return html`${inp('closingDate', 'Estimated Closing Date', a.closingDate, 'date')}${inp('purchasePrice', 'Purchase Price ($)', a.purchasePrice, 'text', 'inputmode="decimal"')}
    <p class="span2 notice info" data-agent-task-fees>Your commission and fees are not on this task. Check and confirm them in the <a href="#/deals/${dealId}/tasks" data-agent-fees-link>Agent fees</a> under your agent task section on Tasks; that is the one place CLA Title keeps them.</p>
    ${inp('emdAmount', 'Earnest deposit amount ($)', a.emdAmount, 'text', 'inputmode="decimal"')}${inp('licenseId', 'Your Agency License ID', a.licenseId)}
    ${yn('holdingEmd', a.holdingEmd, 'Are you holding earnest money given to you by the buyer?')}
    <h4 class="span2">${t.assignedRole === 'Listing Agent' ? 'Listing' : 'Selling'} team members</h4>
    ${(a.team || []).map((p, i) => html`<div class="span2 form-grid card" data-team="${i}">${personFields(`team.${i}`, p, { married: false })}${inp(`team.${i}.company`, 'Company', p.company)}${inp(`team.${i}.licenseId`, 'Agency License ID', p.licenseId)}<button type="button" class="ghost" data-del-row="team.${i}">Remove</button></div>`)}
    <div class="span2"><button type="button" class="ghost" data-add-row="team">+ Add team member</button></div>`;
  if (t.code === SCHEDULE_CODE) {
    const seller = t.scheduleSide === 'seller';
    const place = a.placeKind || PLACE_OFFICE;
    const asked = a.askParty === true || a.askParty === 'yes';
    return html`<label class="span2" data-k="askParty">${askLabel(t.scheduleSide)}<select name="askParty" data-ask-party><option value="no" ${asked ? '' : raw('selected')}>I will schedule this side</option><option value="yes" ${asked ? raw('selected') : ''}>${askLabel(t.scheduleSide)}</option></select><span class="ferr"></span></label>
      <p class="span2 muted" data-ask-note ${asked ? '' : raw('hidden')}>A scheduling link is queued for the ${seller ? 'seller' : 'buyer'}. Nothing is emailed. You can leave the date and time blank.</p>
      <label data-k="date">Settlement date<input type="date" name="date" value="${a.date || ''}"><span class="ferr"></span></label>
      <label data-k="time">Time<select name="time"><option value="">Choose a time…</option>${SCHEDULE_TIMES.map((tm) => html`<option value="${tm}" ${tm === a.time ? raw('selected') : ''}>${scheduleTimeLabel(tm)}</option>`)}</select><span class="ferr"></span></label>
      <label class="span2" data-k="placeKind">Where<select name="placeKind" data-sched-place><option value="${PLACE_OFFICE}" ${place === PLACE_OFFICE ? raw('selected') : ''}>CLA office</option><option value="${PLACE_OTHER}" ${place === PLACE_OTHER ? raw('selected') : ''}>${OTHER_LABEL}</option>${seller ? html`<option value="${PLACE_RON}" ${place === PLACE_RON ? raw('selected') : ''}>${RON_LABEL}</option>` : ''}</select><span class="ferr"></span></label>
      <label class="span2" data-k="officeId" data-sched-office ${place === PLACE_OFFICE ? '' : raw('hidden')}>CLA office<select name="officeId">${(t.offices || []).map((o) => html`<option value="${o.id}" ${o.id === a.officeId ? raw('selected') : ''}>${o.name}${o.address ? html` — ${o.address}` : ''}</option>`)}</select><span class="muted small" data-office-hint>${t.officeHint || ''}</span><span class="ferr"></span></label>
      <div class="span2 form-grid" data-sched-other ${place === PLACE_OTHER ? '' : raw('hidden')}><label data-k="street">Street<input name="street" maxlength="120" value="${a.street || ''}"><span class="ferr"></span></label><label>City<input name="city" maxlength="80" value="${a.city || ''}"></label><label>State<input name="state" maxlength="2" value="${a.state || ''}" placeholder="MD"></label><label>ZIP<input name="zip" maxlength="10" value="${a.zip || ''}"></label></div>
      <label class="span2" data-k="notes">Notes<textarea name="notes" rows="3" maxlength="1000" placeholder="For example, the buyer is traveling">${a.notes || ''}</textarea><span class="ferr"></span></label>`;
  }
  return html`${yn('willPurchase', a.willPurchase, 'Will you or someone else be purchasing a home warranty?')}
    <div class="span2 form-grid" data-hw-yes ${a.willPurchase === 'Yes' ? '' : raw('hidden')}>${sel('purchaser', 'Who is purchasing it?', ['Me', 'Someone else'], a.purchaser)}${inp('company', 'Warranty company (if known)', a.company)}</div>`;
}
const row = (k, v) => html`<dt>${k}</dt><dd>${v == null || v === '' ? html`<span class="muted">\u2014</span>` : v}</dd>`;
const pv = (p) => html`${row('Name', `${p.firstName} ${p.lastName}`)}${row('Email', p.email)}${row('Phone', p.phone)}${p.maritalStatus ? row('Marital Status', p.maritalStatus) : ''}${p.spouse ? row('Spouse', `${p.spouse.firstName} ${p.spouse.lastName} ${p.spouse.phone || ''} ${p.spouse.email || ''}`.trim()) : ''}`;
// MF-143 (Matt, Dec 11 2026): 'Already provided' completes Confirm Client Contact Information.
const isProvided = (a) => !!a && (a.alreadyProvided === true || a.alreadyProvided === 'true');
function viewSubmission(t, a) {
  if (t.code === 'agent_client_contacts') return html`${(a.clients || []).map((c) => { const cl = t.clients.find((z) => z.participantId === c.participantId) || {}; return html`<dl class="answers" data-view-client>${row(`Do you represent ${cl.name}?`, c.represent)}${c.represent === 'Yes' ? pv(c) : ''}</dl>`; })}
    ${(a.added || []).map((c) => html`<dl class="answers" data-view-added><dt>Added client contact</dt><dd></dd>${pv(c)}</dl>`)}`;
  if (t.code === 'agent_transaction_info') return html`<dl class="answers">${row('Estimated Closing Date', fmtDate(a.closingDate))}${row('Purchase Price', fmtMoney(a.purchasePrice))}
    ${(a.commissions || []).map((c) => row(c.name, [c.percent != null ? `${c.percent}%` : '', c.amount != null ? fmtMoney(c.amount) : ''].filter(Boolean).join(' / ')))}
    ${(a.fees || []).map((f) => row(`${f.type}: ${f.name}`, `${fmtMoney(f.amount)} paid by ${f.paidBy}`))}
    ${row('Earnest deposit amount', fmtMoney(a.emdAmount))}${row('Holding earnest money given by the buyer?', a.holdingEmd)}${row('Agency License ID', a.licenseId)}
    ${(a.team || []).map((p) => row('Team member', `${p.firstName} ${p.lastName}, ${p.email}${p.phone ? ', ' + p.phone : ''}${p.company ? ', ' + p.company : ''}${p.licenseId ? ', license ' + p.licenseId : ''}`))}</dl>`;
  if (t.code === SCHEDULE_CODE) return html`<dl class="answers" data-schedule-view>${row(askLabel(t.scheduleSide || a.side), a.askParty ? 'Yes' : 'No')}${row('Settlement date', a.date ? fmtDate(a.date) : '')}${row('Time', scheduleTimeLabel(a.time))}${row('Where', placeSummary(a))}${row('Notes', a.notes)}${a.partyLink ? row('Scheduling link (queued, not emailed)', a.partyLink) : ''}</dl>`;
  return html`<dl class="answers">${row('Will you or someone else be purchasing a home warranty?', a.willPurchase)}${a.willPurchase === 'Yes' ? html`${row('Who', a.purchaser)}${row('Company', a.company)}` : ''}</dl>`;
}
// read the form back into the answers shape (paths like clients.0.spouse.email)
function readForm(form, base) {
  const out = JSON.parse(JSON.stringify(base)); delete out.alreadyProvided;   // MF-143: an unticked box is not in the form ['added', 'team'].forEach((k) => { if (Array.isArray(out[k])) out[k] = out[k].map(() => ({})); });
  if (Array.isArray(out.clients)) out.clients = out.clients.map((c) => ({ participantId: c.participantId }));
  new FormData(form).forEach((v, k) => { const p = k.split('.'); let o = out; p.slice(0, -1).forEach((s, i) => { const nx = /^\d+$/.test(p[i + 1]) ? [] : {}; if (o[s] == null) o[s] = nx; o = o[s]; }); o[p[p.length - 1]] = v; });
  return out;
}
const blank = { added: { firstName: '', lastName: '', email: '', phone: '', maritalStatus: '' }, team: { firstName: '', lastName: '', email: '', phone: '', company: '', licenseId: '' } };

export async function render({ api, deal, params, go }) {
  let t = await api.getAgentTask(params.sub); let editing = t.canSubmit && !t.submitted; let answers = t.answers || {}; let dirty = false; const justDone = /[?&]done=1/.test(location.hash);
  if (t.code === SCHEDULE_CODE) {
    t.scheduleSide = sideOfRole(t.assignedRole);
    const book = await api.getClosingOfficeDefault(deal.id).catch(() => ({ offices: [], officeId: '', text: '' }));
    t.offices = book.offices || [];
    t.officeHint = book.officeId ? `Closest to the property: ${book.text || 'the nearest CLA office'}. You can change it.` : (book.text || '');
    if (!t.submitted) {
      const base = defaultSchedule(deal, t.scheduleSide, book.officeId || '');
      answers = { ...base, ...answers };
      if (!answers.officeId) answers.officeId = book.officeId || '';
      if (!answers.placeKind) answers.placeKind = PLACE_OFFICE;
      if (!answers.date) answers.date = deal.closingDate || '';
    }
  }
  window.claDirty = () => dirty;
  const head = () => html`<p class="muted small">For <strong>${t.ownerName}</strong> (${t.assignedRole}) &middot; due ${fmtDate(t.dueDate) || 'n/a'} &middot; ${pill(t.submitted ? 'complete' : LABEL[t.status], t.submitted ? 'ok' : CLS[t.status])}${t.revisionCount ? html` &middot; submitted ${t.revisionCount === 1 ? 'once' : `${t.revisionCount} times (${t.revisionCount - 1} revision${t.revisionCount > 2 ? 's' : ''})`}` : ''}${t.completedAt ? html` &middot; last ${fmtDateTime(t.completedAt)}` : ''}</p>`;
  const main = () => t.answersHidden ? html`<p class="muted" data-answers-hidden>Only ${t.ownerName}, the processor, the coordinator and Admin can see these answers.</p>`
    : editing ? html`<form id="atf" class="form-grid" novalidate>${editForm(t, answers, deal.id)}<div class="span2"><button class="m-btn" type="submit" data-submit>${t.submitted ? 'Submit Revision' : 'Submit'}</button>${t.submitted ? html` <button type="button" class="ghost" data-cancel-modify>Cancel</button>` : ''}</div></form>`
    : html`<div data-view-submission><h3>View Submission</h3>${answers && (t.submitted || t.revisionCount) ? viewSubmission(t, answers) : html`<p class="muted">Not submitted yet.</p>`}${t.canSubmit && t.submitted ? html`<button type="button" class="m-btn" data-modify>Modify</button>` : ''}
      ${t.revisions.length ? html`<p class="muted small" data-revisions>History: ${t.revisions.map((r) => `${r.kind === 'submission' ? 'Submitted' : 'Revision ' + (r.n - 1)} by ${r.by} ${fmtDateTime(r.at)}`).join('; ')}</p>` : ''}</div>`;
  const draw = (root) => { $('[data-task-main]', root).innerHTML = toText(html`${head()}${main()}`); wire(root); };
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>${t.title}</h2><a class="ghost right" href="#/deals/${deal.id}/tasks">All tasks</a></div>
    ${justDone ? html`<div class="notice ok" data-task-complete><strong>Task Complete.</strong> Thank you! You can view or modify your submission below.</div>` : ''}
    <div class="sum-grid"><div class="card" data-task-main>${head()}${main()}</div>
    <aside class="card" data-about-task><h3>About This Task</h3><p>${t.about}</p>${t.canSubmit || t.mine ? html`<form id="tmsg"><label>Question about this task?<textarea name="body" rows="3" maxlength="4000" placeholder="Message CLA Title about this task"></textarea></label><button class="m-btn" type="submit" data-send-message>Send Message</button></form>` : ''}</aside></div>`;
  function wire(root) {
    const form = $('#atf', root);
    const md = $('[data-modify]', root); if (md) md.addEventListener('click', () => { editing = true; draw(root); });
    const cm = $('[data-cancel-modify]', root); if (cm) cm.addEventListener('click', () => { editing = false; dirty = false; answers = t.answers; draw(root); });
    if (!form) return;
    const sync = () => { const ap = form.elements.alreadyProvided; const rest = $('[data-ap-rest]', form); if (ap && rest) rest.hidden = ap.checked; $$('[data-represent]', form).forEach((el) => { const r = form.querySelector(`[name="clients.${el.dataset.represent}.represent"]:checked`); el.hidden = !(r && r.value === 'Yes'); });
      $$('[data-spouse]', form).forEach((el) => { const s = form.elements[`${el.dataset.spouse}.maritalStatus`]; el.hidden = !(s && s.value === 'Married'); });
      const hw = $('[data-hw-yes]', form); if (hw) { const r = form.querySelector('[name=willPurchase]:checked'); hw.hidden = !(r && r.value === 'Yes'); }
      const place = form.elements.placeKind; const office = $('[data-sched-office]', form); const other = $('[data-sched-other]', form); const note = $('[data-ask-note]', form);
      if (place && office) office.hidden = place.value !== PLACE_OFFICE;
      if (place && other) other.hidden = place.value !== PLACE_OTHER;
      if (note && form.elements.askParty) note.hidden = form.elements.askParty.value !== 'yes'; };
    form.addEventListener('input', () => { dirty = true; }); form.addEventListener('change', () => { dirty = true; sync(); }); sync();
    $$('[data-add-row]', form).forEach((b) => b.addEventListener('click', () => { answers = readForm(form, answers); const k = b.dataset.addRow; answers[k] = [...(answers[k] || []), { ...blank[k] }]; dirty = true; draw(root); }));
    $$('[data-del-row]', form).forEach((b) => b.addEventListener('click', () => { answers = readForm(form, answers); const [k, i] = b.dataset.delRow.split('.'); answers[k].splice(Number(i), 1); dirty = true; draw(root); }));
    form.addEventListener('submit', async (e) => { e.preventDefault(); $$('.ferr', form).forEach((x) => { x.textContent = ''; }); $$('.has-err', form).forEach((x) => x.classList.remove('has-err'));
      answers = readForm(form, answers);
      try { t = await api.submitAgentTask(t.id, answers); dirty = false; answers = t.answers; editing = false; const next = await nextTaskHref(api, deal.id, t.id); toast(next ? 'Task complete. Here is your next task.' : 'Task Complete'); go(next || `/deals/${deal.id}/tasks/${t.id}?done=1`); }   // MF-144: straight to the next open task
      catch (err) { (err.fieldErrors || []).forEach((fe) => { const el = form.querySelector(`[data-k="${fe.k}"]`) || form.querySelector(`[data-k="${fe.k.split('.').slice(0, -1).join('.')}"]`); if (el) { el.classList.add('has-err'); const fx = $('.ferr', el); if (fx) fx.textContent = fe.msg; } });
        toast(err.fieldErrors ? `Please fix ${err.fieldErrors.length} field(s).` : err.message, 'err'); } });
  }
  return { title: t.title, crumbs: [['All Tasks', `#/deals/${deal.id}/tasks`], [t.title]], body, mount(root) {
    wire(root);
    const mf = $('#tmsg', root); if (mf) mf.addEventListener('submit', guard(async (e) => { e.preventDefault(); const th = await api.messageAboutTask(t.id, e.target.elements.body.value); toast('Message sent to CLA Title');
      if (!dirty) go(`/deals/${deal.id}/inbox/${th.id}`); else e.target.reset(); }));
  } };
}
