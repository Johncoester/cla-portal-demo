/* Speed round nine (Dec 9 2026). Test Bot at 0800 on TEST: (f) a Place Order click about 1 s after reloading Orders read the directory and the staff
 * logins itself (the early start waited 800 ms after Orders drew); (d) a task opened from the Tasks tab read its template, saved answers, fees and
 * note only after the task row came back (two round trips in a row); the off-screen Place Order warm-up could miss its start. Fake data only, no hosted project, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0810.js */
import { readFileSync } from 'node:fs';
import { readHostedTaskParts } from '../js/data/task-actions.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 30; const log = []; const t0 = Date.now(); const at = () => Date.now() - t0;
const TID = '11111111-2222-4333-8444-555555555555'; const DID = 'dddddddd-2222-4333-8444-555555555555';
const row = (over = {}) => ({ id: TID, deal_id: DID, title: 'Commission', assigned_role: 'Buyer Agent', status: 'todo', kind: 'form', template_id: 'tpl1', template_code: 'commissions', ...over });
const fakeSb = (fresh) => {
  const q = (t) => { const o = {}; let single = false;
    ['select', 'eq', 'in', 'order', 'limit'].forEach((m) => { o[m] = () => o; });
    o.single = () => { single = true; return o; }; o.maybeSingle = o.single;
    o.then = (a, b) => (async () => { const rec = { what: t, start: Date.now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = Date.now();
      if (t === 'tasks') return { data: single ? fresh : [fresh], error: null };
      if (t === 'task_templates') return { data: { id: 'tpl1', code: 'commissions', version: 1, fields: [] }, error: null };
      return { data: [], error: null }; })().then(a, b);
    return o; };
  return { from: q, async rpc(name) { const rec = { what: 'rpc ' + name, start: Date.now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = Date.now(); return { data: name === 'get_task_form' ? { a: 1 } : [], error: null }; } };
};
const first = (w) => log.find((r) => r.what === w);
const count = (w) => log.filter((r) => r.what === w).length;

// 1. no held list: as before, the template and answers start after the task row
{
  log.length = 0; const heads = [];
  const parts = await readHostedTaskParts(fakeSb(row()), TID, { onHead: (h) => heads.push(h) });
  ok(first('task_templates').start >= first('tasks').end && first('rpc get_task_form').start >= first('tasks').end, 'without the Tasks tab list, the template and saved answers wait for the task row (unchanged)');
  ok(parts.formRpc0 && parts.formRpc0.data && parts.tp && parts.tp.data && heads.length === 1, 'the parts come back as before, and the kind of task is announced once');
}
// 2. held list from the Tasks tab: everything starts together; the fresh row still decides
{
  log.length = 0; const heads = [];
  const parts = await readHostedTaskParts(fakeSb(row({ status: 'done' })), TID, { onHead: (h) => heads.push(h), hint: Promise.resolve({ rows: [row()], off: [] }) });
  ok(first('task_templates').start < first('tasks').end && first('rpc get_task_form').start < first('tasks').end && first('rpc deal_contacts').start < first('tasks').end, 'with the Tasks tab list held, the template, saved answers and file people start with the task read (one round trip, not two)');
  ok(heads.length === 1 && heads[0].templateCode === 'commissions', 'the fees and note start from the held row at once (announced once)');
  ok(parts.row.status === 'done' && count('task_templates') === 1 && count('rpc get_task_form') === 1, 'the fresh task row is what the page gets; nothing is read twice');
}
// 3. the held row is out of date (another template): the reads start again for the fresh row
{
  log.length = 0; const heads = [];
  await readHostedTaskParts(fakeSb(row({ template_id: 'tpl2' })), TID, { onHead: (h) => heads.push(h), hint: Promise.resolve({ rows: [row()], off: [] }) });
  const tpl = log.filter((r) => r.what === 'task_templates');
  ok(tpl.length === 2 && tpl[1].start >= first('tasks').end && heads.length === 2, 'when the fresh row names another template, its template and answers are read again for the fresh row');
}
// 4. a held list without this task, or one that failed, changes nothing
{
  log.length = 0;
  await readHostedTaskParts(fakeSb(row()), TID, { hint: Promise.reject(new Error('x')) });
  ok(first('task_templates').start >= first('tasks').end, 'a failed held list is ignored');
  log.length = 0;
  await readHostedTaskParts(fakeSb(row()), TID, { hint: Promise.resolve({ rows: [row({ id: 'other' })] }) });
  ok(first('task_templates').start >= first('tasks').end, 'a held list without this task is ignored');
}

// source pins
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const orders = src('js/pages/orders.js'); const app = src('js/app.js'); const ad = src('js/data/supabase-adapter.js'); const tool = src('tools/modulepreload.mjs'); const index = src('index.html');
ok(!/readPlaceOrderPeopleEarly\(\);[^\n]*\}, 800\)/.test(orders) && /requestAnimationFrame\(\(\) => setTimeout\(startPeople, 0\)\)/.test(orders), 'orders.js: the Place Order people list starts as soon as Orders has painted (not 800 ms later)');
ok(/function warmLayoutSoon\(\)/.test(app) && /placeOrderMod = m; warmLayoutSoon\(\)/.test(app) && /placeOrderCtx = \{ api, user: u \}; warmLayoutSoon\(\);/.test(app), 'app.js: the layout warm-up starts when both the page code and the painted page are there, in either order');
ok(/heldTaskRows\(dealId\)/.test(ad) && /warmTaskRead\(hint\.sub, id\)/.test(ad), 'adapter: a task read gets the held Tasks tab list as a hint');
ok(/'deal\/task': \['js\/pages\/dealtaskform\.js', 'js\/pages\/deal-tab\.js'\]/.test(tool) && /"deal\/task":\["js\/pages\/dealtaskform\.js\?v=\d+"/.test(index) && /window\.claPreload\('deal\/task'\)/.test(app), 'the task form files are fetched flat once a file page has painted');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('speed 0810 passed');
process.exit(0);
