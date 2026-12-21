/* MF-167 (Matt Landsberg, "Portal Feedback Dec 16", Dec 16 2026, Gmail 1a27febd80ca6c04, confirmed 3:49 PM ET,
 * Gmail 1a2809e2634dba7c; tracker row 674): the Order Status bar and the staff Closing Team take less vertical
 * space on File Overview. CSS only; this checks the compact rules and that the markup they target is unchanged.
 * Run: node test/test-mf-167-compact-overview.js */
import { readFileSync } from 'node:fs';
import { closingTeamHtml } from '../js/pages/deal.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = read('css/portal.css');
const at = css.indexOf('/* MF-167');
ok(at > 0, 'portal.css has the MF-167 compact block');
const block = at > 0 ? css.slice(at) : '';
// the MF-167 rules come after the older Order Status / Closing Team rules, so they win
ok(at > css.indexOf('.op-status { background') && at > css.indexOf('.op-team-av {'), 'the MF-167 rules come after the original Order Status and Closing Team rules');

const rule = (sel) => { const i = block.indexOf(sel + ' {'); if (i < 0) return ''; return block.slice(i, block.indexOf('}', i)); };
const px = (text, prop) => { const m = text.match(new RegExp(prop + ':\\s*([0-9.]+)px')); return m ? Number(m[1]) : null; };

// Order Status
const status = rule('.op-status');
ok(px(status, 'padding') !== null && px(status, 'padding') <= 8, 'Order Status box padding is 8px or less (was 14px)');
const steps = rule('.op-status .tracker.op-steps');
ok(/margin:\s*2px 0 0/.test(steps) && /padding:\s*2px 0 0/.test(steps), 'milestone row margins and padding are tightened');
const label = rule('.op-status .tracker.op-steps li span');
ok(px(label, 'margin-top') !== null && px(label, 'margin-top') <= 3, 'milestone labels sit closer under the circles (3px or less, was 6px)');
const dot = rule('.op-status .tracker.op-steps .step');
ok(px(dot, 'height') !== null && px(dot, 'height') >= 16 && px(dot, 'height') <= 18, 'milestone circles are slightly smaller but still at least 16px');
const right = rule('.op-status-right');
ok(/display:\s*inline-flex/.test(right), 'the status dropdown and edit pencil sit on one line');
ok(/width:\s*auto/.test(rule('.op-status-right select')), 'the status dropdown is only as wide as its text, so the pencil fits beside it');
const extra = rule('.op-status .op-glance, .op-status-extra');
ok(px(extra, 'padding-top') !== null && px(extra, 'padding-top') <= 6, 'the line under the milestones has less padding above it');

// Closing Team
const card = rule('[data-closing-team] .op-team-card');
ok(/display:\s*grid/.test(card) && /grid-template-columns:\s*32px/.test(card) && /text-align:\s*left/.test(card), 'staff Closing Team cards put the avatar beside the name and role');
const av = rule('[data-closing-team] .op-team-av');
ok(px(av, 'height') !== null && px(av, 'height') <= 32 && px(av, 'width') === px(av, 'height'), 'staff Closing Team avatars are 32px or smaller (was 48px)');
ok(/margin:\s*12px 0 6px/.test(rule('.box-title:has(+ [data-closing-team])')), 'the Closing Team heading has less space above and below it');
const mob = block.slice(block.indexOf('@media (max-width: 700px)'));
ok(/\[data-closing-team\] \.op-team-av \{[^}]*width:\s*28px/.test(mob), 'on phones the staff Closing Team avatars are 28px');

// scoped: the agent "Your closing team at CLA" cards (MF-160) keep their own layout
const selectors = block.replace(/\/\*[\s\S]*?\*\//g, '').split('{').slice(0, -1).map((s) => s.slice(s.lastIndexOf('}') + 1)).flatMap((s) => s.split(',')).map((s) => s.trim()).filter((s) => s && !s.startsWith('@'));
ok(selectors.length > 10 && selectors.every((s) => (s.startsWith('[data-closing-team] ') || !/(^|\s)\.op-team(-card|-av)?(\s|$|:)/.test(s)) && !/(^|\s)\[data-agent-cla-team\]/.test(s)), 'MF-167 does not restyle the shared team card classes used by the agent closing team');
const deal = read('js/pages/deal.js');
ok(deal.includes('data-agent-cla-team'), 'the agent closing team still uses its own data-agent-cla-team container');

// markup unchanged: initials, then name, then role, inside data-closing-team
const html = toText(closingTeamHtml({ processorName: 'Paula Processor', processorId: 'u-proc', salesPeople: [] }));
ok(html.includes('data-closing-team') && html.includes('op-team-av') && html.indexOf('op-team-av') < html.indexOf('data-team-name') && html.indexOf('data-team-name') < html.indexOf('op-box-label'), 'Closing Team markup keeps initials, name and role in the same order');

// cache stamps
const idx = read('index.html');
ok(idx.includes('css/portal.css?v=202612210845') && idx.includes('js/app.js?v=202612210845'), 'index.html loads the stylesheet and shell at the MF-167 stamp');

console.log(fail ? fail + ' failed' : 'MF-167 compact overview passed');
if (fail) process.exit(1);
