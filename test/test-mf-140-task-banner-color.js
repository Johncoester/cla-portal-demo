// MF-140 (Matt Landsberg, Portal Feedback Dec 11 2026 item 2): brighter (dark orange) open-tasks notification with readable contrast.
import { readFileSync } from 'node:fs';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const rule = (css.match(/\.notice\.warn\[data-open-tasks-banner\] \{([^}]*)\}/) || [])[1] || '';
ok(/background: #c2410c/.test(rule) && /color: #fff/.test(rule), 'the banner is dark orange with white text');
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (1 + 0.05) / (lum('#c2410c') + 0.05);
ok(ratio >= 4.5, 'white on the orange is at least 4.5:1 (' + ratio.toFixed(2) + ')');
ok(/\.notice\.warn\[data-open-tasks-banner\] a, \.notice\.warn\[data-open-tasks-banner\] \.linkish \{[^}]*color: #fff/.test(css), 'the Complete link and Dismiss stay readable');
ok(app.includes('<div class="notice warn" data-open-tasks-banner role="status">'), 'the banner keeps its hooks');
ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes('css/portal.css?v=202612221530'), 'the page loads the new stylesheet');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
