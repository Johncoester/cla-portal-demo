// MF-158 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
// "add a filter within the task grid so a particular file can be selected—by file number, address, salesperson, processor, client, etc."
// Matt: "one search box assuming the search is flexible enough when you type in "caroline" it knows that is a processor."
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gridSearchIndex, gridMatch } from '../js/data/task-grid-search.js';
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const columns = [
  { id: 'd1', fileNumber: 'MD-26-97183', address: '145 Main Street, Rockville, MD 20850', street: '145 Main Street' },
  { id: 'd2', fileNumber: 'VA-26-00002', address: '9 Oak Ct, Alexandria, VA 22314', street: '9 Oak Ct' },
];
const people = {
  d1: [{ role: 'Processor', name: 'Caroline Demo' }, { role: 'Salesperson', name: 'Sam Salesperson' }, { role: 'Client-Buyer', name: 'Ben Buyer' }, { role: 'Sales Person', name: 'Sam Salesperson' }],
  d2: [{ role: 'Processor', name: 'Paula Processor' }, { role: 'Listing Agent', name: 'Harbor Realty (fake)' }],
};
const idx = gridSearchIndex(columns, people);
const shown = (qv) => columns.filter((c) => gridMatch(idx.get(c.id), qv).ok).map((c) => c.id);
assert.deepEqual(shown('caroline'), ['d1'], 'a processor name finds that processor\'s files');
assert.deepEqual(gridMatch(idx.get('d1'), 'caroline').hits, ['Processor: Caroline Demo'], 'and says who matched');
assert.deepEqual(shown('MD-26-97183'), ['d1']); assert.deepEqual(shown('97183'), ['d1'], 'part of a file number');
assert.deepEqual(shown('rockville'), ['d1']); assert.deepEqual(shown('oak ct'), ['d2'], 'address words in any order');
assert.deepEqual(shown('sam'), ['d1']); assert.deepEqual(gridMatch(idx.get('d1'), 'sam').hits, ['Salesperson: Sam Salesperson'], 'one hint per person');
assert.deepEqual(shown('ben'), ['d1']); assert.deepEqual(gridMatch(idx.get('d1'), 'BEN').hits, ['Buyer: Ben Buyer'], 'client; not case sensitive');
assert.deepEqual(shown('harbor'), ['d2'], 'agent company');
assert.deepEqual(shown('caroline va'), [], 'every word must match the same file');
assert.deepEqual(shown(''), ['d1', 'd2'], 'empty box shows every file'); assert.deepEqual(shown('   '), ['d1', 'd2']);
assert.deepEqual(shown('zzz'), []);
const before = gridSearchIndex(columns, {}); assert.equal(gridMatch(before.get('d1'), '97183').ok, true, 'file number and address work before the names arrive');

// wiring: names read once on the first letter typed (not when the grid opens), for the files on screen; Admin-only like the grid
const tg = src('js/pages/taskgrid.js');
assert.match(tg, /if \(names === 'idle' && typeof api\.getTaskGridSearch === 'function'\)/);
assert.ok(!/getTaskGridSearch[\s\S]*export async function render/.test(tg) && tg.indexOf('api.getTaskGrid({') < tg.indexOf('api.getTaskGridSearch('), 'the grid opens with the same single read as before');
const ad = src('js/data/supabase-adapter.js');
assert.match(ad, /async getTaskGridSearch\(dealIds = \[\]\) \{\n\s+const u = await me\(\); if \(!u \|\| !u\.isAdmin\) throw/);
assert.match(src('js/data/mock-part-nov2.js'), /async getTaskGridSearch\(dealIds = \[\]\) \{\n\s+const u = needUser\(\); if \(!u\.isAdmin\) fail/);
console.log('mf-158 task grid search passed');
