// MF-153 + MF-160 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be).
// Buyers, sellers and agents see the CLA staff member's name on documents CLA shared (not "CLA Title & Escrow"), and their Overview lists
// the file's processor and pre-processor with work email and phone. One database read: public.file_cla_team (SQL test: test-mf-153-file-cla-team-sql.sh).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claTeamProfiles, claTeamMembers, claTeamParties, docIdsFor, TEAM_LABEL } from '../js/data/cla-team.js';
import { nameDocSenders, sendersToLookUp, CLA_SENDER } from '../js/data/doc-senders.js';
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; };

const team = [
  { profileId: 'p-proc', firstName: 'Paula', lastName: 'Processor', teamRole: 'processor', workEmail: 'paula@clatitle.test', workPhone: '3015550101' },
  { profileId: 'p-pre', firstName: 'Pete', lastName: 'Preproc', teamRole: 'preprocessor', workEmail: 'pete@clatitle.test', workPhone: null },
  { profileId: 'p-ada', firstName: 'Ada', lastName: 'Admin', teamRole: 'sender' },
  { profileId: 'p-sam', firstName: 'Sam', lastName: 'Sales', teamRole: 'sales', workEmail: 'sam@clatitle.test', workPhone: '1' },
  { profileId: 'p-bad', firstName: 'X', lastName: 'Y', teamRole: 'owner' },
  null,
];
const participants = [
  { role: 'Client-Buyer', contact: { profileId: 'u-buyer', firstName: 'Ben', lastName: 'Buyer' } },
  { role: 'Listing Agent', contact: { profileId: 'u-lagent', firstName: 'Lia', lastName: 'Agent' } },
  { role: 'Buyer Agent', contact: { profileId: 'u-bagent', firstName: 'Bob', lastName: 'Agent' } },
];
const rows = [
  { id: 'd1', uploadedBy: 'p-proc' }, { id: 'd2', uploadedBy: 'p-ada' }, { id: 'd3', uploadedBy: 'u-lagent' }, { id: 'd4', uploadedBy: 'p-unknown' },
];

t('helpers keep only known team roles and the five fields', () => {
  const p = claTeamProfiles(team);
  assert.deepEqual(p.map((x) => x.id), ['p-proc', 'p-pre', 'p-ada', 'p-sam']);
  assert.equal(p.find((x) => x.id === 'p-ada').role, TEAM_LABEL.sender);
  assert.deepEqual(Object.keys(p[0]).sort(), ['firstName', 'id', 'lastName', 'role']);
  const m = claTeamMembers(team);
  assert.deepEqual(m.map((x) => x.teamRole), ['processor', 'preprocessor', 'sales'], 'processor and pre-processor first; sender-only rows are not the closing team');
  assert.equal(m[0].email, 'paula@clatitle.test'); assert.equal(m[1].phone, '');
  assert.deepEqual(claTeamMembers(null), []); assert.deepEqual(claTeamProfiles('x'), []);
});

t('buyer: CLA staff get their name; another party is still masked for a pure client', () => {
  const user = { id: 'u-buyer', role: 'Outside user', firstName: 'Ben', lastName: 'Buyer' };
  assert.deepEqual(sendersToLookUp(rows, { user, participants }), ['p-proc', 'p-ada', 'p-unknown']);
  const out = nameDocSenders(rows, { user, participants, profiles: claTeamProfiles(team) });
  assert.equal(out[0].uploadedByName, 'Paula Processor'); assert.equal(out[0].uploadedByRole, 'Processor');
  assert.equal(out[1].uploadedByName, 'Ada Admin');
  assert.equal(out[2].uploadedByName, CLA_SENDER, 'unchanged: a buyer is not told which party uploaded something CLA shared');
  assert.equal(out[3].uploadedByName, CLA_SENDER, 'someone the read did not return still reads CLA Title & Escrow');
  const before = nameDocSenders(rows, { user, participants, profiles: [] });
  assert.equal(before[0].uploadedByName, CLA_SENDER, 'what the buyer saw before (no profiles readable)');
});

t('agents and the seller get the same staff names', () => {
  for (const id of ['u-bagent', 'u-lagent']) {
    const out = nameDocSenders(rows, { user: { id, role: 'Outside user' }, participants, profiles: claTeamProfiles(team) });
    assert.equal(out[0].uploadedByName, 'Paula Processor'); assert.equal(out[1].uploadedByName, 'Ada Admin');
    assert.equal(out[2].uploadedByName, id === 'u-lagent' ? 'You' : 'Lia Agent', 'agents still see who on the file uploaded it');
  }
});

t('Overview parties: added only when Contacts does not already list them', () => {
  const add = claTeamParties(team, []);
  assert.deepEqual(add.map((p) => p.role), ['Processor', 'Preprocessor', 'Sales Person']);
  assert.equal(add[0].contact.email, 'paula@clatitle.test'); assert.equal(add[0].contact.company, 'CLA Title & Escrow'); assert.equal(add[0].contact.contactHidden, false);
  const listed = [{ role: 'Processor', contact: { profileId: 'p-proc' } }, { role: 'Sales Team', contact: { profileId: 'p-sam' } }];
  assert.deepEqual(claTeamParties(team, listed).map((p) => p.role), ['Preprocessor']);
});

t('docIdsFor: only the listed documents of the asked uploaders, at most 200', () => {
  const docs = [{ id: 'd1', uploadedBy: 'p-ada' }, { id: 'd2', uploadedBy: 'u-lagent' }, { id: 'd3', uploadedBy: 'p-proc' }, { id: null, uploadedBy: 'p-ada' }];
  assert.deepEqual(docIdsFor(docs, ['p-ada', 'p-proc']), ['d1', 'd3']);
  assert.equal(docIdsFor(Array.from({ length: 300 }, (_, i) => ({ id: 'x' + i, uploadedBy: 'p-ada' })), ['p-ada']).length, 200);
  assert.deepEqual(docIdsFor(docs, []), []);
});

t('wiring: hosted adapter, mock parity, Overview and agent box', () => {
  const ad = src('js/data/supabase-adapter.js');
  assert.match(ad, /sb\.rpc\('file_cla_team', \{ p_deal: dealId \}\)/);
  // rule 27 review: the Documents page asks file_doc_senders for the documents it shows; it no longer reads the team list for names
  assert.match(ad, /if \(ids\.length && !staff && user\) \{ profiles = claTeamProfiles\(await a\.listFileDocSenders\(dealId, docIdsFor\(withEmail, ids\)\)\); \}/);
  assert.match(ad, /sb\.rpc\('file_doc_senders', \{ p_deal: dealId, p_documents: ids \}\)/);
  const mk = src('js/data/mock-part-docs.js');
  assert.match(mk, /async listFileClaTeam\(dealId\)/); assert.match(mk, /async listFileDocSenders\(dealId, docIds\)/);
  assert.doesNotMatch(mk.slice(mk.indexOf('async listFileClaTeam'), mk.indexOf('async listFileDocSenders')), /'sender'/, 'the team list has no sender rows');
  assert.match(src('js/pages/client-overview.js'), /listed\.push\(\.\.\.claTeamParties\(claTeam, listed\)\)/);
  const dj = src('js/pages/deal.js');
  assert.match(dj, /export function agentClaTeamHtml\(rows\)/); assert.match(dj, /\$\{agentTeam\}/);
  const mig = src('supabase/migrations/20261215080000_mf153_file_cla_team.sql');
  assert.match(mig, /private\.can_access_deal\(p_deal\)/);
  assert.equal((mig.match(/x\.is_demo is not distinct from private\.viewer_is_demo\(\)/g) || []).length, 2, 'both functions stay in the viewer demo scope');
  assert.match(mig, /returns table \(profile_id uuid, first_name text, last_name text, team_role text\)\nlanguage sql/, 'file_doc_senders: names only');
  assert.match(mig, /revoke all on function public\.file_doc_senders\(uuid, uuid\[\]\) from public, anon;/);
  assert.doesNotMatch(mig, /readable_document_ids\(\)\s*\)/, 'no unscoped document walk'); assert.match(mig, /revoke all on function public\.file_cla_team\(uuid\) from public, anon;/);
  assert.match(mig, /returns table \(profile_id uuid, first_name text, last_name text, team_role text, work_email text, work_phone text\)/);
});
console.log('mf-153 file cla team: ' + n + ' checks passed');
