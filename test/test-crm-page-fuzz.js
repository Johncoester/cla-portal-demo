/* Field x operator x type against applyCriteria, and the same words as dealHay and cfSearch.
 * node test/test-crm-page-fuzz.js
 * With the scratch database: TZ=America/New_York PGDATABASE=cla_list_page_N node test/test-crm-page-fuzz.js
 * A served criterion that disagrees with the list is a failure. Anything not proven equal stays on the full list. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { applyCriteria, moduleFields, opsFor } from '../js/data/crm-analytics.js';
import { crmSort } from '../js/data/crm.js';
import { criteriaServedExactly, sortServed } from '../js/data/crm-page-criteria.js';
import { applyOrderFields } from '../js/data/crm-deal-order-fields.js';
import { flattenCustom, cfKey } from '../js/data/crm-config.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const CF = [
  { id: 'a1000000-0000-4000-8000-000000000011', type: 'text', value: 'Hello note' },
  { id: 'a1000000-0000-4000-8000-000000000012', type: 'textarea', value: 'A longer note' },
  { id: 'a1000000-0000-4000-8000-000000000013', type: 'email', value: 'ada@example.test' },
  { id: 'a1000000-0000-4000-8000-000000000014', type: 'url', value: 'https://example.test' },
  { id: 'a1000000-0000-4000-8000-000000000015', type: 'phone', value: '(301) 555-0100' },
  { id: 'a1000000-0000-4000-8000-000000000016', type: 'number', value: 99999 },
  { id: 'a1000000-0000-4000-8000-000000000017', type: 'currency', value: 1250 },
  { id: 'a1000000-0000-4000-8000-000000000018', type: 'percent', value: 12 },
  { id: 'a1000000-0000-4000-8000-000000000019', type: 'date', value: '2026-06-01' },
  { id: 'a1000000-0000-4000-8000-00000000001a', type: 'dropdown', value: 'Gold' },
  { id: 'a1000000-0000-4000-8000-00000000001b', type: 'checkbox', value: true },
  { id: 'a1000000-0000-4000-8000-00000000001c', type: 'user', value: 'u-ada' },
  { id: 'a1000000-0000-4000-8000-00000000001d', type: 'radio', value: 'East' },
  { id: 'a1000000-0000-4000-8000-00000000001e', type: 'text', value: 'hiddenvault', encrypted: true },
];
const cfg = { customFields: CF.map((f, i) => ({ id: f.id, entity: 'contact', label: f.type + ' ' + i, type: f.type, position: i, encrypted: !!f.encrypted })) };
const contactFields = moduleFields('contacts', cfg);
const dealFields = moduleFields('deals', cfg);

function valuesFor(field) {
  if (field.type === 'number' || field.type === 'currency' || field.type === 'percent') return ['1', '1000', '10.5'];
  if (field.type === 'date' || field.type === 'datetime') return ['cur_year', '2026-06-01', 'today'];
  if (field.type === 'picklist' || field.type === 'user') return ['Active', 'Active|Cold', 'Opened', 'Purchase'];
  if (field.type === 'boolean') return ['yes', 'no'];
  return ['Ann', '  rockville', 'vip, golf', '(removed)', 'md '];
}

let cases = 0;
let served = 0;
let held = 0;
const servedCases = [];
for (const [module, fields] of [['contacts', contactFields], ['deals', dealFields]]) {
  for (const field of fields) {
    for (const [op] of opsFor(field.type)) {
      for (const value of valuesFor(field)) {
        cases += 1;
        const criterion = { field: field.key, op, value };
        if (op === 'between' || op === 'not_between') criterion.value2 = field.type === 'date' || field.type === 'datetime' ? '2026-12-31' : '2';
        const on = criteriaServedExactly(module, [criterion], fields);
        if (!on) { held += 1; continue; }
        served += 1;
        servedCases.push({ module, field, criterion });
      }
    }
  }
}
ok(cases >= 850, 'fuzz covers field, operator and type (' + cases + ' cases, ' + served + ' served, ' + held + ' on the full list)');
ok(!criteriaServedExactly('contacts', [{ field: cfKey(CF[6].id), op: 'gt', value: '1' }], contactFields), 'currency gt is not served');
ok(!criteriaServedExactly('contacts', [{ field: cfKey(CF[4].id), op: 'contains', value: '301' }], contactFields), 'a phone custom field stays on the full list');
ok(!criteriaServedExactly('contacts', [{ field: cfKey(CF[9].id), op: 'is', value: 'Gold' }], contactFields), 'a dropdown custom field stays on the full list');
ok(!criteriaServedExactly('contacts', [{ field: cfKey(CF[10].id), op: 'is', value: 'yes' }], contactFields), 'a checkbox custom field stays on the full list');
ok(criteriaServedExactly('contacts', [{ field: 'archived', op: 'empty', value: '' }], contactFields), 'archived empty is served');
ok(!sortServed('contacts', cfKey(CF[6].id), { type: 'currency' }) && sortServed('contacts', cfKey(CF[0].id), { type: 'text' }), 'a number custom field has no sort arrow');

function psql(sql) {
  return execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', process.env.PGDATABASE, '-v', 'ON_ERROR_STOP=1', '-X', '-t', '-A', '-c', sql], { encoding: 'utf8' });
}
function asAdmin(sql) {
  const out = psql(`select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);\nset role authenticated;\n${sql}`);
  const lines = out.split('\n').map((s) => s.trim()).filter(Boolean);
  return lines[lines.length - 1];
}
function psqlFile(path) {
  return execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', process.env.PGDATABASE, '-v', 'ON_ERROR_STOP=1', '-X', '-t', '-A', '-f', path], { encoding: 'utf8' });
}

if (process.env.PGDATABASE) {
  const custom = {};
  for (const f of CF) if (!f.encrypted) custom[f.id] = f.value;
  custom[CF.find((f) => f.encrypted).id] = 'hiddenvault';
  const customSql = JSON.stringify(custom).replace(/'/g, "''");
  psql(`
    insert into public.crm_custom_fields (id, entity, label, type, encrypted) values
      ${CF.map((f) => `('${f.id}','contact','${f.type} field','${f.type === 'user' || f.type === 'radio' ? 'text' : f.type}',${f.encrypted ? 'true' : 'false'})`).join(',')}
    on conflict (id) do nothing;
    insert into public.contacts (id, first_name, last_name, email, phone, company, crm_city, crm_state, crm_zip, crm_county, title, role_in_company, relationship_status, lead_source, tags, crm_notes, crm_archived_at, custom, sales_volume_last_year, deals_closed_last_year, agent_split, created_at)
    values
      ('f1000000-0000-4000-8000-000000000001','Ann','Active','ann@fuzz.test','(301) 555-0100','Harbor','Rockville','MD','20850','Montgomery','Agent','Broker','Active','Google',array['vip','golf'],'private note',null,'${customSql}'::jsonb,10,2,50,'2026-03-01 15:00:00+00'),
      ('f1000000-0000-4000-8000-000000000002','Bea','Cold','bea@fuzz.test','','','','','','','','','Cold','',array[]::text[],'', '2026-02-01 15:00:00+00', '{}'::jsonb, null, null, null, '2020-01-01 15:00:00+00'),
      ('f1000000-0000-4000-8000-00000000000a','Blank','Fields','','','','','','','','','','','',array[]::text[],'', null, '{}'::jsonb, null, null, null, '2026-04-01 15:00:00+00'),
      ('f1000000-0000-4000-8000-00000000000b','','','noname@fuzz.test','','','','','','','','','','',array[]::text[],'', null, '{}'::jsonb, null, null, null, '2026-05-01 15:00:00+00')
    on conflict (id) do nothing;
    update public.contacts set mobile = '240-555-0101', crm_owner_id = '55555555-5555-4555-8555-555555555555' where id = 'f1000000-0000-4000-8000-00000000000a';
    update public.contacts set crm_archived_at = '2026-02-01 15:00:00+00' where id = 'f1000000-0000-4000-8000-000000000002';
    insert into public.deals (id, street, city, state, zip, file_number, purchase_price, loan_amount, status, closing_date, open_date, county, transaction_type, created_at, is_demo, lender_name, lender_contact)
    values
      ('d2000000-0000-4000-8000-000000000001','9 Hay','Rockville','MD','20850','FZ-1',1000,10,'Open','2026-12-20','2026-01-02','Montgomery','Purchase','2026-01-02 15:00:00+00',false,'','Lou Officer'),
      ('d2000000-0000-4000-8000-000000000002','2 Blank','','MD','','FZ-2',null,null,'Closed',null,'2026-02-02','','','2020-01-01 15:00:00+00',false,null,null),
      ('d2000000-0000-4000-8000-000000000003','','','','','',null,null,'Open',null,'2026-03-02','','','2026-03-02 15:00:00+00',false,null,null)
    on conflict (id) do nothing;
    insert into public.contacts (id, first_name, last_name, email, company, lender_role) values
      ('f1000000-0000-4000-8000-000000000003','Tina','Coord','tina@fuzz.test','',null),
      ('f1000000-0000-4000-8000-000000000004','Tara','List','tara@fuzz.test','',null),
      ('f1000000-0000-4000-8000-000000000005','Lou','Officer','lou@fuzz.test','Bay Lending','loan_officer'),
      ('f1000000-0000-4000-8000-000000000006','Acme','Desk','acme@fuzz.test','Acme Lending',null),
      ('f1000000-0000-4000-8000-000000000007','Pat','Proc','pat@fuzz.test','',null),
      ('f1000000-0000-4000-8000-000000000008','Cy','Agent','cy@fuzz.test','',null),
      ('f1000000-0000-4000-8000-000000000009','Bay','Desk','bay@fuzz.test','Bay Lending',null)
    on conflict (id) do nothing;
    insert into public.deal_participants (id, deal_id, contact_id, role) values
      ('b2000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','Client-Buyer'),
      ('b2000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','Buyer Agent'),
      ('b2000000-0000-4000-8000-000000000003','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000003','Buyer Agent TC'),
      ('b2000000-0000-4000-8000-000000000004','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000004','Listing Agent TC'),
      ('b2000000-0000-4000-8000-000000000005','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000005','Lender'),
      ('b2000000-0000-4000-8000-000000000006','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000006','Lender'),
      ('b2000000-0000-4000-8000-000000000007','d2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000007','Processor'),
      ('b2000000-0000-4000-8000-000000000008','d2000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000009','Lender')
    on conflict (id) do nothing;
    insert into public.deal_sales_people (deal_id, sales_id, added_at) values
      ('d2000000-0000-4000-8000-000000000001','cccccccc-cccc-4ccc-8ccc-cccccccccccc','2026-01-02 00:00:00+00')
    on conflict do nothing;
    insert into public.deal_business_sources (deal_id, source) values
      ('d2000000-0000-4000-8000-000000000001','buyer_agent:f1000000-0000-4000-8000-000000000008')
    on conflict (deal_id) do update set source = excluded.source;
  `);
  const today = psql(`select (now() at time zone 'America/New_York')::date::text`).trim();
  const contactJson = JSON.parse(asAdmin(`select public.crm_contact_page(500, 0, '{"archived":"all","limit":500}'::jsonb)::text`));
  const dealJson = JSON.parse(asAdmin(`select public.crm_deal_page('{"status":"All","limit":500}'::jsonb)::text`));
  const dealIds = (dealJson.rows || []).map((r) => r.id);
  const orderJson = JSON.parse(asAdmin(`select public.crm_deal_order_fields(array[${dealIds.map((id) => `'${id}'`).join(',')}]::uuid[])::text`) || '[]');
  const orderById = new Map((Array.isArray(orderJson) ? orderJson : []).map((r) => [r.id, r]));
  const actRaw = psql(`select entity || '|' || entity_id::text || '|' || coalesce(occurred_on, created_at)::text from public.crm_activities`);
  const act = new Map();
  for (const line of actRaw.split('\n')) {
    if (!line.trim()) continue;
    const [entity, id, stamp] = line.split('|');
    const prev = act.get(entity + ':' + id);
    if (!prev || String(stamp) > String(prev)) act.set(entity + ':' + id, stamp);
  }
  const contacts = (contactJson.rows || []).map((r) => flattenCustom(cfg, 'contact', { ...r, lastActivityAt: act.get('contact:' + r.id) || r.lastActivityAt || null }));
  const deals = (dealJson.rows || []).map((r) => applyOrderFields({ ...r, lastActivityAt: act.get('deal:' + r.id) || r.lastActivityAt || null }, orderById.get(r.id) || {}));
  const byModule = { contacts, deals };
  const fieldsOf = { contacts: contactFields, deals: dealFields };

  let sqlCases = 0;
  let sqlDiffs = 0;
  const diffs = [];
  const sqlLines = [`select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);`, 'set role authenticated;'];
  const expected = [];
  servedCases.forEach((item, i) => {
    const rows = byModule[item.module];
    expected.push(applyCriteria(rows, [item.criterion], fieldsOf[item.module], { logic: 'and', today }).map((r) => r.id).sort().join(','));
    const payload = item.module === 'contacts'
      ? { archived: 'all', limit: 500, criteria: [item.criterion] }
      : { status: 'All', limit: 500, criteria: [item.criterion] };
    const fn = item.module === 'contacts'
      ? `public.crm_contact_page(500, 0, '${JSON.stringify(payload).replace(/'/g, "''")}'::jsonb)`
      : `public.crm_deal_page('${JSON.stringify(payload).replace(/'/g, "''")}'::jsonb)`;
    sqlLines.push(`select ${i}::text || E'\\t' || coalesce(j->>'total','') || E'\\t' || coalesce((select string_agg(r->>'id', ',' order by r->>'id') from jsonb_array_elements(j->'rows') r), '') from (select ${fn} as j) s;`);
  });
  writeFileSync('/tmp/crm-page-fuzz.sql', sqlLines.join('\n'));
  const raw = psqlFile('/tmp/crm-page-fuzz.sql');
  const answers = new Map();
  for (const line of raw.split('\n')) {
    if (!line.includes('\t')) continue;
    const [idx, total, ids] = line.split('\t');
    answers.set(Number(idx), { total, ids: ids || '' });
  }
  servedCases.forEach((item, i) => {
    sqlCases += 1;
    const ans = answers.get(i);
    if (!ans) {
      sqlDiffs += 1;
      if (diffs.length < 25) diffs.push(item.module + ' ' + item.field.key + ' ' + item.criterion.op + ' no sql row');
      return;
    }
    if (Number(ans.total) !== (ans.ids ? ans.ids.split(',').length : 0)) {
      sqlDiffs += 1;
      if (diffs.length < 25) diffs.push(item.module + ' ' + item.field.key + ' ' + item.criterion.op + ' page truncated');
      return;
    }
    if (ans.ids !== expected[i]) {
      sqlDiffs += 1;
      if (diffs.length < 25) diffs.push(item.module + ' ' + item.field.key + ' ' + item.criterion.op + ' value=' + JSON.stringify(item.criterion.value) + ' browser=' + (expected[i] ? expected[i].split(',').filter(Boolean).length : 0) + ' server=' + (ans.ids ? ans.ids.split(',').filter(Boolean).length : 0));
    }
  });
  for (const line of diffs) console.log('FAIL diff', line);
  ok(sqlDiffs === 0, 'server criteria match the list (' + sqlCases + ' served cases, ' + sqlDiffs + ' diffs)');

  const dealHay = (r) => [r.name, r.fileNumber, r.propertyAddress, r.clientName, r.contactName, r.ownerName, r.salesReps, r.sourceText, r.state, r.lenderName, r.loanOfficerName, r.buyerAgentTcName, r.listingAgentTcName, r.processorName].join(' ').toLowerCase();
  const words = ['tina', 'acme', 'bay lending', 'lou', 'pat', 'removed', '_', '%', 'fz-1', 'rockville', 'ann', 'buyer', 'cy', 'md'];
  let hayCases = 0;
  let hayDiffs = 0;
  for (const word of words) {
    hayCases += 1;
    const parts = word.toLowerCase().split(/\s+/).filter(Boolean);
    const expectIds = deals.filter((r) => parts.every((w) => dealHay(r).includes(w))).map((r) => r.id).sort();
    const got = JSON.parse(asAdmin(`select public.crm_deal_page('${JSON.stringify({ status: 'All', limit: 500, q: word }).replace(/'/g, "''")}'::jsonb)::text`));
    const gotIds = (got.rows || []).map((r) => r.id).sort();
    if (gotIds.join(',') !== expectIds.join(',')) {
      hayDiffs += 1;
      console.log('FAIL hay', JSON.stringify(word), 'browser', expectIds.length, 'server', gotIds.length);
    }
  }
  ok(hayDiffs === 0, 'deal search matches dealHay (' + hayCases + ' words, ' + hayDiffs + ' diffs)');

  const searchIds = CF.filter((f) => !f.encrypted && ['text', 'textarea', 'email', 'phone', 'url'].includes(f.type)).map((f) => f.id);
  const searchKeys = searchIds.map((id) => cfKey(id));
  const contactHay = (r) => ['name', 'email', 'companyName', 'phone', 'mobile', 'tags', 'county', 'city', 'roleInCompany', ...searchKeys].map((k) => (Array.isArray(r[k]) ? r[k].join(' ') : r[k] || '')).join(' ').toLowerCase();
  const cwords = ['hello', '99999', 'hiddenvault', 'ann', 'golf', 'longer'];
  let cfCases = 0;
  let cfDiffs = 0;
  for (const word of cwords) {
    cfCases += 1;
    const parts = word.toLowerCase().split(/\s+/).filter(Boolean);
    const expectIds = contacts.filter((r) => parts.every((w) => contactHay(r).includes(w))).map((r) => r.id).sort();
    const payload = { archived: 'all', limit: 500, q: word, cfSearch: [...searchIds, CF.find((f) => f.encrypted).id] };
    const got = JSON.parse(asAdmin(`select public.crm_contact_page(500, 0, '${JSON.stringify(payload).replace(/'/g, "''")}'::jsonb)::text`));
    const gotIds = (got.rows || []).map((r) => r.id).sort();
    if (gotIds.join(',') !== expectIds.join(',')) {
      cfDiffs += 1;
      console.log('FAIL cfSearch', JSON.stringify(word), 'browser', expectIds.length, 'server', gotIds.length);
    }
  }
  ok(cfDiffs === 0, 'client search matches cfSearch (' + cfCases + ' words, ' + cfDiffs + ' diffs)');

  const rank = (v) => {
    if (Array.isArray(v)) return v.length ? v.join(',') : null;
    if (v == null || v === '') return null;
    return String(v);
  };
  const cmp = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
  const dealSorts = ['name', 'fileNumber', 'status', 'county', 'city', 'transactionType', 'stage'];
  const dealRank = (row, key) => {
    if (key === 'name') {
      const street = String(row.propertyAddress || '').split(',')[0].trim();
      return street ? street : null;
    }
    return rank(row[key]);
  };
  let sortCases = 0;
  let sortDiffs = 0;
  for (const key of dealSorts) {
    for (const dir of ['asc', 'desc']) {
      sortCases += 1;
      const got = JSON.parse(asAdmin(`select public.crm_deal_page('${JSON.stringify({ status: 'All', limit: 500, sort: key, dir })}'::jsonb)::text`));
      const rows = got.rows || [];
      const vals = rows.map((row) => dealRank(row, key));
      const sign = dir === 'desc' ? -1 : 1;
      let blank = false;
      let why = null;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) blank = true;
        else if (blank) { why = 'a blank is ahead of a value'; break; }
        if (i && vals[i - 1] != null && vals[i] != null && cmp(vals[i - 1], vals[i]) * sign > 0) { why = 'out of order'; break; }
      }
      const mustBlank = key !== 'status' && key !== 'stage';
      if (mustBlank && (!vals.some((v) => v == null) || !vals.some((v) => v != null))) why = why || 'needs a blank and a value';
      if (why) { sortDiffs += 1; console.log('FAIL deal sort', key, dir, why); }
    }
  }
  ok(sortDiffs === 0, 'deal text sorts put blanks last (' + sortCases + ' cases, ' + sortDiffs + ' diffs)');

  const textCf = CF.filter((f) => ['text', 'textarea', 'email', 'url', 'phone'].includes(f.type)).map((f) => cfKey(f.id));
  const contactSorts = ['name', 'county', 'city', 'state', 'zip', 'phone', 'mobile', 'title', 'leadSource', 'roleInCompany', 'relationshipStatus', 'companyName', 'ownerName', 'tags', 'email', ...textCf];
  let clientSortCases = 0;
  let clientSortDiffs = 0;
  for (const key of contactSorts) {
    for (const dir of ['asc', 'desc']) {
      clientSortCases += 1;
      const browser = crmSort(contacts, key, dir);
      const payload = { archived: 'all', limit: 500, sort: key, dir };
      const got = JSON.parse(asAdmin(`select public.crm_contact_page(500, 0, '${JSON.stringify(payload).replace(/'/g, "''")}'::jsonb)::text`));
      const server = (got.rows || []).map((r) => flattenCustom(cfg, 'contact', r));
      const why = (() => {
        if (Number(got.total) !== server.length || server.length !== browser.length) return 'row count ' + got.total + ' vs ' + browser.length;
        const b = browser.map((r) => rank(r[key]));
        const s = server.map((r) => rank(r[key]));
        const sign = dir === 'desc' ? -1 : 1;
        let blank = false;
        for (let i = 0; i < s.length; i++) {
          if (s[i] == null) blank = true;
          else if (blank) return 'a blank is ahead of a value';
          if (i && s[i - 1] != null && s[i] != null && cmp(s[i - 1], s[i]) * sign > 0) return 'out of order';
        }
        const bag = (xs) => xs.filter((x) => x != null).slice().sort(cmp).join('\u0000');
        if (bag(b) !== bag(s)) return 'values differ from the list';
        if (b.filter((x) => x == null).length !== s.filter((x) => x == null).length) return 'blank count';
        if (!b.some((x) => x == null) || !b.some((x) => x != null)) return 'needs a blank and a value';
        return null;
      })();
      if (why) {
        clientSortDiffs += 1;
        console.log('FAIL client sort', key, dir, why);
      }
    }
  }
  ok(clientSortDiffs === 0, 'client sorts put blanks last, same as the list (' + clientSortCases + ' cases, ' + clientSortDiffs + ' diffs)');
}

console.log(fail ? fail + ' failed' : 'crm page fuzz passed');
if (fail) process.exit(1);
