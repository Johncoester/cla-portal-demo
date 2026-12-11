// MF-114 (Matt, confirmed Dec 9 2026): one login that is an agent on some files and a buyer or seller on others.
// An invite link opens the file as that file's role, and a "View the portal as" switch picks Agent or Buyer / Seller for the rest of the portal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actingKinds, readActing, writeActing, applyActing, dealsForActing, tasksForActing, kindOfRole } from '../js/data/acting-role.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const two = { id: 'p1', role: 'Outside user', fileRoles: ['Buyer Agent', 'Client-Buyer'], fileLabels: ['Buyer Agent', 'Client-Buyer'] };
const agentOnly = { id: 'p2', role: 'Outside user', fileRoles: ['Listing Agent'] };
const buyerOnly = { id: 'p3', role: 'Outside user', fileRoles: ['Client-Buyer'] };
const staff = { id: 'p4', role: 'Processor', fileRoles: [] };

assert.deepEqual(actingKinds(two), ['agent', 'client']);
assert.deepEqual(actingKinds(agentOnly), ['agent']);
assert.deepEqual(actingKinds(buyerOnly), ['client']);
assert.deepEqual(actingKinds(staff), [], 'staff never get the switch');
const s = mem();
assert.equal(applyActing(agentOnly, s), agentOnly, 'one user type: unchanged');
assert.equal(applyActing(buyerOnly, s), buyerOnly);
assert.equal(readActing(two, s), 'agent', 'agent first by default');
let u = applyActing(two, s);
assert.equal(u.actingAs, 'agent'); assert.deepEqual(u.fileRoles, ['Buyer Agent']); assert.deepEqual(u.actingKinds, ['agent', 'client']);
assert.equal(writeActing(u, 'client', s), true); assert.equal(writeActing(u, 'client', s), false, 'no change the second time');
assert.equal(writeActing(u, 'staff', s), false, 'only a type they hold');
u = applyActing(u, s);
assert.equal(u.actingAs, 'client'); assert.deepEqual(u.fileRoles, ['Client-Buyer']); assert.deepEqual(u.fileRolesAll, ['Buyer Agent', 'Client-Buyer']);
assert.equal(kindOfRole('Client-Seller'), 'client'); assert.equal(kindOfRole('Listing Agent'), 'agent'); assert.equal(kindOfRole('Buyer Agent TC'), 'agent');

const deals = [{ id: 'a', myRole: 'Buyer Agent' }, { id: 'b', myRole: 'Client-Buyer' }, { id: 'c', myRole: 'Client-Buyer', myRoles: ['Client-Buyer', 'Buyer Agent'] }, { id: 'd' }];
assert.deepEqual(dealsForActing(u, deals).map((d) => d.id), ['b', 'c', 'd']);
assert.deepEqual(dealsForActing({ ...u, actingAs: 'agent' }, deals).map((d) => d.id), ['a', 'c', 'd']);
assert.equal(dealsForActing(agentOnly, deals), deals, 'no switch: every file');
const tasks = [{ deal: { id: 'a' } }, { dealId: 'b' }, { deal: { id: 'zz' } }];
assert.deepEqual(tasksForActing(u, tasks, deals, dealsForActing(u, deals)).map((t) => (t.deal && t.deal.id) || t.dealId), ['b', 'zz'], 'tasks follow their file; unknown files stay');

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
assert.match(app, /if \(u\) u = applyActing\(u\);/, 'app.js applies the chosen type once per render');
assert.equal((app.match(/\$\{roleSwitchMenu\(u\)\}/g) || []).length, 2, 'both user menus (client and agent layouts) carry the switch');
assert.match(app, /wireRoleSwitch\(u\);/);
const deal = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
assert.match(deal, /kindOfRole\(deal\.myRole\) !== ctx\.user\.actingAs && writeActing\(ctx\.user, kindOfRole\(deal\.myRole\)\)/, 'opening a file switches to that file\'s role');
for (const f of ['orders', 'dashboard']) assert.match(readFileSync(new URL(`../js/pages/${f}.js`, import.meta.url), 'utf8'), /dealsForActing\(user, /, `${f} lists only the chosen type's files`);
console.log('mf-114 role switch: ok');
