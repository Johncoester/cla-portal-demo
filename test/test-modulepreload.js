/* Round six (Dec 8 2026): index.html lists the script files the first screen and Place Order need (modulepreload), generated from the real import lines.
 * If this fails after a stamp change or a new import, run: node tools/modulepreload.mjs --write
 * Run: node test/test-modulepreload.js */
import { readFileSync } from 'node:fs';
import { build, apply } from '../tools/modulepreload.mjs';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const b = build();
ok(apply(html, b) === html, 'index.html lists exactly the script files the import lines need (run node tools/modulepreload.mjs --write when this fails)');
ok(b.app.length > 100 && b.app.some((f) => f.startsWith('js/data/supabase-adapter.js?v=')), `the first screen list has the shell and the hosted adapter (${b.app.length} files)`);
ok(!b.app.some((f) => f.includes('mock-adapter')), 'the local (mock) adapter is not preloaded on the hosted site');
ok(b.routes['orders/new'] && b.routes['orders/new'][0].startsWith('js/pages/ordernew.js?v=') && b.routes['orders/new'].length > 10, `Place Order has its own list (${(b.routes['orders/new'] || []).length} more files)`);
ok(!b.routes['orders/new'].some((f) => b.app.includes(f)), 'the Place Order list leaves out files the first screen already fetches');
const before = html.slice(0, html.indexOf('modulepreload:app:begin'));
ok(!/<script type="module" src="js\/app\.js/.test(before), 'the list sits before the app.js script tag');
ok(/\/\^#\\\/orders\\\/new/.test(html) && /claPreload\('orders\/new'\)/.test(html), 'a reload on Place Order fetches its files straight away');
ok(/window\.claPreload\('orders\/new'\)/.test(readFileSync(new URL('../js/app.js', import.meta.url), 'utf8')), 'app.js asks for the Place Order list when the button is pointed at or the first page has painted');
console.log(fail ? `${fail} failed` : 'all passed'); process.exit(fail ? 1 : 0);
