/* MF-173 (Matt, Dec 22 2026, tracker row 703): all users can drag and drop a file to upload it, in Documents, task uploads,
 * emails and message attachments. Checks the one shared helper (js/pages/file-drop.js) and that each upload spot uses it.
 * Fake data only. No browser, no playwright. */
import { readFileSync, existsSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

ok(existsSync(new URL('../js/pages/file-drop.js', import.meta.url)), 'the shared drag-and-drop helper exists');
if (!existsSync(new URL('../js/pages/file-drop.js', import.meta.url))) { console.log('FAIL 1'); process.exit(1); }
const { enableFileDrop, enableFileDropAll, guardPageFromFileDrops, putFilesIntoInput } = await import('../js/pages/file-drop.js');

const spots = [
  ['js/pages/dealdocs.js', /enableFileDrop\(input\)/, 'Documents > Upload here'],
  ['js/pages/dealtaskform.js', /enableFileDropAll\(form, 'input\[data-file\]'\)/, 'task upload boxes'],
  ['js/pages/dealemail.js', /enableFileDrop\(fileInput\)/, 'Email > Attach from your computer'],
  ['js/pages/compose.js', /enableFileDrop\(input, \{ zone: \$\('\[data-drop\]', root\)/, 'message attachments (Share Files, replies)'],
  ['js/pages/tc-overview.js', /enableFileDrop\(\$\('#tc-up input\[name=file\]', m\)\)/, 'coordinator Documents / Upload'],
  ['js/pages/tc-overview.js', /enableFileDrop\(\$\('#tc-emd input\[name=altaFile\]', m\)\)/, 'coordinator Quick upload signed ALTA'],
  ['js/pages/ordernew.js', /enableFileDrop\(fileIn\); enableFileDrop\(txIn\)/, 'Place Order documents'],
  ['js/app.js', /guardPageFromFileDrops\(\)/, 'every page ignores a file dropped outside a drop area'],
];
for (const [f, re, name] of spots) ok(re.test(read(f)) && /file-drop\.js\?v=/.test(read(f)), `${name} uses the shared helper`);
ok(!/dz\.addEventListener\('drop'/.test(read('js/pages/compose.js')), 'the message drop zone no longer has its own separate drop code');

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
// Small stand-ins for the browser pieces linkedom does not have.
class FakeDT { constructor() { const arr = []; this.items = { add: (f) => arr.push(f) }; this.files = arr; this.types = ['Files']; } }
globalThis.DataTransfer = FakeDT;
const drag = (type, files, types = ['Files']) => { const e = new window.Event(type, { bubbles: true, cancelable: true }); e.dataTransfer = { files, types, dropEffect: '' }; return e; };
const file = (name) => ({ name, size: 5, type: 'application/pdf' });

// Documents-style box: several files, its own change handler records what it sees.
document.body.innerHTML = '<form><label class="span2">Add files <input type="file" multiple data-upload-files></label></form><h2 id="outside">Elsewhere</h2>';
const input = document.querySelector('[data-upload-files]');
let seen = null; input.addEventListener('change', () => { seen = [...input.files].map((f) => f.name); });
const area = enableFileDrop(input);
ok(area === input.closest('label') && area.classList.contains('file-drop'), 'the input\'s own label becomes the drop area');
ok(!!area.querySelector('.file-drop-hint') && /drag and drop/.test(area.querySelector('.file-drop-hint').textContent), 'the drop area says a file can be dragged and dropped');
enableFileDrop(input);
ok(area.querySelectorAll('.file-drop-hint').length === 1, 'arming the same box twice does not add a second hint');
const over = drag('dragover', []); area.dispatchEvent(over);
ok(over.defaultPrevented && area.classList.contains('over'), 'dragging a file over the area is allowed and highlights it');
area.dispatchEvent(drag('drop', [file('a.pdf'), file('b.pdf')]));
ok(JSON.stringify(seen) === JSON.stringify(['a.pdf', 'b.pdf']), 'dropped files are put in the same input and its own change handler runs');
ok(!area.classList.contains('over'), 'the highlight goes away after the drop');

// One-file box (task upload): keeps one file, like the chooser.
document.body.insertAdjacentHTML('beforeend', '<label>ID <input type="file" data-file="id_front"></label>');
const one = document.querySelector('[data-file="id_front"]'); enableFileDrop(one);
one.closest('label').dispatchEvent(drag('drop', [file('front.png'), file('extra.png')]));
ok(one.files.length === 1 && one.files[0].name === 'front.png', 'a one-file box keeps only the first dropped file');

// Disabled box: no drop.
document.body.insertAdjacentHTML('beforeend', '<label>Off <input type="file" data-off disabled></label>');
const off = document.querySelector('[data-off]'); enableFileDrop(off);
off.closest('label').dispatchEvent(drag('drop', [file('x.pdf')] ));
ok(!off.files || off.files.length === 0, 'a disabled file box does not take a dropped file');

// Dragging text (not a file) is left alone.
const textDrop = drag('drop', [], ['text/plain']); area.dispatchEvent(textDrop);
ok(!textDrop.defaultPrevented, 'dragging text is not treated as a file drop');

// Outside any drop area: the page stops the browser from opening the file.
guardPageFromFileDrops(document);
const outside = document.querySelector('#outside');
const o1 = drag('dragover', []); outside.dispatchEvent(o1);
const o2 = drag('drop', [file('lost.pdf')]); outside.dispatchEvent(o2);
ok(o1.defaultPrevented && o2.defaultPrevented, 'a file dropped outside the drop area does not make the browser open it and leave the page');
const t1 = drag('drop', [], ['text/plain']); outside.dispatchEvent(t1);
ok(!t1.defaultPrevented, 'dropping text outside is unchanged');

ok(typeof putFilesIntoInput === 'function', 'the helper puts dropped files into the input');
const css = read('css/portal.css');
ok(/\.file-drop \{/.test(css) && /\.file-drop\.over/.test(css) && /@media \(max-width: 600px\), \(pointer: coarse\) \{ \.file-drop-hint \{ display: none; \}/.test(css), 'the drop area is outlined, highlighted while dragged over, and the hint is hidden on a phone');


// Review fix (Dec 22 2026): the page guard must not break drops that worked on main.
// 1. A native file box outside the covered areas (Library, profile picture, and so on) still takes a file dropped straight onto it.
document.body.insertAdjacentHTML('beforeend', '<label>Library file <input type="file" data-native></label><label>Off <input type="file" data-native-off disabled></label>');
const native = document.querySelector('[data-native]');
const n1 = drag('dragover', []); native.dispatchEvent(n1);
const n2 = drag('drop', [file('lib.pdf')]); native.dispatchEvent(n2);
ok(!n1.defaultPrevented && n1.dataTransfer.dropEffect !== 'none', 'dragging a file over a plain file box outside the covered areas is not blocked');
ok(!n2.defaultPrevented, 'a file dropped straight onto a plain file box outside the covered areas is left to the browser, as on main');
const nd = drag('dragover', []); document.querySelector('[data-native-off]').dispatchEvent(nd);
ok(nd.defaultPrevented, 'a disabled plain file box keeps the protection');
const lab = native.closest('label');
const l1 = drag('drop', [file('lib.pdf')]); lab.dispatchEvent(l1);
ok(l1.defaultPrevented, 'a file dropped on the label text of a plain file box is still stopped (Chrome does not put it in the box)');

// 2. Another drop area with its own handlers and neither of our markers keeps its drop.
document.body.insertAdjacentHTML('beforeend', '<div id="custom"><span id="custom-child">Custom drop area</span></div>');
const custom = document.querySelector('#custom');
custom.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
let customDrops = 0; custom.addEventListener('drop', (e) => { e.preventDefault(); customDrops += 1; });
const c1 = drag('dragover', []); document.querySelector('#custom-child').dispatchEvent(c1);
ok(c1.defaultPrevented && c1.dataTransfer.dropEffect === 'copy', 'a custom drop area without our markers keeps its dropEffect');
const c2 = drag('drop', [file('c.pdf')]); document.querySelector('#custom-child').dispatchEvent(c2);
ok(customDrops === 1 && c2.defaultPrevented, 'a custom drop area without our markers still gets its drop');

// 3. Empty page is still protected.
const e1 = drag('dragover', []); outside.dispatchEvent(e1);
const e2 = drag('drop', [file('lost.pdf')]); outside.dispatchEvent(e2);
ok(e1.defaultPrevented && e1.dataTransfer.dropEffect === 'none' && e2.defaultPrevented, 'a file dragged or dropped on an empty part of the page is still stopped');

// Highlight: leaving the box, and a drop that lands on a child, both clear it.
area.dispatchEvent(drag('dragenter', [])); area.dispatchEvent(drag('dragover', []));
ok(area.classList.contains('over'), 'highlight is on while a file is over the box');
const leave = drag('dragleave', []); leave.relatedTarget = outside; area.dispatchEvent(leave);
ok(!area.classList.contains('over'), 'highlight goes away when the drag leaves the box');
area.dispatchEvent(drag('dragenter', []));
const gone = drag('dragleave', []); gone.relatedTarget = null; area.dispatchEvent(gone);
ok(!area.classList.contains('over'), 'highlight goes away when the drag leaves the window or is cancelled');
area.dispatchEvent(drag('dragenter', []));
outside.dispatchEvent(drag('drop', [file('elsewhere.pdf')] ));
ok(!area.classList.contains('over'), 'highlight goes away when the file is dropped elsewhere on the page');
const hint = area.querySelector('.file-drop-hint');
area.dispatchEvent(drag('dragenter', []));
hint.dispatchEvent(drag('drop', [file('child.pdf')] ));
ok(!area.classList.contains('over') && seen.includes('child.pdf'), 'a drop on a child element inside the box is taken and clears the highlight');

// Arming the same input again (a re-render that reuses it) does not add a second handler.
let changes = 0; one.addEventListener('change', () => { changes += 1; });
enableFileDrop(one); enableFileDropAll(document, 'input[data-file]');
one.closest('label').dispatchEvent(drag('drop', [file('again.png')]));
ok(changes === 1, 'arming a file box again does not add a second drop handler');

console.log(fail ? `FAIL ${fail}` : 'MF-173 drag and drop passed');
process.exit(fail ? 1 : 0);
