/* NOTIF-COUNT-TIMEOUT (Dec 4 2026): the bell count reads at most 100 unread rows and shows 99+ from 100 up. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bellNum, paintNotificationBadge } from '../js/data/notif-live.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// the badge text
ok(bellNum(0) === '0' && bellNum(1) === '1' && bellNum(99) === '99', 'bellNum shows an exact number up to 99');
ok(bellNum(100) === '99+' && bellNum(9627) === '99+', 'bellNum shows 99+ from 100 up');
ok(bellNum(-3) === '0' && bellNum('x') === '0' && bellNum(undefined) === '0', 'bellNum treats a bad count as 0');

function fakeRoot() {
  const badge = { textContent: '' };
  const bell = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, hasAttribute: () => true, getAttribute: () => 'x' };
  return { badge, bell, querySelector: (sel) => (sel === '.notification-num' ? badge : sel === '[data-bell]' ? bell : null) };
}
const r1 = fakeRoot(); paintNotificationBadge(r1, 100);
ok(r1.badge.textContent === '99+' && r1.bell.attrs.title === '99+ unread notification(s)', 'the live badge and its title show 99+ at 100');
const r2 = fakeRoot(); paintNotificationBadge(r2, 7);
ok(r2.badge.textContent === '7' && r2.bell.attrs.title === '7 unread notification(s)', 'a small count still shows exactly');

// the hosted read: a bounded select, never an exact count of every unread row
const adapter = readFileSync(path.join(root, 'js/data/supabase-adapter.js'), 'utf8');
const m = adapter.match(/async notificationCount\(\)[^\n]*/);
ok(!!m, 'notificationCount is in the hosted adapter');
const line = m ? m[0] : '';
ok(/\.limit\(NOTIFICATION_COUNT_CAP\)/.test(line), 'notificationCount reads at most NOTIFICATION_COUNT_CAP rows');
ok(!/count:\s*'exact'/.test(line) && !/head:\s*true/.test(line), 'notificationCount no longer asks for an exact count of every unread row');
ok(/\.is\('read_at', null\)/.test(line) && /\.length/.test(line), 'notificationCount still reads only unread rows and returns how many came back');
ok(/const NOTIFICATION_COUNT_CAP = 100;/.test(adapter), 'the cap is 100, so 100 means 99+');

// the shell draws the same text in both bell templates
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
ok((app.match(/\$\{bellNum\(unread\)\}<\/span>/g) || []).length === 2, 'both bell templates draw bellNum(unread)');
ok(!/notification-num">\$\{unread\}/.test(app), 'no bell template draws the raw count');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
