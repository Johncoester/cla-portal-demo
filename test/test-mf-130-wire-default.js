/* MF-130 (Matt Landsberg, Dec 6 2026; Dec 7: "saved default on their profile/preferences"). Fake data only.
 * An agent saves commission wire instructions on their profile. On the Commission information task, choosing Wire fills them in and asks
 * "Send to the wire instructions previously provided?". Only that agent sees the default. No buyer, seller, staff or other agent does. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm, prepareWireDefault } from '../js/pages/dealtaskform.js';
import { cleanWireDefault, wireDefaultSummary, WIRE_DEFAULT_QUESTION } from '../js/data/wire-default.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [...((form && form.querySelectorAll) ? form.querySelectorAll('input,select,textarea') : [])]
      .filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button' && !((el.type === 'radio' || el.type === 'checkbox') && !el.checked))
      .map((el) => [el.name, el.value == null ? '' : String(el.value)]);
  }
  *entries() { yield* this.pairs; }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
  get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; }
};
const src0 = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const rejects = async (p, re) => { try { await p(); return false; } catch (e) { return !re || re.test(String(e && e.message)); } };

ok(WIRE_DEFAULT_QUESTION === 'Send to the wire instructions previously provided?', "the question is Matt's wording");
const GOOD = { bankName: 'First Bank', accountName: 'Bianca Buyeragent', routing: '021000021', account: '123456789' };
ok(cleanWireDefault(GOOD).account === '123456789' && wireDefaultSummary(GOOD) === 'First Bank, account ending 6789', 'a good default is accepted and summarised with the last 4 digits only');
for (const [label, bad] of [['bad routing', { ...GOOD, routing: '021000022' }], ['short account', { ...GOOD, account: '123' }], ['no bank', { ...GOOD, bankName: ' ' }], ['no name', { ...GOOD, accountName: '' }]]) {
  let threw = false; try { cleanWireDefault(bad); } catch (e) { threw = true; } ok(threw, `${label} is refused`);
}

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
const taskId = 't-1-commissions-bagent';
const asUser = async (id) => { await api.signInDev(id); return api.getSession(); };
const open = async (id) => { const user = await asUser(id); const t = await api.getTask(taskId).catch(() => ({ id: taskId, templateCode: 'commissions', assignedRole: 'Buyer Agent', canFill: true, fields: [{ k: 'payout_method' }] })); await prepareWireDefault({ api, user, t }); return { user, t }; };

// who can save and read
await asUser('u-bagent');
ok((await api.getMyWireDefault()) === null, 'nothing saved yet reads as nothing');
await api.saveMyWireDefault(GOOD);
ok((await api.getMyWireDefault()).account === '123456789', 'the agent reads back what they saved');
await asUser('u-lagent'); ok((await api.getMyWireDefault()) === null, 'another agent sees nothing');
await asUser('u-buyer'); ok((await api.getMyWireDefault()) === null && await rejects(() => api.saveMyWireDefault(GOOD), /Not available/), 'a buyer sees nothing and cannot save one');
await asUser('u-proc'); ok((await api.getMyWireDefault()) === null && await rejects(() => api.saveMyWireDefault(GOOD), /Not available/), 'the processor sees nothing and cannot save one');

// the task form
const a = await open('u-bagent');
ok(!!a.t.wireDefault && a.t.wireDefault.bankName === 'First Bank', 'the agent who saved one gets it on their commission task');
let htmlText = toText(intakeFormHtml(a.t, { page: true, state: 'MD' }));
ok(htmlText.includes('data-wire-default-prompt') && htmlText.includes(WIRE_DEFAULT_QUESTION) && htmlText.includes('First Bank, account ending 6789') && !htmlText.includes('123456789'), 'the question names the bank and the last 4 digits, never the full number');
ok(htmlText.indexOf('name="payout_method"') < htmlText.indexOf('data-wire-default-prompt') && htmlText.indexOf('data-wire-default-prompt') < htmlText.indexOf('name="bank_name"'), 'the question sits between the payout choice and the bank fields');
const other = await open('u-lagent');
ok(!other.t.wireDefault && !toText(intakeFormHtml(other.t, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'another agent gets no question');
const proc = await open('u-proc');

// MF-130 follow-up: a masked read (View as) is not offered on the Commission task, so no bullets go into the boxes
{
  const user = await asUser('u-bagent');
  const base = { id: taskId, templateCode: 'commissions', assignedRole: 'Buyer Agent', canFill: true, fields: [{ k: 'payout_method' }] };
  const maskedApi = { getMyWireDefault: async () => ({ ...GOOD, routing: '\u2022\u2022\u2022\u20220021', account: '\u2022\u2022\u2022\u20226789', masked: true }) };
  const tm = await prepareWireDefault({ api: maskedApi, user, t: { ...base } });
  ok(!tm.wireDefault && !toText(intakeFormHtml(tm, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'a masked (View as) wire default is not offered on the Commission task');
  const fullApi = { getMyWireDefault: async () => ({ ...GOOD }) };
  const tf = await prepareWireDefault({ api: fullApi, user, t: { ...base } });
  ok(!!tf.wireDefault && tf.wireDefault.account === '123456789', 'a full wire default is still offered on the Commission task');
  const sbSrc = src0('../js/data/supabase-agent-invite.js');
  ok(/async getMyWireDefault\(\) \{[^\n]*\.\.\.\(r\.masked \? \{ masked: true \} : \{\}\)/.test(sbSrc), 'the Supabase adapter passes the masked flag through from get_my_wire_default');
}
ok(!proc.t.wireDefault && !toText(intakeFormHtml(proc.t, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'the processor gets no question');

// MF-130 fix 2: on a file the deal shell rewrites an outside user's role to their role on that file and keeps accountRole 'Outside user'.
// The buyer agent must still get the question there. Buyers only: the Listing Agent's Commission task never asks it.
{
  const base = { id: taskId, templateCode: 'commissions', assignedRole: 'Buyer Agent', canFill: true, fields: [{ k: 'payout_method' }] };
  let calls = 0;
  const fullApi = { getMyWireDefault: async () => { calls++; return { ...GOOD }; } };
  const onFile = { id: 'u-bagent', role: 'Buyer Agent', accountRole: 'Outside user' };
  const tb = await prepareWireDefault({ api: fullApi, user: onFile, t: { ...base } });
  ok(calls === 1 && !!tb.wireDefault && toText(intakeFormHtml(tb, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'on a file, the buyer agent (role Buyer Agent, account Outside user) gets the wire question');
  // MF-130 fix 2 (CI on ffd230a9): test-commission-task-reads.js builds the agent as role 'Outside user' with accountRole 'Buyer Agent'.
  // That shape must still get the saved wire default read, so the check accepts 'Outside user' in either field.
  calls = 0;
  const swapped = { id: 'u-bagent', role: 'Outside user', accountRole: 'Buyer Agent' };
  const tsw = await prepareWireDefault({ api: fullApi, user: swapped, t: { ...base } });
  ok(calls === 1 && !!tsw.wireDefault, 'the buyer agent as role Outside user with accountRole Buyer Agent still gets the saved wire default read');
  calls = 0;
  const lFile = { id: 'u-lagent', role: 'Listing Agent', accountRole: 'Outside user' };
  const tl = await prepareWireDefault({ api: fullApi, user: lFile, t: { ...base, assignedRole: 'Listing Agent' } });
  ok(calls === 0 && !tl.wireDefault && !toText(intakeFormHtml(tl, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'the Listing Agent\'s Commission task never asks the wire question (buyers only)');
  calls = 0;
  const staff = { id: 'u-proc', role: 'Processor' };
  const ts = await prepareWireDefault({ api: fullApi, user: staff, t: { ...base } });
  ok(calls === 0 && !ts.wireDefault, 'staff get no wire question on the Commission task');
  calls = 0;
  const maskedApi2 = { getMyWireDefault: async () => { calls++; return { ...GOOD, routing: '\u2022\u2022\u2022\u20220021', account: '\u2022\u2022\u2022\u20226789', masked: true }; } };
  const tv = await prepareWireDefault({ api: maskedApi2, user: onFile, t: { ...base } });
  ok(!tv.wireDefault && !toText(intakeFormHtml(tv, { page: true, state: 'MD' })).includes('data-wire-default-prompt'), 'staff View as the buyer agent on a file: a masked default is not offered');
  const stale = ' How you want to be paid can later be saved on your agent profile as a default; that profile default is not built yet.';
  const noteTask = { ...base, fields: [{ k: 'agent_fees_note', label: 'Your commission', type: 'info', text: 'Your commission amount is kept in the Agent fees box.' + stale }, { k: 'payout_method' }] };
  const noteHtml = toText(intakeFormHtml(noteTask, { page: true, state: 'MD' }));
  ok(noteHtml.includes('Your commission amount is kept in the Agent fees box.') && !noteHtml.includes('not built yet'), 'the Commission task no longer says the profile default is not built yet');
}

await asUser('u-bagent');
const saves = [];
const origSave = api.saveTaskForm; api.saveTaskForm = (id, data, o) => { saves.push(data); return origSave.call(api, id, data, o); };
document.body.innerHTML = htmlText;
mountIntakeForm(document.body, { api, t: a.t, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
const q = (n) => form.querySelector(`[name="${n}"]`);
const prompt = form.querySelector('[data-wire-default-prompt]');
ok(prompt.hidden === true || prompt.hasAttribute('hidden'), 'the question is hidden until Wire is chosen');
[...q('payout_method').querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); if (o.getAttribute('value') === 'Wire') o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
q('payout_method').dispatchEvent(new Event('change', { bubbles: true }));
ok(!prompt.hasAttribute('hidden'), 'choosing Wire shows the question');
ok(q('bank_name').value === 'First Bank' && q('account_name').value === 'Bianca Buyeragent' && q('routing').value === '021000021' && q('account').value === '123456789', 'a blank wire section fills in on its own');
ok(form.querySelector('input[name="wd_choice"][value="yes"]').checked, 'Yes is already chosen');
const no = form.querySelector('input[name="wd_choice"][value="no"]'); no.checked = true; no.dispatchEvent(new Event('change', { bubbles: true }));
ok(!q('bank_name').value && !q('account').value && !q('routing').value && !q('account_name').value, 'No clears the four boxes so they can type different ones');
const yes = form.querySelector('input[name="wd_choice"][value="yes"]'); yes.checked = true; yes.dispatchEvent(new Event('change', { bubbles: true }));
ok(q('account').value === '123456789', 'Yes fills them again');
q('brokerage').value = q('brokerage').value || 'Test Realty'; q('license_id').value = q('license_id').value || 'L-1';
form.querySelector('button[data-mode="save"]').dispatchEvent(new Event('click', { bubbles: true }));
form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 50));
ok(saves.length > 0 && saves.every((d) => !('wd_choice' in d)) && saves[saves.length - 1].account === '123456789', 'the saved answers carry the bank fields and never the Yes / No choice');
api.saveTaskForm = origSave;

// typed answers are never overwritten
const typed = await open('u-bagent');
typed.t.formData = { ...(typed.t.formData || {}), payout_method: 'Wire', bank_name: 'Other Bank', account_name: 'Pat', routing: '011000015', account: '555555' };
document.body.innerHTML = toText(intakeFormHtml(typed.t, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: typed.t, afterSave() {} });
const f2 = document.querySelector('form[data-intake-form]');
ok(f2.querySelector('[name="bank_name"]').value === 'Other Bank' && !f2.querySelector('input[name="wd_choice"]:checked'), 'wire details already typed are not overwritten and nothing is chosen for them');

// masked read for the profile page, and the profile page's wording
await asUser('u-bagent');
const masked = await api.getMyWireDefaultMasked();
ok(masked && masked.bankName === 'First Bank' && masked.account === '\u2022\u2022\u2022\u20226789' && masked.routing === '\u2022\u2022\u2022\u20220021' && masked.masked === true, 'the masked read gives the bank and the last 4 digits only');
ok((await api.getMyWireDefault()).account === '123456789', 'the full read (Commission task pre-fill) is still full');
await asUser('u-proc'); ok((await api.getMyWireDefaultMasked()) === null, 'the processor gets nothing from the masked read');
const section = src0('../js/pages/agent-wire-default.js');
ok(!/api\.getMyWireDefault\(/.test(section) && (section.match(/api\.getMyWireDefaultMasked\(/g) || []).length === 2, 'the profile page reads only through the masked read');
ok(section.includes('Only you can see these. CLA Title sees what you submit on a Commission task.') && !section.includes('Only you and the CLA processor can see them'), 'the profile text says only the agent can see the saved default');
const mockSrc = src0('../js/data/mock-part-agent-invite.js');
ok(/const wireAgent = \(u\) => \{ if \(!u \|\| !isOutside\(u\.role\) \|\| u\.status !== 'active'\) return false;/.test(mockSrc), 'the mock mirrors the active-agent check');
ok(/p\.removed_at is null and p\.status = 'active'\)/.test(src0('../supabase/migrations/20261208050000_mf130_agent_wire_default.sql')), 'the SQL helper requires an active profile');

// clear
await asUser('u-bagent'); await api.clearMyWireDefault();
ok((await api.getMyWireDefault()) === null, 'removing the saved default works');
const after = await open('u-bagent'); ok(!after.t.wireDefault, 'no saved default, no question');

// wiring and boundaries
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const profile = src('../js/pages/profile.js');
ok(profile.includes('wireDefaultSectionHtml()') && profile.includes('mountWireDefaultSection(root, { api })'), 'My Agent Profile has the saved wire instructions section');
ok(profile.indexOf('wireDefaultSectionHtml()') < profile.indexOf("const gmail = !agent"), 'the section is on the agent profile only, not the staff profile');
ok(src('../js/pages/dealtasks.js').includes('prepareWireDefault({ api, user, t: full })'), 'the Tasks tab expander asks the question too');
const sql = src('../supabase/migrations/20261208050000_mf130_agent_wire_default.sql');
ok(/enable row level security/.test(sql) && !/create policy/i.test(sql) && /revoke all on table public\.agent_wire_default from public, anon, authenticated/.test(sql), 'the table has RLS on, no policy and no direct grant');
ok(!/log_activity|raise notice|insert into public\.activity/i.test(sql), 'the numbers are not written to the activity log');
ok(!/wire_default|WireDefault/.test(src('../js/data/automation.js')), 'automation (emails) never reads the saved default');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
