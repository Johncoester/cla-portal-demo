/* FF-120 (Francis, Dec 9 2026 5:59 PM ET; confirmed 6:28 PM ET: "A. Yes B. Yes C. Additional"). Fake data only.
 * An agent uploads their wire instructions as a PDF on My Agent Profile, next to the typed bank fields. Choosing Wire and Yes on the
 * Commission information task attaches a copy to that task for CLA Title. Only the agent sees their profile PDF; staff on the file see the
 * task copy; buyers, sellers and other agents see neither. The SQL and storage rules are tested in test-ff-120-wire-pdf-sql.sh. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm, prepareWireDefault } from '../js/pages/dealtaskform.js';
import { wireDefaultSectionHtml } from '../js/pages/agent-wire-default.js';
import { mountWirePdfBlock, taskWirePdfHtml } from '../js/pages/agent-wire-pdf.js';
import { checkWirePdfFile, looksLikePdf, wirePdfTaskAction, wirePdfSummary, WIRE_PDF_MAX_BYTES, WIRE_PDF_TYPE_MSG, WIRE_PDF_SIZE_MSG, WIRE_PDF_NOT_PDF_MSG } from '../js/data/wire-pdf.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [...((form && form.querySelectorAll) ? form.querySelectorAll('input,select,textarea') : [])]
      .filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button' && !((el.type === 'radio' || el.type === 'checkbox') && !el.checked))
      .map((el) => [el.name, el.value == null ? '' : String(el.value)]);
  }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
  get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; }
};
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const rejects = async (p, re) => { try { await p(); return false; } catch (e) { return !re || re.test(String(e && e.message)); } };
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 30));
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n% fake wire instructions (test data)\n%%EOF\n');
const pdfFile = (name = 'First Bank wire.pdf') => new File([PDF_BYTES], name, { type: 'application/pdf' });

// --- the file checks (before anything is uploaded)
ok(checkWirePdfFile(pdfFile()).name === 'First Bank wire.pdf', 'a PDF is accepted');
ok(await rejects(async () => checkWirePdfFile(new File([PDF_BYTES], 'wire.png', { type: 'image/png' })), new RegExp(WIRE_PDF_TYPE_MSG.slice(0, 20))), 'a picture is refused with a plain sentence');
ok(await rejects(async () => checkWirePdfFile({ name: 'wire.pdf', type: 'application/msword', size: 10 }), /Only PDF/), 'a file named .pdf with another type is refused');
ok(await rejects(async () => checkWirePdfFile({ name: 'wire.pdf', type: 'application/pdf', size: WIRE_PDF_MAX_BYTES + 1 }), /larger than 10 MB/), 'a PDF over 10 MB is refused');
ok(await rejects(async () => checkWirePdfFile({ name: 'wire.pdf', type: 'application/pdf', size: 0 }), /empty/), 'an empty file is refused');
ok(looksLikePdf(PDF_BYTES) && !looksLikePdf(new TextEncoder().encode('GIF89a')), 'the first bytes must be %PDF-');
ok(WIRE_PDF_MAX_BYTES === 10485760 && /10485760/.test(src('../supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql')), 'the 10 MB limit matches the bucket');
ok(wirePdfSummary({ fileName: 'a.pdf', sizeBytes: 1536 }) === 'a.pdf (2 KB)', 'the PDF is summarised by name and size');
const mine = { path: 'u/profile/x.pdf' };
ok(wirePdfTaskAction({ payout: 'Wire', choice: 'yes', mine, onTask: null }) === 'attach', 'Wire + Yes + a saved PDF attaches it');
ok(wirePdfTaskAction({ payout: 'Wire', choice: 'yes', mine, onTask: { sourcePath: 'u/profile/x.pdf' } }) === 'none', 'the same PDF is not copied twice');
ok(wirePdfTaskAction({ payout: 'Wire', choice: 'yes', mine: { path: 'u/profile/y.pdf' }, onTask: { sourcePath: 'u/profile/x.pdf' } }) === 'attach', 'a replaced profile PDF is attached again on the next save');
ok(wirePdfTaskAction({ payout: 'Wire', choice: 'no', mine, onTask: { sourcePath: 'u/profile/x.pdf' } }) === 'detach', 'No takes it off the task');
ok(wirePdfTaskAction({ payout: 'Check', choice: 'yes', mine, onTask: { sourcePath: 'u/profile/x.pdf' } }) === 'detach', 'another payout method takes it off the task');
ok(wirePdfTaskAction({ payout: 'Wire', choice: 'yes', mine: null, onTask: { sourcePath: 'u/profile/x.pdf' } }) === 'none', 'removing the profile PDF later keeps the copy already sent on the task');
ok(wirePdfTaskAction({ payout: 'Check', choice: '', mine, onTask: null }) === 'none', 'no Wire, nothing attached');

// --- the mock adapter: who can save and read
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
const taskId = 't-1-commissions-bagent';
const asUser = async (id) => { await api.signInDev(id); return api.getSession(); };
await asUser('u-bagent');
ok((await api.getMyWirePdf()) === null, 'nothing saved yet reads as nothing');
const saved = await api.saveMyWirePdf(pdfFile());
ok(saved && saved.fileName === 'First Bank wire.pdf' && /^u-bagent\/profile\/[0-9a-f-]{36}\.pdf$/.test(saved.path), 'the buyer agent saves a PDF into their own folder');
ok(typeof (await api.readWirePdfUrl(saved.path)) === 'string', 'the agent can open their own PDF');
await asUser('u-lagent'); ok((await api.getMyWirePdf()) === null && await rejects(() => api.readWirePdfUrl(saved.path)), 'another agent sees nothing and cannot open it');
await asUser('u-buyer'); ok((await api.getMyWirePdf()) === null && await rejects(() => api.saveMyWirePdf(pdfFile()), /Not available/) && await rejects(() => api.readWirePdfUrl(saved.path)), 'a buyer sees nothing, cannot save one and cannot open it');
await asUser('u-seller'); ok((await api.getMyWirePdf()) === null && await rejects(() => api.readWirePdfUrl(saved.path)), 'a seller sees nothing and cannot open it');
await asUser('u-proc'); ok((await api.getMyWirePdf()) === null && await rejects(() => api.saveMyWirePdf(pdfFile()), /Not available/) && await rejects(() => api.readWirePdfUrl(saved.path)), 'the processor cannot open the profile copy (like the typed fields)');
await asUser('u-lagent'); ok(!!(await api.saveMyWirePdf(pdfFile('Listing.pdf'))), 'the listing agent can save a PDF on their profile too');

// --- the Commission task (buyer agent): Wire + Yes attaches it
const open = async (id) => { const user = await asUser(id); const t = await api.getTask(taskId); await prepareWireDefault({ api, user, t }); return { user, t }; };
const a = await open('u-bagent');
ok(a.t.wirePdfOwner === true && a.t.wirePdf && a.t.wirePdf.mine && a.t.wirePdf.mine.fileName === 'First Bank wire.pdf' && !a.t.wireDefault, 'the agent with only a PDF saved gets it on their Commission task');
const htmlText = toText(intakeFormHtml(a.t, { page: true, state: 'MD' }));
ok(htmlText.includes('data-wire-default-prompt') && htmlText.includes('data-wire-pdf-summary') && htmlText.includes('First Bank wire.pdf'), 'the wire question names the saved PDF');
ok(!htmlText.includes('data-wire-default-summary'), 'with no typed default, the question shows no bank summary');
document.body.innerHTML = htmlText;
mountIntakeForm(document.body, { api, t: a.t, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
const q = (n) => form.querySelector(`[name="${n}"]`);
[...q('payout_method').querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); if (o.getAttribute('value') === 'Wire') o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
q('payout_method').dispatchEvent(new Event('change', { bubbles: true }));
ok(form.querySelector('input[name="wd_choice"][value="yes"]').checked && !q('bank_name').value && q('bank_name').value !== 'undefined', 'Yes is chosen and a PDF-only default fills no bank box');
let syncs = 0; const origSync = api.syncTaskWirePdf; api.syncTaskWirePdf = (...args) => { syncs++; return origSync.apply(api, args); };
form.querySelector('button[data-mode="save"]').dispatchEvent(new Event('click', { bubbles: true }));
form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await tick();
ok(syncs === 1, 'saving the task attaches the PDF once');
form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await tick();
ok(syncs === 1, 'saving again does not copy it again');
api.syncTaskWirePdf = origSync;

// who sees the task copy
await asUser('u-proc');
const staffRead = await api.getTaskWirePdf(taskId);
ok(staffRead && staffRead.task && staffRead.task.fileName === 'First Bank wire.pdf' && staffRead.mine === null, 'the processor sees the PDF on the task, and not the agent\'s profile copy');
ok(typeof (await api.readWirePdfUrl(staffRead.task.path)) === 'string', 'the processor can open the task copy');
const p = await open('u-proc');
const staffHtml = toText(intakeFormHtml(p.t, { page: true, state: 'MD' }));
ok(staffHtml.includes('data-task-wire-pdf="staff"') && staffHtml.includes('View PDF') && staffHtml.includes('First Bank wire.pdf'), 'staff see "Wire instructions PDF" with a View PDF button on the task');
ok(!staffHtml.includes('data-wire-default-prompt'), 'staff get no wire question');
await asUser('u-buyer'); ok((await api.getTaskWirePdf(taskId)) === null && await rejects(() => api.readWirePdfUrl(staffRead.task.path)), 'the buyer gets nothing from the task and cannot open the copy');
await asUser('u-seller'); ok((await api.getTaskWirePdf(taskId)) === null && await rejects(() => api.readWirePdfUrl(staffRead.task.path)), 'the seller gets nothing from the task and cannot open the copy');
await asUser('u-lagent'); ok((await api.getTaskWirePdf(taskId)) === null && await rejects(() => api.readWirePdfUrl(staffRead.task.path)), 'the listing agent gets nothing from the buyer agent\'s task');
ok(taskWirePdfHtml({ wirePdf: null }) === '' && taskWirePdfHtml({ wirePdf: { task: null, mine: null } }) === '', 'no attachment, no line');

// replace / remove on the profile keeps what was sent on the task
await asUser('u-bagent');
const replaced = await api.saveMyWirePdf(pdfFile('New wire.pdf'));
ok(replaced.fileName === 'New wire.pdf' && replaced.path !== saved.path, 'replacing the PDF stores a new file');
await api.clearMyWirePdf();
ok((await api.getMyWirePdf()) === null, 'removing the PDF works');
await asUser('u-proc'); ok((await api.getTaskWirePdf(taskId)).task.fileName === 'First Bank wire.pdf', 'the task still shows the PDF the agent sent with it');

// No takes it off the task
await asUser('u-bagent'); await api.saveMyWirePdf(pdfFile());
const b = await open('u-bagent');
b.t.formData = { ...(b.t.formData || {}), payout_method: 'Wire' };
document.body.innerHTML = toText(intakeFormHtml(b.t, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: b.t, afterSave() {} });
const f2 = document.querySelector('form[data-intake-form]');
const noBox = f2.querySelector('input[name="wd_choice"][value="no"]'); noBox.checked = true; noBox.dispatchEvent(new Event('change', { bubbles: true }));
f2.querySelector('button[data-mode="save"]').dispatchEvent(new Event('click', { bubbles: true }));
f2.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await tick();
await asUser('u-proc'); ok((await api.getTaskWirePdf(taskId)).task === null, 'after the agent picks No, the task shows no PDF');

// --- the profile block: checks before upload, one small read on open, the file only on click
{
  const calls = { get: 0, save: 0, url: 0 };
  const stub = { getMyWireDefaultMasked: async () => null, getMyWirePdf: async () => { calls.get++; return null; }, saveMyWirePdf: async (f) => { calls.save++; return { path: 'u/profile/a.pdf', fileName: f.name, sizeBytes: f.size }; },
    readWirePdfUrl: async () => { calls.url++; return 'https://example.test/signed'; }, clearMyWirePdf: async () => {} };
  document.body.innerHTML = toText(wireDefaultSectionHtml());
  await mountWirePdfBlock(document.body, { api: stub });
  const box = document.querySelector('[data-wire-pdf-box]');
  ok(calls.get === 1 && calls.url === 0, 'opening the profile makes one small read and fetches no file');
  ok(box.querySelector('[data-wire-pdf-state]').textContent === 'No PDF saved yet.' && box.querySelector('[data-wire-pdf-view]').hasAttribute('hidden'), 'with nothing saved, View PDF is hidden');
  ok(box.querySelector('input[type="file"]').getAttribute('accept') === 'application/pdf,.pdf', 'the picker asks for PDF files');
  const input = box.querySelector('[data-wire-pdf-file]');
  const choose = async (f) => { Object.defineProperty(input, 'files', { value: [f], configurable: true }); input.dispatchEvent(new Event('change')); await tick(); };
  await choose(new File([new TextEncoder().encode('GIF89a fake')], 'wire.pdf', { type: 'application/pdf' }));
  const err = box.querySelector('[data-wire-pdf-err]');
  ok(calls.save === 0 && err.textContent === WIRE_PDF_NOT_PDF_MSG && !err.hasAttribute('hidden'), 'a renamed picture is refused before upload, in plain words');
  await choose(new File([PDF_BYTES], 'wire.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  ok(calls.save === 0 && err.textContent === WIRE_PDF_TYPE_MSG, 'a Word file is refused before upload');
  await choose({ name: 'big.pdf', type: 'application/pdf', size: WIRE_PDF_MAX_BYTES + 1, slice: () => new Blob([PDF_BYTES]) });
  ok(calls.save === 0 && err.textContent === WIRE_PDF_SIZE_MSG, 'a PDF over 10 MB is refused before upload');
  await choose(pdfFile());
  ok(calls.save === 1 && err.hasAttribute('hidden') && /Saved: First Bank wire\.pdf/.test(box.querySelector('[data-wire-pdf-state]').textContent) && !box.querySelector('[data-wire-pdf-view]').hasAttribute('hidden'), 'a real PDF is saved and View PDF appears');
}

// --- wiring, speed and boundaries
const sbSrc = src('../js/data/supabase-wire-pdf.js');
ok(sbSrc.includes('createSignedUrl(path, WIRE_PDF_SIGNED_SECONDS)') && !/getPublicUrl/.test(sbSrc), 'files open through short-lived signed links, never a public URL');
ok(/upsert: false/.test(sbSrc) && !/upsert: true/.test(sbSrc), 'uploads never overwrite a file');
const pdfUi = src('../js/pages/agent-wire-pdf.js');
ok((pdfUi.match(/readWirePdfUrl\(/g) || []).length === 1 && /openWirePdf\(api, cur\.path/.test(pdfUi), 'the signed link is made only when View PDF is clicked');
const form0 = src('../js/pages/dealtaskform.js');
ok(/Promise\.all\(\[api\.getMyWireDefault\(\), api\.getTaskWirePdf/.test(form0), 'on the Commission task the PDF read runs alongside the saved default read, not after it');
const adapter = src('../js/data/supabase-adapter.js');
ok(adapter.includes("warmPut('wirepdf:' + h.id") && adapter.includes("warmTake('wirepdf:' + id)"), 'the task\'s PDF read starts with the task row (no extra wait)');
ok(src('../js/pages/agent-wire-default.js').includes('mountWirePdfBlock(box, { api }).catch'), 'the profile PDF read is not awaited before the typed fields');
const sql = src('../supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql');
ok(/values \('agent-wire-pdfs', 'agent-wire-pdfs', false, 10485760, array\['application\/pdf'\]/.test(sql), 'the bucket is private, 10 MB, PDF only');
ok(!/create policy[^;]*for update/i.test(sql), 'there is no storage update policy (files are never overwritten)');
ok(/revoke all on table public\.agent_wire_pdf from public, anon, authenticated/.test(sql) && /revoke all on table public\.task_wire_pdf from public, anon, authenticated/.test(sql), 'both tables have no direct grant');
ok(/supabase\/rollbacks\/20261209200000_ff120_agent_wire_pdf\.sql/.test(sql), 'the database file names its rollback');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
