// MF-165 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
// "Make it simple for a agent user to go back to the home screen on a file - especially from a mobile device. Lessen the amount of space at
// the top of the screen on mobile devices." Matt: home = the file overview screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const app = src('js/app.js'); const css = src('css/portal.css');
// a "File overview" button on every file page except the Overview itself, for outside users (agents) only
assert.match(app, /deal && isOutside\(u\.role\) && route\.page === 'deal' && \(route\.params\.tab \|\| 'overview'\) !== 'overview' \? html`<a class="file-home-btn" data-file-home href="#\/deals\/\$\{deal\.id\}">&lsaquo; File overview<\/a>`/);
assert.match(app, /root\.classList\.toggle\('outside-compact', !!\(u && isOutside\(u\.role\)\)\)/);
// phone header rules only apply under the outside-compact class and inside the 700px media query
const block = css.slice(css.indexOf('/* MF-165'), css.indexOf('.due-overdue'));
assert.ok(block.includes('@media (max-width: 700px)'));
for (const rule of ['#app.outside-compact { --topbar-h: 60px; }', '#app.outside-compact .right-bar .welcome-title { display: none; }', '#app.outside-compact .breadcrumb { display: none; }', '#app.outside-compact .ss-pin .ss-wrap { display: none; }'])
  assert.ok(block.includes(rule), rule);
const inMedia = block.slice(block.indexOf('@media (max-width: 700px)'));
assert.ok(!block.slice(0, block.indexOf('@media')).includes('outside-compact'), 'nothing changes on a computer screen except the button');
assert.ok(inMedia.split('\n').filter((l) => l.includes('{') && !l.includes('@media')).every((l) => l.trim().startsWith('#app.outside-compact')), 'staff phone layout unchanged');
console.log('mf-165 agent file home passed');
