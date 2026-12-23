//# allFunctionsCalledOnLoad
// One intake task (form). Save partial work, validate, mark complete. ID-type fields upload a file into the order's "IDs & personal" folder.
import { html, raw, $, $$, toast, fmtDate, fmtDateTime, pill } from '../ui.js?v=202611161500';
import { STALE_WIRE_DEFAULT_SENTENCE, fieldActive, fieldsForRole, fieldsForFile, withWireSettlementLine, accountHolderMessage, mortgageSummaryLines, totalCommissionAmount, formatCommissionMoney, moneyAmountOrZero, CITIZENSHIP_OPTS } from '../data/templates.js?v=202612221910';
import { AGENT_NOTE_LABEL, AGENT_NOTE_STAFF_LABEL, AGENT_NOTE_HINT, AGENT_NOTE_MAX, AGENT_NOTE_FIELD, prepareAgentNote, cleanAgentNote } from '../data/agent-task-note.js?v=202612221910';
import { WIRE_DEFAULT_QUESTION, WIRE_DEFAULT_YES, WIRE_DEFAULT_NO, WIRE_DEFAULT_FIELDS, wireDefaultSummary, wireDefaultAnswers } from '../data/wire-default.js?v=202612080540';
import { SAME_RECIPIENT_LABEL, SAME_RECIPIENT_ROLES, PAYOUT_DETAIL_KEYS, ALL_PAYOUT_DETAIL_KEYS, cleanLastPayout, lastPayoutSummary, formMatchesPayout } from '../data/same-recipient.js?v=202612121630';
import { withCommissionNotesUnderAmounts } from '../data/commission-notes-order.js?v=202612080430';
import { ssnStaff } from '../data/buyer-ssn.js?v=202611120200';
import { spouseSectionHtml, spouseSectionHidden, spousePayload, spousePhoneError, loadSpouseRows, applySpouse, bindSsnDash, showSsnMask } from './spouse.js?v=202612221910';
import { MAX_UPLOAD_BYTES, ALLOWED_UPLOAD_EXT, isRefi } from '../data/constants.js?v=202612080470';
import { formatUploadMax, assertUploadSize } from '../data/upload-limit.js?v=202611312900';
import { CLS, LABEL } from './dealtasks.js?v=202612221910';
import { bindAddressFill } from '../data/address-fill.js?v=202612080470';
import { brokerMailPrompt, fillMailFromBroker, isFedExOvernightPayout } from '../data/broker-mail-address.js?v=202612080460';
import { AGENT_ROLE_SIDE } from '../data/agent-fees.js?v=202611246500';
import { prepareCommissionEdit, saveCommissionFromTask, parseCommissionTyped, parseBrokerFeeTyped, COMMISSION_EDIT_HINT, COMMISSION_READONLY_HINT, AGENT_COMMISSION_READONLY_HINT, agentCommissionWords, STAFF_COMMISSION_EDIT_HINT, STAFF_COMMISSION_REASON_HINT, COMMISSION_REASON_FIELD, COMMISSION_REASON_ERROR, isCommissionMoneyField, commissionCurrency, hideCommissionTemplateTag, cleanTaskDescription, plainCommissionAnswers } from '../data/commission-task-edit.js?v=202612221910';
import { nameTasks, taskRoleLabel } from '../data/task-party-names.js?v=202611300600';
import { nextTaskHref } from '../data/next-task.js?v=202612121540';   // MF-144
import { enableFileDropAll } from './file-drop.js?v=202612221910';   // MF-173: drag and drop files to upload
const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(f); });

// The task page and the processor Tasks "Expand all" use the same fields, save, and complete rules.
// doneReadOnly (FF-069d, Janine's video Nov 12; Francis Feedback ticket): a finished task opened by a client or an agent shows the answers
// read-only with a Back button, no Save buttons. CLA staff keep "Save progress" / "Save and keep complete" on a finished task (unchanged).
// MF-122: the agent's private note on their own task. The agent who owns the task types it; CLA staff on the file read it. Never part of the task answers.
const agentNoteBlock = (n) => {
  if (!n) return '';
  if (n.canWrite) return html`<label class="span2 fld" data-agent-note="edit"><strong>${AGENT_NOTE_LABEL}</strong> <span class="muted small">${AGENT_NOTE_HINT}</span>
    <textarea name="${AGENT_NOTE_FIELD}" rows="3" maxlength="${AGENT_NOTE_MAX}" aria-label="${AGENT_NOTE_LABEL}">${n.note}</textarea><span class="ferr"></span></label>`;
  return n.note ? html`<div class="span2 note-box" data-agent-note="read"><strong>${AGENT_NOTE_STAFF_LABEL}</strong><p class="small" style="white-space:pre-wrap">${n.note}</p></div>` : '';
};

// MF-130: the agent's saved commission wire instructions. The question shows when they choose Wire. Yes fills the four bank fields; No clears them.
// The two radios are named wd_choice, which is never saved with the answers.
const wireDefaultPrompt = (d) => html`<fieldset class="span2 note-box" data-wire-default-prompt hidden><legend><strong>${WIRE_DEFAULT_QUESTION}</strong></legend>
  <p class="small" data-wire-default-summary>${wireDefaultSummary(d)}</p>
  <label><input type="radio" name="wd_choice" value="yes"> ${WIRE_DEFAULT_YES}</label><br><label><input type="radio" name="wd_choice" value="no"> ${WIRE_DEFAULT_NO}</label></fieldset>`;
// MF-146: "Send to the same recipient as before" (both agents). The checkbox is named wd_same, so it is never saved with the answers.
const sameRecipientBox = (p) => html`<div class="span2 fld" data-same-recipient><label><input type="checkbox" name="wd_same" data-same-recipient-box> ${SAME_RECIPIENT_LABEL}</label>
  <p class="small muted" data-same-recipient-summary>${lastPayoutSummary(p)}</p></div>`;
export async function prepareSameRecipient({ api, user, t }) {
  try {
    const outsideAccount = !!user && (user.role === 'Outside user' || user.accountRole === 'Outside user');
    if (t.templateCode !== 'commissions' || !SAME_RECIPIENT_ROLES.includes(t.assignedRole) || !t.canFill || t.formHidden || !api.getMyLastCommissionPayout || !outsideAccount) return t;
    if (!(t.fields || []).some((f) => f.k === 'payout_method')) return t;
    const p = cleanLastPayout(await api.getMyLastCommissionPayout(t.id));
    if (p) t.lastPayout = p;
  } catch (e) { /* nothing earlier: the form works as before */ }
  return t;
}
// MF-130 + MF-146 read together (one wait, two independent reads).
export async function prepareWireDefault(c) { await Promise.all([prepareSavedWire(c), prepareSameRecipient(c)]); return c.t; }
async function prepareSavedWire({ api, user, t }) {
  try {
    // MF-130 fix 2: on a file, the deal shell rewrites an outside user's role to their role on that file (e.g. 'Buyer Agent') and keeps
    // the account role in user.accountRole. Check the account role, or the task page never asks the database for the saved default.
    // An outside account is one whose role is 'Outside user', or whose accountRole is 'Outside user' after that rewrite.
    const outsideAccount = !!user && (user.role === 'Outside user' || user.accountRole === 'Outside user');
    // Buyers only: the question is for the Buyer Agent's Commission task, never the Listing Agent's.
    if (t.templateCode !== 'commissions' || t.assignedRole !== 'Buyer Agent' || !t.canFill || t.formHidden || !api.getMyWireDefault || !outsideAccount) return t;
    if (!(t.fields || []).some((f) => f.k === 'payout_method')) return t;
    const d = await api.getMyWireDefault();
    // MF-130 follow-up: during View as the database returns masked numbers (d.masked). Do not offer them, so no bullets land in the boxes.
    if (d && d.bankName && !d.masked) t.wireDefault = d;
  } catch (e) { /* no saved default: the form works as before */ }
  return t;
}
/* MF-151 (Matt Landsberg, Dec 14 2026: "Remove the email field in Personal Information for buyers and sellers, as their email is how
 * they access the portal." Confirm-back answer Dec 14 5:10 PM ET: "keep the spouses email, as it may be needed.").
 * A buyer or seller filling their own Personal information no longer sees their Email question. Every published version still lists
 * Email as required and the database checks it, so the form carries their sign-in email (or the email already saved on this copy)
 * in a hidden field. Spouse email (the spouse section), POA agent email and entity representative email stay. CLA staff are unchanged. */
export function hideOwnEmail(t, user) {
  if (!t || t.templateCode !== 'personal_info' || !['Client-Buyer', 'Client-Seller'].includes(t.assignedRole) || !user) return t;
  const outside = user.role === 'Outside user' || user.accountRole === 'Outside user';
  const agent = (user.roles || [user.role]).some((r) => /Agent/.test(String(r || '')));
  if (!outside || agent) return t;
  const email = String(((t.formData || {}).email) || user.email || '').trim();
  if (email) t.ownEmailHidden = email;   // no email known: the question stays, so the form can still be completed
  return t;
}
/* NG-8 (Nathaly Guerrero, Processor; SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
 * On the seller's Personal information (seller questionnaire) these questions become required: red asterisk on the label, and Mark complete
 * is blocked until each one is answered. Survey, water service provider, water meter location, ground rent and front foot benefit stay optional.
 * Applied when the form is drawn or checked, for every version of the task, so copies already started behave the same. Buyer copies are not touched.
 * The database still checks only the stored required flags (no database change), so this check runs in the browser before Mark complete. */
export const NG8_SELLER_REQUIRED = ['citizenship', 'date_of_birth', 'divorce', 'primary_residence', 'homestead', 'tenants_after', 'deceased_owners', 'in_state', 'name_changed', 'bankruptcy'];
export const NG8_SELLER_OPTIONAL = ['existing_survey', 'survey', 'water_provider', 'water_meter', 'ground_rent', 'front_foot'];
export const NG8_SSN_QUESTION = 'Do you have an SSN or Tax ID?';
export const NG8_SSN_LABEL = 'SSN / Tax ID';
const isSellerPersonal = (t) => !!t && t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller';
export function withSellerRequired(fields, t) {
  if (!isSellerPersonal(t)) return fields;
  return (fields || []).map((f) => (NG8_SELLER_REQUIRED.includes(f.k) && !NG8_SELLER_OPTIONAL.includes(f.k) && !f.req ? { ...f, req: true } : f));
}
/* The Yes/No answer to "Do you have an SSN or Tax ID?" is a saved form answer under the key seller_has_tax_id, so it follows the seller across devices.
 * SQL 20261217160000 adds that seller-only question to every stored personal_info version, because save_task_form drops answers whose key is not on the template.
 * A saved SSN always means Yes. */
export const NG8_SSN_KEY = 'seller_has_tax_id';

export function intakeFormHtml(t, { page = false, state = '', doneReadOnly = false, backHref = '' } = {}) {
  let fields = withCommissionNotesUnderAmounts(withWireSettlementLine(fieldsForFile(fieldsForRole(t.fields || [], t.assignedRole), { state }), t.templateCode));   // Matt, Nov 3: role-only fields (settlement type = sellers only); Maryland questions use the file state already on the page
  // MF-130 fix 2: the hosted commissions v3 template still carries the old sentence 'that profile default is not built yet'. The saved
  // wire default now exists on My Agent Profile (MF-130), so drop that sentence when the form is drawn. Display only; no database change.
  for (const f of fields) if (f && f.k === 'agent_fees_note' && typeof f.text === 'string' && f.text.includes(STALE_WIRE_DEFAULT_SENTENCE)) f.text = f.text.replace(STALE_WIRE_DEFAULT_SENTENCE, '').trimEnd();
  fields = withSellerRequired(fields, t);   // NG-8
  const ng8Stored = isSellerPersonal(t) && fields.some((f) => f && f.k === NG8_SSN_KEY);   // NG-8: the stored question is drawn below, right before the SSN box
  t.fields = fields;
  const v = t.formData || {};
  const docName = (id) => ((t.documents || []).find((z) => z.id === id) || {}).name || '';
  // NG-7 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098):
  // the seller's "Subject to ground rent?" and "Subject to front foot benefit?" show a small "If applicable" note beside the label, so sellers outside
  // Maryland are not confused. Display only: both stay optional, the stored label and the saved answer are unchanged, no database change.
  const ifApplicable = (f) => (['ground_rent', 'front_foot'].includes(f.k) ? html` <span class="muted small" data-if-applicable>If applicable</span>` : '');
  const input = (f) => {
    let val = v[f.k] == null ? '' : v[f.k]; const req = f.req ? html`<span class="req">*</span>` : '';
    if (isCommissionMoneyField(t, f)) val = commissionCurrency(val);   // NG-15: $X,XXX.XX
    if (f.k === 'email' && t.ownEmailHidden) return html`<input type="hidden" name="email" value="${t.ownEmailHidden}" data-own-email>`;   // MF-151
    if (f.type === 'info') return html`<div class="span2 fld note-box" data-k="${f.k}">${f.label ? html`<strong>${f.label}</strong><br>` : ''}${f.text || ''}</div>`;
    // Matt, Nov 3: "+ Add entity" = a checkbox shown as a + button (the box stays in the form so save / validation are unchanged)
    if (f.type === 'checkbox' && f.plus) return html`<div class="span2 fld" data-k="${f.k}"><input type="checkbox" name="${f.k}" hidden ${val ? html`checked` : ''}>
      <button type="button" class="ghost" data-plus="${f.k}" aria-pressed="${val ? 'true' : 'false'}">${val ? '\u2212 Remove entity' : '+ Add entity'}</button> <span class="muted small">${f.label.replace(/^Add entity\s*/, '')}</span><span class="ferr"></span></div>`;
    // Matt, Nov 3: plain-English help for a select (Title vesting: "What do these mean?")
    const help = f.help ? html` <button type="button" class="ghost" data-help="${f.k}" aria-expanded="false">${f.help.button}</button>
      <div class="note-box" data-help-panel="${f.k}" hidden><strong>${f.help.title}</strong><dl class="answers">${f.help.items.map(([o, txt]) => html`<dt>${o}</dt><dd>${txt}</dd>`)}</dl><p class="small" data-help-note><em>${f.help.note}</em></p></div>` : '';
    const choices = (field, current) => {
      // MF-073: Citizenship always offers Matt's four options, plus a leftover typed answer if one is already saved.
      const opts = field.k === 'citizenship' ? [...CITIZENSHIP_OPTS] : (Array.isArray(field.opts) ? [...field.opts] : []);
      if (current && !opts.includes(current)) opts.push(current);
      return opts;
    };
    if (f.type === 'select' && f.help) return html`<div class="span2 fld" data-k="${f.k}"><label>${f.label}${ifApplicable(f)} ${req}<select name="${f.k}"><option value="">Choose&hellip;</option>${choices(f, val).map((o) => html`<option ${o === val ? raw('selected') : ''}>${o}</option>`)}</select></label>${help}<span class="ferr"></span></div>`;
    if (f.type === 'checkbox') return html`<label class="check span2 fld" data-k="${f.k}"><input type="checkbox" name="${f.k}" ${val ? html`checked` : ''}> ${f.label}${ifApplicable(f)} ${req}<span class="ferr"></span></label>`;
    if (f.type === 'select') return html`<label class="fld" data-k="${f.k}">${f.label}${ifApplicable(f)} ${req}<select name="${f.k}"><option value="">Choose&hellip;</option>${choices(f, val).map((o) => html`<option ${o === val ? raw('selected') : ''}>${o}</option>`)}</select><span class="ferr"></span></label>`;
    if (f.type === 'textarea') return html`<label class="span2 fld" data-k="${f.k}">${f.label}${ifApplicable(f)} ${req}<textarea name="${f.k}" rows="3" maxlength="2000">${val}</textarea><span class="ferr"></span></label>`;
    if (f.type === 'mortgages') {
      let list = [];
      if (Array.isArray(val)) list = val;
      else try { const parsed = JSON.parse(val || '[]'); if (Array.isArray(parsed)) list = parsed; } catch (e) { list = []; }
      if (!list.length) list = [{ lender: '', servicer: '', loan_number: '', loan_type: '' }];
      // MF-104: no lender phone question. An older answer's phone is carried along untouched (hidden), so saving again never drops it.
      const row = (m, i) => html`<div class="form-grid" data-mortgage-row="${i}"><label>Lender<input data-mlender value="${m.lender || ''}"></label><label>Current servicer name (optional)<input data-mservicer maxlength="120" autocomplete="off" value="${m.servicer || ''}"></label><label>Loan number<input data-mloan maxlength="30" autocomplete="off" value="${m.loan_number || m.last4 || ''}"></label><label>Type<input data-mtype value="${m.loan_type || ''}"></label>${m.phone ? html`<input type="hidden" data-mphone-keep value="${m.phone}">` : ''}</div>`;
      return html`<div class="span2 fld" data-k="${f.k}" data-mortgages><div class="small" data-mortgages-label>${f.label} <span class="req" aria-hidden="true">*</span></div><input type="hidden" name="${f.k}" value="[]"><div data-mortgage-rows>${list.map(row)}</div><button type="button" class="ghost" data-add-mortgage>Add another mortgage</button></div>`;
    }
    if (f.type === 'doc') return html`<label class="span2 fld" data-k="${f.k}">${f.label}${ifApplicable(f)} ${req} <span class="muted small">(${ALLOWED_UPLOAD_EXT.join(', ')}; max ${formatUploadMax(MAX_UPLOAD_BYTES)})</span>
      ${val ? html`<span class="doc-have">On file: <strong>${docName(val)}</strong> (choose a new file to replace it; the old file is kept)</span>` : ''}<input type="file" data-file="${f.k}" accept="image/*,.pdf,.heic,.heif"><input type="hidden" name="${f.k}" value="${val}"><span class="ferr"></span></label>`;
    const type = { email: 'email', date: 'date', phone: 'tel' }[f.type] || 'text';
    const extra = { money: 'inputmode="decimal"', digits4: 'maxlength="4" inputmode="numeric"', phone: 'inputmode="tel" placeholder="xxx-xxx-xxxx" data-phone', routing: 'maxlength="9" inputmode="numeric" autocomplete="off"',
      account: 'maxlength="17" inputmode="numeric" autocomplete="off"', state: 'maxlength="2" placeholder="MD"', zip: 'maxlength="10" inputmode="numeric"' }[f.type];
    // FF-101b: Commission ($) and Total commission are read-only (total = Agent fees commission + broker fee).
    // MF-127: the agent on this side can type their Commission ($) here (it is saved in Agent fees). Everyone else sees a plainly read-only box.
    const typeHere = f.k === 'commission_shown' && !!t.commissionEdit;
    const ro = f.readonly && !typeHere ? raw('readonly aria-readonly="true"') : '';
    // MF-174: CLA staff (and a TC) who may change Agent fees can overwrite the amount here; same box, same save.
    const staffHere = typeHere && !!t.commissionEdit.staff;
    const hint = f.k === 'commission_shown' ? (typeHere ? html`<span class="muted small" data-commission-hint="edit">${staffHere ? (t.commissionEdit.needReason ? STAFF_COMMISSION_REASON_HINT : STAFF_COMMISSION_EDIT_HINT) : COMMISSION_EDIT_HINT}</span>`
      : html`<span class="muted small" data-commission-hint="readonly">${t.agentNoFeesBox ? html`${t.commissionFromFees == null ? 'Not entered yet. ' : ''}${AGENT_COMMISSION_READONLY_HINT}` : html`${t.commissionFromFees == null ? 'Not entered in Agent fees yet. ' : ''}${COMMISSION_READONLY_HINT}`}</span>`) : '';
    return html`<label class="fld${ro ? ' fld-readonly' : ''}" data-k="${f.k}">${f.label}${ifApplicable(f)} ${req}<input type="${type}" name="${f.k}" value="${val}" ${extra ? raw(extra) : ''}${isCommissionMoneyField(t, f) ? raw(' data-commission-money') : ''} ${ro}>${hint}<span class="ferr"></span></label>${staffHere && t.commissionEdit.needReason ? html`<label class="fld span2" data-k="${COMMISSION_REASON_FIELD}" data-commission-reason><span>Reason for the commission change</span> <span class="muted small">(needed only if you change Commission ($); the agent will see it)</span><input type="text" name="${COMMISSION_REASON_FIELD}" maxlength="500" autocomplete="off"><span class="ferr"></span></label>` : ''}`;
  };
  const tplLabel = t.template ? html`${t.template.code} v${t.template.version}` : (t.templateCode ? html`${t.templateCode} v${t.templateVersion}` : 'n/a');
  const answers = html`${t.maskedAnswers ? html`<p class="muted small" data-masked>Bank account numbers show the last 4 digits only. The client and the processor see them in full.</p>` : ''}<dl class="answers">${fields.filter((f) => f.type !== 'info' && fieldActive(f, v) && v[f.k] !== undefined).map((f) => html`<dt>${f.label}${ifApplicable(f)}</dt><dd>${f.type === 'checkbox' ? 'Yes' : f.type === 'doc' ? docName(v[f.k]) : f.type === 'mortgages' ? html`${mortgageSummaryLines(v[f.k]).map((l) => html`<div>${l}</div>`)}` : isCommissionMoneyField(t, f) ? commissionCurrency(v[f.k]) : v[f.k]}</dd>`)}</dl>`;   // NG-15
  if (t.formError) return html`<p class="notice warn" data-task-form-state="error">This form could not be loaded. Nothing was marked complete.</p>`;
  if (t.formHidden) return html`<p class="muted" data-task-form-state="hidden">Only the assigned person, the processor, and the coordinator can see these answers.</p>`;
  if (!t.canFill) return answers;
  if (doneReadOnly && t.status === 'done') return html`<p class="muted small" data-task-done-read-only>This task is complete. The answers are below.</p>${answers}${t.agentNote && t.agentNote.note ? html`<div class="note-box" data-agent-note="read"><strong>${t.agentNote.canWrite ? AGENT_NOTE_LABEL : AGENT_NOTE_STAFF_LABEL}</strong><p class="small" style="white-space:pre-wrap">${t.agentNote.note}</p></div>` : ''}<p><a class="back-btn" href="${backHref || '#/dashboard'}" data-task-done-back>Back to tasks</a></p>`;
  const completeBtn = t.canComplete === false ? '' : html`<button class="m-btn" type="submit" data-mode="complete">${t.status === 'done' ? 'Save and keep complete' : 'Mark complete'}</button>`;
  const askSsn = t.templateCode === 'personal_info' && (t.assignedRole === 'Client-Buyer' || t.assignedRole === 'Client-Seller') && !t.formHidden;
  const ssn = askSsn ? (isSellerPersonal(t) ? sellerSsnHtml(t.ssnShown || '', !!t.ssnStaff, v[NG8_SSN_KEY]) : buyerSsnHtml(t.ssnShown || '', !!t.ssnStaff)) : '';
  // Buyer and seller share this form. Single hides Spouse information for both (MF-098).
  const spouse = askSsn ? spouseSectionHtml(t.spouseRow, !!t.spouseStaff, { hidden: spouseSectionHidden(v.marital_status) }) : '';
  return html`<form ${page ? raw('id="tform"') : ''} class="form-grid" data-intake-form="${t.id}" novalidate>${!(fields || []).length ? html`<p class="notice warn span2" data-task-no-fields>This task has no form fields yet (template ${tplLabel}). Tell CLA Title — nothing was marked complete.</p>` : ''}${fields.flatMap((f) => (f.k === NG8_SSN_KEY && ng8Stored ? [] : f.k === 'payout_method' ? [input(f), ...(t.lastPayout ? [sameRecipientBox(t.lastPayout)] : []), ...(t.wireDefault ? [wireDefaultPrompt(t.wireDefault)] : [])] : [input(f)]))}
    ${agentNoteBlock(t.agentNote)}${ssn}${spouse}
    <div class="span2"><button class="ghost" type="submit" data-mode="save">Save progress</button> ${completeBtn}</div>
    <p class="muted small span2">Fields marked * are needed to mark the task complete. You can save partial work any time.${askSsn ? ' The Social Security number is saved separately and is not emailed.' : ''}</p></form>`;
}

/* The number is not a named form field, so it is not sent with the other answers. The password box is empty after a save. */
export function buyerSsnHtml(shown, staff) {
  const known = String(shown || '');
  const masked = known.startsWith('***-**-');
  const entry = staff
    ? html`<output data-ssn-staff>${known || 'Not entered'}</output>`
    : masked
      ? html`<span data-ssn-mask>${known}</span>`
      : '';
  return html`<div class="span2 fld" data-buyer-ssn-box><span>Social Security number</span>
    ${entry}
    <input data-buyer-ssn type="text" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="11" data-ssn-dash aria-label="Social Security number" placeholder="***-**-****">
    <button type="button" class="ghost" data-ssn-save>Save Social Security number</button>
    <p class="muted small">CLA Title staff use this to clear judgments. After you save, you see only the last 4 digits.</p></div>`;
}

/* NG-8: the seller is asked "Do you have an SSN or Tax ID?" first (required). Yes shows the same Social Security number box as before
 * (same input, same Save button, same masking: MF-110 unchanged), now labelled "SSN / Tax ID" and marked required. No hides the box.
 * A seller who already saved an SSN sees Yes, with the saved number shown exactly as before. */
export function sellerSsnHtml(shown, staff, savedAnswer) {
  const known = String(shown || '');
  const masked = known.startsWith('***-**-');
  const saved = !!known && (staff || masked || /\d/.test(known));
  const choice = saved ? 'Yes' : (savedAnswer === 'Yes' || savedAnswer === 'No' ? savedAnswer : '');
  const entry = staff
    ? html`<output data-ssn-staff>${known || 'Not entered'}</output>`
    : masked
      ? html`<span data-ssn-mask>${known}</span>`
      : '';
  const opt = (v) => html`<option value="${v}" ${choice === v ? raw('selected') : ''}>${v}</option>`;
  return html`<div class="span2 fld" data-k="ng8_has_ssn" data-ng8-ssn-gate-box><label>${NG8_SSN_QUESTION} <span class="req">*</span><select name="${NG8_SSN_KEY}" data-ng8-ssn-gate aria-label="${NG8_SSN_QUESTION}"><option value="">Choose&hellip;</option>${opt('Yes')}${opt('No')}</select></label><span class="ferr"></span></div>
  <div class="span2 fld" data-k="ng8_ssn" data-buyer-ssn-box data-ng8-ssn-number ${choice === 'Yes' ? '' : raw('hidden')}><span>${NG8_SSN_LABEL} <span class="req">*</span></span>
    ${entry}
    <input data-buyer-ssn type="text" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="11" data-ssn-dash aria-label="${NG8_SSN_LABEL}" placeholder="***-**-****">
    <button type="button" class="ghost" data-ssn-save>Save Social Security number</button>
    <p class="muted small">CLA Title staff use this to clear judgments. After you save, you see only the last 4 digits.</p><span class="ferr"></span></div>`;
}

/* NG-8: which newly required seller answers are still missing on Mark complete. Reads the form on screen. */
export function ng8MissingRequired(form, t) {
  if (!isSellerPersonal(t) || !form) return [];
  const out = [];
  for (const f of t.fields || []) {
    if (!NG8_SELLER_REQUIRED.includes(f.k) || !f.req) continue;
    const box = form.querySelector(`.fld[data-k="${f.k}"]`);
    const el = form.querySelector(`[name="${f.k}"]`);
    if (!box || box.hidden || !el) continue;
    if (!String(el.value || '').trim()) out.push({ k: f.k, msg: `${f.label} is required.` });
  }
  const gate = form.querySelector('[data-ng8-ssn-gate]');
  if (gate) {
    if (!gate.value) out.push({ k: 'ng8_has_ssn', msg: `${NG8_SSN_QUESTION} is required.` });
    else if (gate.value === 'Yes') {
      const typed = form.querySelector('[data-buyer-ssn]');
      const savedShown = String(t.ssnShown || '').trim();
      if (!(typed && typed.value.trim()) && !savedShown) out.push({ k: 'ng8_ssn', msg: `${NG8_SSN_LABEL} is required. Enter it, or answer No to "${NG8_SSN_QUESTION}"` });
    }
  }
  return out;
}

// Saving a finished lender form closes the task. A half-filled form stays open.
export function intakeCompletes(t, data, mode) {
  if (mode === 'complete') return true;
  if (!t || t.templateCode !== 'lender_info') return false;
  const cash = data.none === 'on' || data.none === true || data.none === 'true';
  const text = (k) => String(data[k] == null ? '' : data[k]).trim();
  return cash || !!(text('company') && text('officer_name') && text('officer_email') && text('officer_phone'));
}

/* Walkthrough fix (Dec 21 2026): "Save progress" shows "Progress saved" and then draws the whole task page again from the server.
 * The old form stays on screen, and can still be edited, from the Save click until that redraw (the save itself plus the reads that
 * follow it; about 1-2 seconds on TEST). Anything changed in that time was not part of the save, and the redraw threw it away.
 * Seen on the TEST walkthrough (janine-file.spec.js): the buyer set Citizenship back to blank and clicked Save while the previous
 * save's redraw was still coming; the redraw put "Lawful Permanent Resident" back, and the Save that followed saved that old answer.
 * Now the answers as they were sent are remembered, and the answers on the old form are compared with them when the redraw takes that
 * form away. Anything changed in between is put back on the redrawn form of the same task, still unsaved, so the next Save saves it. */
const editsWhileSaving = new Map();   // task id -> { sent, form, latest, changed }
const EDIT_KEEP_MS = 60000;
function formAnswers(form) {
  const out = {};
  form.querySelectorAll('input[name], select[name], textarea[name]').forEach((el) => {
    if (el.type === 'file' || el.disabled) return;
    if (el.type === 'checkbox') out[el.name] = el.checked ? (el.value || 'on') : false;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; else if (!(el.name in out)) out[el.name] = ''; }
    else out[el.name] = el.value;
  });
  return out;
}
function changedSinceSent(p, answers) {
  const changed = {};
  Object.keys(answers).forEach((k) => { if (JSON.stringify(answers[k]) !== JSON.stringify(p.sent[k])) changed[k] = answers[k]; });
  return changed;
}
function watchEditsWhileSaving(form, t) {
  const note = () => { const p = editsWhileSaving.get(t.id); if (p && p.form === form && !p.changed) p.latest = formAnswers(form); };
  form.addEventListener('input', note);
  form.addEventListener('change', note);
}
let removalsWatched = null;
function watchFormRemovals(doc) {
  if (removalsWatched || typeof MutationObserver !== 'function' || !doc || !doc.body) return;
  removalsWatched = new MutationObserver(() => {
    for (const [id, p] of editsWhileSaving) {
      if (p.changed || p.form.isConnected) continue;
      const changed = changedSinceSent(p, formAnswers(p.form));   // what was on the old form when the redraw took it away
      if (Object.keys(changed).length) { p.changed = changed; p.at = Date.now(); } else editsWhileSaving.delete(id);
    }
  });
  removalsWatched.observe(doc.body, { childList: true, subtree: true });
}
function putBackEditsMadeWhileSaving(form, t, sync) {
  const p = editsWhileSaving.get(t.id);
  if (!p || p.form === form) return;
  editsWhileSaving.delete(t.id);
  let changed = p.changed;
  if (!changed) {   // no removal notice (or it has not run yet): read the old form if it is still there, else the last change seen on it
    if (p.form.isConnected) return;   // another copy of this form on screen (Expand all): leave it alone
    changed = changedSinceSent(p, p.form.querySelector('[name]') ? formAnswers(p.form) : (p.latest || p.sent));
    p.at = Date.now();
  }
  if (!Object.keys(changed).length || Date.now() - p.at > EDIT_KEEP_MS) return;
  let any = false;
  Object.keys(changed).forEach((k) => {
    const v = changed[k];
    form.querySelectorAll('input[name], select[name], textarea[name]').forEach((el) => {
      if (el.name !== k || el.type === 'file' || el.disabled || el.readOnly) return;
      if (el.type === 'checkbox') el.checked = v !== false;
      else if (el.type === 'radio') el.checked = el.value === v;
      else el.value = v == null ? '' : String(v);
      any = true;
    });
  });
  if (any) { form.dataset.keptEditsWhileSaving = '1'; sync(); }
}

export function mountIntakeForm(root, { api, t, afterSave }) {
  const form = $('form[data-intake-form]', root); if (!form || form.dataset.bound === '1') return;
  form.dataset.bound = '1';
  watchFormRemovals(form.ownerDocument);
  watchEditsWhileSaving(form, t);
  enableFileDropAll(form, 'input[data-file]');   // MF-173: each task upload box also takes a dropped file (same input, same save checks)
  const sync = () => { const cur = {}; new FormData(form).forEach((val, k) => { cur[k] = val; }); t.fields.filter((f) => f.type === 'checkbox').forEach((f) => { if (cur[f.k]) cur[f.k] = true; });   /* a ticked box counts as true ("+ Add entity") */ t.fields.forEach((f) => { const el = $(`.fld[data-k="${f.k}"]`, form); if (el) el.hidden = !fieldActive(f, cur); }); const spouseBox = $('[data-spouse-section]', form); if (spouseBox) { const statusEl = form.querySelector('[name="marital_status"]'); spouseBox.hidden = spouseSectionHidden(statusEl ? statusEl.value : cur.marital_status); } };
  const writeMortgages = () => { const box = $('[data-mortgages]', form); if (!box) return; const hidden = $('input[type="hidden"]', box);
    const rows = $$('[data-mortgage-row]', box).map((row) => ({ lender: $('[data-mlender]', row).value, servicer: ($('[data-mservicer]', row) || { value: '' }).value, phone: ($('[data-mphone-keep]', row) || { value: '' }).value, loan_number: $('[data-mloan]', row).value, loan_type: $('[data-mtype]', row).value }));
    hidden.value = JSON.stringify(rows); };
  const addMortgage = $('[data-add-mortgage]', form);
  if (addMortgage) addMortgage.addEventListener('click', () => { const rows = $('[data-mortgage-rows]', form); const i = $$('[data-mortgage-row]', rows).length;
    rows.insertAdjacentHTML('beforeend', `<div class="form-grid" data-mortgage-row="${i}"><label>Lender<input data-mlender></label><label>Current servicer name (optional)<input data-mservicer maxlength="120" autocomplete="off"></label><label>Loan number<input data-mloan maxlength="30" autocomplete="off"></label><label>Type<input data-mtype></label></div>`); });
  // FF-101b: keep Total commission = commission (Agent fees) + broker fee as the agent types
  // Use querySelector (not form.elements) so Expand all works in the linkedom test environment too.
  const syncTotal = () => {
    const total = form.querySelector('[name="total_commission"]');
    if (!total) return;
    const shown = form.querySelector('[name="commission_shown"]');
    const broker = form.querySelector('[name="broker_fee"]');
    const base = shown ? shown.value : formatCommissionMoney(moneyAmountOrZero(t.commissionFromFees));
    if (shown && !t.commissionEdit && t.commissionFromFees != null) shown.value = commissionCurrency(formatCommissionMoney(moneyAmountOrZero(t.commissionFromFees)));   // NG-15
    total.value = commissionCurrency(totalCommissionAmount(base, broker ? broker.value : ''));   // NG-15
  };
  form.addEventListener('change', sync); form.addEventListener('input', (e) => { if (e.target && (e.target.name === 'broker_fee' || (t.commissionEdit && e.target.name === 'commission_shown'))) syncTotal(); }); sync(); syncTotal();
  // FF-011: typing a full street line ("12 Main St, Rockville, MD 20850") fills the empty city, state and ZIP boxes on the same form
  const named = (n) => form.querySelector(`[name="${n}"]`);
  if (named('street') && named('city')) bindAddressFill(form);
  if (named('mail_street') && named('mail_city')) bindAddressFill(form, { prefix: 'mail_' });
  bindBrokerMailAddress(form, { api });
  $$('[data-plus]', form).forEach((b) => b.addEventListener('click', () => { const cb = form.elements[b.dataset.plus]; cb.checked = !cb.checked;
    b.textContent = cb.checked ? '\u2212 Remove entity' : '+ Add entity'; b.setAttribute('aria-pressed', String(cb.checked)); sync(); }));
  $$('[data-help]', form).forEach((b) => b.addEventListener('click', () => { const pnl = $(`[data-help-panel="${b.dataset.help}"]`, form); pnl.hidden = !pnl.hidden; b.setAttribute('aria-expanded', String(!pnl.hidden)); }));
  // MF-130: when the agent chooses Wire and has a saved default, fill it in and ask the question. A blank wire section fills on its own; typed answers are never overwritten.
  const wdBox = $('[data-wire-default-prompt]', form);
  if (wdBox && t.wireDefault) {
    const payout = form.querySelector('[name="payout_method"]'); const saved = wireDefaultAnswers(t.wireDefault);
    const box = (k) => form.querySelector(`[name="${k}"]`);
    const blank = () => WIRE_DEFAULT_FIELDS.every((k) => !box(k) || !String(box(k).value || '').trim());
    const same = () => WIRE_DEFAULT_FIELDS.every((k) => box(k) && box(k).value === saved[k]);
    const fill = (on) => { WIRE_DEFAULT_FIELDS.forEach((k) => { if (box(k)) box(k).value = on ? saved[k] : ''; }); sync(); };
    const pick = (v) => { const r = $(`input[name="wd_choice"][value="${v}"]`, wdBox); if (r) r.checked = true; };
    const paintWd = () => { const wire = !!payout && payout.value === 'Wire'; wdBox.hidden = !wire; if (wire && !$('input[name="wd_choice"]:checked', wdBox)) { if (blank()) { fill(true); pick('yes'); } else if (same()) pick('yes'); } };
    if (payout) payout.addEventListener('change', paintWd);
    $$('input[name="wd_choice"]', wdBox).forEach((r) => r.addEventListener('change', () => { if (r.value === 'yes') fill(true); else if (same()) fill(false); }));
    paintWd();
  }
  // MF-146: ticking fills the method and its details from the last completed Commission task; unticking clears what it filled.
  const srBox = $('[data-same-recipient-box]', form);
  if (srBox && t.lastPayout) {
    const lp = t.lastPayout; const payout = form.querySelector('[name="payout_method"]'); const el = (k) => form.querySelector(`[name="${k}"]`);
    const get = (k) => (el(k) ? el(k).value : '');
    srBox.checked = formMatchesPayout(get, lp);
    srBox.addEventListener('change', () => {
      if (srBox.checked) {
        ALL_PAYOUT_DETAIL_KEYS.forEach((k) => { if (el(k)) el(k).value = lp[k] || ''; });
        if (payout) { payout.value = lp.payout_method; payout.dispatchEvent(new Event('change', { bubbles: true })); }
      } else if (formMatchesPayout(get, lp)) PAYOUT_DETAIL_KEYS[lp.payout_method].forEach((k) => { if (el(k)) el(k).value = ''; });
      sync();
    });
    if (payout) payout.addEventListener('change', () => { if (srBox.checked && payout.value !== lp.payout_method) srBox.checked = false; });
    form.addEventListener('input', (e) => { if (srBox.checked && e.target && ALL_PAYOUT_DETAIL_KEYS.includes(e.target.name) && !formMatchesPayout(get, lp)) srBox.checked = false; });
  }
  let mode = 'save'; $$('button[data-mode]', form).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; }));
  // NG-8: Yes shows the SSN / Tax ID box, No hides it. The answer is saved with the other answers (seller_has_tax_id).
  const ng8Gate = $('[data-ng8-ssn-gate]', form);
  const ng8Number = $('[data-ng8-ssn-number]', form);
  if (ng8Gate && ng8Number) ng8Gate.addEventListener('change', () => {
    ng8Number.hidden = ng8Gate.value !== 'Yes';
    // NG-8 (Rule 27 review note): switching away from Yes (to No or unanswered) clears an SSN / Tax ID typed but not saved,
    // so the hidden box cannot keep a stale number that saveAll would otherwise save. A number already saved is not touched.
    if (ng8Gate.value !== 'Yes') { const typedSsn = $('[data-buyer-ssn]', ng8Number); if (typedSsn) typedSsn.value = ''; }
  });
  bindSsnDash(form);   // FF-068 #9: visible SSN with automatic dashes
  putBackEditsMadeWhileSaving(form, t, sync);
  const ssnBtn = $('[data-ssn-save]', form);
  const showError = (err) => {
    (err.fieldErrors || []).forEach((fe) => { const el = $(`.fld[data-k="${fe.k}"]`, form); if (el) { el.classList.add('has-err'); $('.ferr', el).textContent = accountHolderMessage(fe.msg); } });
    toast(err.ng8 ? err.message : err.fieldErrors ? `Please fix ${err.fieldErrors.length} field(s).` : accountHolderMessage(err.message), 'err');
  };
  const clearErrors = () => { $$('.ferr', form).forEach((x) => { x.textContent = ''; }); $$('.fld', form).forEach((x) => x.classList.remove('has-err')); };
  /* One save for every button: the answers, the spouse section and the Social Security number go together, in that order of risk.
   * MF-110: the Save Social Security number button used to save the number alone and then reload the form from the server, which threw away
   * every answer typed since the last save. It now runs this same save, so nothing on the screen is lost. */
  const saveAll = async (saveMode) => {
    let m = saveMode;
    // NG-8: Mark complete (or Save and keep complete) on the seller questionnaire stops here, before any request, while a newly required answer is missing.
    // Save progress is never blocked.
    if (ng8Gate && t.status !== 'done' && intakeCompletes(t, {}, m)) {   // an already finished task (for example MF-110 saving the SSN on it) is not re-checked
      const missing = ng8MissingRequired(form, t);
      if (missing.length) {
        const e = new Error(`Cannot mark complete yet. Please fill in the required field(s): ${missing.map((z) => z.msg.replace(/ is required\..*$/, '')).join(', ')}.`);
        e.fieldErrors = missing; e.ng8 = true; throw e;
      }
    }
    // MF-127: a bad Commission ($) is refused here, on Save, before any request (Demo view blocks writes with a 403; that must not hide this message).
    if (t.commissionEdit) {
      const box = form.querySelector('[name="commission_shown"]');
      parseCommissionTyped(box ? box.value : '');
      // MF-174: a missing reason is refused here too, before any request (uploads included); nothing changes, what was typed stays
      if (t.commissionEdit.needReason && box) {
        const { n } = parseCommissionTyped(box.value); const rb = form.querySelector(`[name="${COMMISSION_REASON_FIELD}"]`);
        if (n != null && !(t.commissionEdit.amount != null && Math.round(n * 100) === Math.round(t.commissionEdit.amount * 100)) && String(rb ? rb.value : '').trim().length < 3) {
          const e = new Error(COMMISSION_REASON_ERROR); e.fieldErrors = [{ k: COMMISSION_REASON_FIELD, msg: COMMISSION_REASON_ERROR }]; throw e;
        }
      }
    }
    // Broker fee ($): same pattern as MF-127. A bad value is refused here, on Save, before any request.
    const brokerBox = form.querySelector('[name="broker_fee"]');
    if (brokerBox && !brokerBox.readOnly && !brokerBox.disabled) parseBrokerFeeTyped(brokerBox.value);
    for (const fi of $$('input[data-file]', form)) { const file = fi.files[0]; if (!file) continue;
      assertUploadSize(file.size, MAX_UPLOAD_BYTES);
      const up = await api.uploadForTask(t.id, { name: file.name, mimeType: file.type, size: file.size, dataUrl: await readFile(file), field: fi.dataset.file }); form.elements[fi.dataset.file].value = up.id; fi.value = ''; }   // stored once: a retry after a form error must not upload it again
    writeMortgages();
    const data = {}; new FormData(form).forEach((val, k) => { if (typeof val === 'string' && !k.startsWith('spouse') && !k.startsWith('wd_') && k !== AGENT_NOTE_FIELD) data[k] = val; });
    plainCommissionAnswers(t, data);   // NG-15: dollar answers are saved as plain numbers, as before
    const sentAnswers = formAnswers(form);   // what this save sends, to notice edits made while it finishes
    const spouseBox = $('[data-spouse-section]', form);
    const maritalEl = form.querySelector('[name="marital_status"]');
    // Hidden while Single: do not check or rewrite spouse answers. The saved record stays as it is.
    const spouseOpen = !!(spouseBox && !spouseSectionHidden(maritalEl ? maritalEl.value : data.marital_status));
    if (spouseBox) spouseBox.hidden = !spouseOpen;
    if (spouseOpen) { const bad = spousePhoneError(spousePayload(form)); if (bad) throw new Error(bad); }
    if (spouseOpen && api.saveSpouse) await api.saveSpouse(t.dealId, spouseBox.dataset.spouse, spousePayload(form));
    const spouseSsn = $('[data-spouse-ssn-input]', form);
    if (spouseOpen && spouseSsn && spouseSsn.value && spouseBox && spouseBox.dataset.spouseTask) {
      await api.savePartySsn(spouseBox.dataset.spouseTask, 'spouse', spouseSsn.value);
      showSsnMask(spouseSsn);
    }
    const ssnInput = $('[data-buyer-ssn]', form);
    if (ssnInput && ssnInput.value) {
      await api.saveBuyerSsn(t.id, ssnInput.value);
      showSsnMask(ssnInput);
    }
    // MF-127: a commission the agent typed on this task goes to Agent fees first; if that fails, nothing else is saved and what they typed stays
    if (t.commissionEdit) await saveCommissionFromTask(api, t, data.commission_shown, data[COMMISSION_REASON_FIELD]);
    delete data[COMMISSION_REASON_FIELD];   // MF-174: the reason goes to the Agent fees history, never into the task answers
    // MF-122: the agent's own note is saved first, after the checks above; a note over the limit is refused with no save
    const noteBox = form.querySelector(`[name="${AGENT_NOTE_FIELD}"]`);
    if (noteBox && t.agentNote && t.agentNote.canWrite) {
      const typed = cleanAgentNote(noteBox.value);
      if (typed !== t.agentNote.note) { await api.saveAgentTaskNote(t.id, typed); t.agentNote.note = typed; }
    }
    const complete = intakeCompletes(t, data, m);
    await api.saveTaskForm(t.id, data, { complete });
    m = complete ? 'complete' : m;
    if (m !== 'complete' && form.isConnected) editsWhileSaving.set(t.id, { sent: sentAnswers, form });
    if (afterSave) afterSave(m);
  };
  if (ssnBtn) ssnBtn.addEventListener('click', async () => {
    const ssnInput = $('[data-buyer-ssn]', form);
    clearErrors();
    try {
      if (!ssnInput || !ssnInput.value) throw new Error('Enter a 9-digit Social Security number.');
      // A finished task stays finished (same as "Save and keep complete"); an open one saves as progress.
      await saveAll(t.status === 'done' && t.canComplete !== false ? 'complete' : 'save');
    } catch (err) { showError(err); }
  });
  // MF-127: show the same plain amount error on blur, still with no request.
  if (t.commissionEdit) {
    const box = form.querySelector('[name="commission_shown"]');
    if (box) box.addEventListener('blur', () => {
      const el = form.querySelector('.fld[data-k="commission_shown"]');
      const ferr = el && $('.ferr', el);
      try {
        parseCommissionTyped(box.value);
        if (el) el.classList.remove('has-err');
        if (ferr) ferr.textContent = '';
      } catch (err) {
        if (el) el.classList.add('has-err');
        if (ferr) ferr.textContent = (err.fieldErrors && err.fieldErrors[0] && err.fieldErrors[0].msg) || err.message;
      }
    });
  }
  const brokerBoxBlur = form.querySelector('[name="broker_fee"]');
  if (brokerBoxBlur && !brokerBoxBlur.readOnly && !brokerBoxBlur.disabled) {
    brokerBoxBlur.addEventListener('blur', () => {
      const el = form.querySelector('.fld[data-k="broker_fee"]');
      const ferr = el && $('.ferr', el);
      try {
        parseBrokerFeeTyped(brokerBoxBlur.value);
        if (el) el.classList.remove('has-err');
        if (ferr) ferr.textContent = '';
      } catch (err) {
        if (el) el.classList.add('has-err');
        if (ferr) ferr.textContent = (err.fieldErrors && err.fieldErrors[0] && err.fieldErrors[0].msg) || err.message;
      }
    });
  }
  // NG-15: leaving a Commission information dollar box shows it as $X,XXX.XX (a bad amount stays as typed, with its plain error).
  $$('input[data-commission-money]', form).forEach((box) => box.addEventListener('blur', () => {
    if (box.readOnly || box.disabled) return;
    const next = commissionCurrency(box.value); if (next !== box.value) box.value = next;
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors();
    editsWhileSaving.delete(t.id);   // this save sends what is on the form now
    try { await saveAll(mode); } catch (err) { showError(err); }
  });
}

// MF-107 (Matt, Dec 2): "Your agent filled this in for you" showed on tasks the seller filled in themselves. Hosted task rows carry ownerProfileId, not ownerId,
// so savedBy !== ownerId was always true once anything was saved. A seller task now compares against the owner (falling back to the viewer, who owns their own copy):
// the note shows only when someone else saved it.
// MF-107b (Matt, Dec 16): Matt said yes to the same fix for buyer and agent tasks, so every own task now compares against the real owner.
export function agentFilledNote(t, viewerId) {
  if (!t || !t.mine || !t.savedBy) return false;
  return t.savedBy !== (t.ownerId || t.ownerProfileId || viewerId || null);
}

export async function render(c0) {
  const { api, deal, params, refresh, go } = c0;
  // Speed (Dec 8 2026, round two): the task is read ONCE. The agent-task check and this page both used to read it (tasks, deal_contacts, task_templates, get_task_form twice).
  const taskP = Promise.resolve().then(() => api.getTask(params.sub));
  { const t0 = await ctx0(c0, taskP); if (t0) return t0; }
  // MF-061 (Matt, Nov 22): "For Bob Smith (Seller)", not "Client-Seller". The page opens on the file shell, so the parties are read on their own.
  const partiesP = (deal.participants && deal.participants.length) || !api.listTaskParties ? Promise.resolve(deal.participants || []) : api.listTaskParties(deal.id).catch(() => []);
  const [got, parties] = await Promise.all([taskP, partiesP]);
  const t = Object.assign(got, nameTasks([got], parties)[0]);
  if (t.kind === 'sign') return (await import('./esign-sign.js?v=202612172345')).signPage({ api, deal, t, refresh, go });   // ESIGN-1: CLA's own e-signing
  if (t.templateCode === 'personal_info' && (t.assignedRole === 'Client-Buyer' || t.assignedRole === 'Client-Seller') && !t.formHidden && api.readBuyerSsn) {
    try { t.ssnShown = await api.readBuyerSsn(t.id) || ''; } catch (e) { t.ssnShown = ''; }
    t.ssnStaff = ssnStaff(c0.user);
    t.dealId = deal.id;
    applySpouse(t, await loadSpouseRows(api, deal.id), c0.user);
  }
  // Speed (Dec 8 2026, round two): the Agent fees read is made once and shared by the two steps that use it, and the fees steps, the private note
  // and the saved wire default are read together (they fill different parts of the task and do not use each other's answers).
  let feesRead = null;
  const feesOnce = () => { if (!feesRead) { feesRead = Promise.resolve().then(() => api.getAgentFees(deal.id)); feesRead.catch(() => { feesRead = null; }); } return feesRead; };   // a failed read is not kept: the next step asks again, as before
  const feesApi = api.getAgentFees ? Object.assign(Object.create(api), { getAgentFees: feesOnce }) : api;
  const feesSteps = async () => {
    // FF-101b (hosted): fill Commission ($) from Agent fees when the mock adapter did not already set it
    if (t.templateCode === 'commissions' && (t.fields || []).some((f) => f.k === 'broker_fee') && t.commissionFromFees == null && api.getAgentFees) {
      try {
        const side = AGENT_ROLE_SIDE[t.assignedRole];
        const view = side ? await feesOnce() : null;   // a buyer or seller task has no agent side: the answer was always empty, so the read is skipped
        const amt = side && view && view.fees && view.fees[side] && view.fees[side].commission ? view.fees[side].commission.amount : null;
        t.commissionFromFees = amt;
        if (t.canFill && !t.formHidden) {
          t.formData = { ...(t.formData || {}), commission_shown: formatCommissionMoney(moneyAmountOrZero(amt)),
            total_commission: totalCommissionAmount(amt, (t.formData || {}).broker_fee) };
        }
      } catch (e) { t.commissionFromFees = null; }
    }
    await prepareCommissionEdit({ api: feesApi, deal, user: c0.user, t });   // MF-127
    agentCommissionWords(t, c0.user);   // MF-131: agents have no Agent fees box
  };
  await Promise.all([feesSteps(), prepareAgentNote({ api, user: c0.user, t }) /* MF-122 */, prepareWireDefault({ api, user: c0.user, t }) /* MF-130 */]);
  hideOwnEmail(t, c0.user);   // MF-151
  const tplLabel = t.template ? html`${t.template.code} v${t.template.version}` : (t.templateCode ? html`${t.templateCode} v${t.templateVersion}` : 'n/a');
  const outside = !!(c0.user && (c0.user.accountRole || c0.user.role === 'Outside user'));   // buyers, sellers and agents (staff unchanged)
  const doneReadOnly = outside && t.status === 'done';
  const inner = intakeFormHtml(t, { page: true, state: deal && deal.state, doneReadOnly, backHref: `#/deals/${deal.id}/tasks` });
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>${t.title}</h2><a class="ghost right" href="#/deals/${deal.id}/tasks">All tasks</a></div>
    <div class="card"><p>${cleanTaskDescription(t.description)}</p><p class="muted small">For <strong data-task-for>${t.ownerName || taskRoleLabel(t, { refi: isRefi(deal) })}</strong>${t.ownerName ? html` (${taskRoleLabel(t, { refi: isRefi(deal) })})` : ''} &middot; due ${fmtDate(t.dueDate) || 'n/a'} &middot; ${pill(LABEL[t.status], CLS[t.status])}
      ${hideCommissionTemplateTag(t) ? '' : html`&middot; template ${tplLabel}`}${t.savedAt ? html` &middot; last saved ${fmtDateTime(t.savedAt)}` : ''}</p>
    ${t.completedByLabel ? html`<p class="done-by"><strong>${t.completedByLabel}</strong> on ${fmtDateTime(t.completedAt)}.</p>` : t.savedByLabel ? html`<p class="muted small done-by">${t.savedByLabel} on ${fmtDateTime(t.savedAt)}.</p>` : ''}
    ${t.forClient && t.canFill && !doneReadOnly ? html`<p class="note-box" data-agent-no-complete>Only <strong>${t.ownerName || `the ${taskRoleLabel(t, { refi: isRefi(deal) }).toLowerCase()}`}</strong> or CLA Title can mark this task complete.</p>` : ''}
    ${agentFilledNote(t, c0.user && c0.user.id) ? html`<p class="note-box">Your agent filled this in for you. Please check the answers and correct anything that is wrong.</p>` : ''}
    ${inner}</div>`;
  return { title: t.title, crumbs: [['All Tasks', `#/deals/${deal.id}/tasks`], [t.title]], body, mount(root) {
    mountIntakeForm(root, { api, t, async afterSave(mode) { if (mode !== 'complete') { toast('Progress saved'); refresh(); return; } const next = await nextTaskHref(api, deal.id, t.id); const allDone = next ? '' : await allClientTasksDone(api, deal, c0.user); if (allDone) { toast(allDone); go(`/deals/${deal.id}?alldone=1`); return; } toast(next ? 'Task complete. Here is your next task.' : 'Task complete. Thank you!'); go(next || `/deals/${deal.id}/tasks`); } });
  } };
}

/* MF-152: a buyer or seller who just completed their last task (no open tasks, no agreements left) is told so and goes to the Overview.
 * Returns the message, or '' (anyone else, something still to do, or a failed read: the old behaviour). Two reads, only after a Complete. */
async function allClientTasksDone(api, deal, user) {
  try {
    const co = await import('./client-overview.js?v=202612221910');
    if (!(user && user.accountRole && co.isPureClient(user))) return '';
    return (await co.clientTodoLeft(api, deal, user)) === 0 ? co.ALL_TASKS_DONE : '';
  } catch (e) { return ''; }
}

// Francis, Nov 3: agent tasks (kind 'agent') have their own page
async function ctx0(c, taskP) { const t = await (taskP || c.api.getTask(c.params.sub)).catch(() => null); if (!t || t.kind !== 'agent') return null; const m = await import('./dealagenttask.js?v=202612221910'); return m.render(c); }

/* MF-129: when FedEx overnight is selected, offer the Broker address from the agent profile. */
async function bindBrokerMailAddress(form, { api } = {}) {
  if (!form || !form.querySelector('[name="mail_street"]') || !form.querySelector('[name="payout_method"]')) return;
  if (form.dataset.brokerMailBound === '1') return;
  form.dataset.brokerMailBound = '1';
  const mailFld = form.querySelector('.fld[data-k="mail_street"]');
  const payoutFld = form.querySelector('.fld[data-k="payout_method"]');
  const box = document.createElement('div');
  box.className = 'span2 fld';
  box.setAttribute('data-broker-mail', '1');
  box.hidden = true;
  if (mailFld && mailFld.parentNode) mailFld.parentNode.insertBefore(box, mailFld);
  else if (payoutFld && payoutFld.parentNode) payoutFld.parentNode.insertBefore(box, payoutFld.nextSibling);
  else form.appendChild(box);
  let prompt = { type: 'hide' };
  if (api && api.getMyAgentProfile) {
    try { prompt = brokerMailPrompt(await api.getMyAgentProfile()); } catch (e) { prompt = { type: 'hide' }; }
  }
  const draw = () => {
    const on = isFedExOvernightPayout(form);
    box.hidden = !on || prompt.type === 'hide';
    if (box.hidden) return;
    box.textContent = '';
    const p = document.createElement('p');
    p.className = 'muted small';
    if (prompt.type === 'fill') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost';
      btn.setAttribute('data-use-broker-address', '1');
      btn.textContent = 'Use the Broker address';
      const a = prompt.addr;
      p.append(btn, ' ' + a.street + ', ' + a.city + ', ' + a.state + ' ' + a.zip);
    } else {
      p.setAttribute('data-broker-address-missing', '1');
      p.append('Add the Broker address on your ');
      const link = document.createElement('a');
      link.href = '#/profile';
      link.textContent = 'Profile';
      p.append(link, ' so you can fill it in here.');
    }
    box.append(p);
  };
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-use-broker-address]');
    if (!btn || prompt.type !== 'fill') return;
    fillMailFromBroker(form, prompt.addr);
  });
  form.addEventListener('change', (e) => { if (!e.target || e.target.name === 'payout_method') draw(); });
  draw();
}

