/* MF-180 (Matt Landsberg, "Portal Test Feedback Dec 22", Dec 22 2026, Gmail 1a29eaf7466c95e0; answered 1:56 PM ET,
 * Gmail 1a29f1ce7245feea, "I think shrink a little and wrap"; tracker row 710): on a phone the Order Status milestones
 * ran off the right edge. On a phone they shrink a little and wrap onto two rows of 5, for every role that sees the bar.
 * Source checks only. No browser, no database.
 * Run: node test/test-mf-180-mobile-milestones-fit.js */
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = read('css/portal.css');
const deal = read('js/pages/deal.js');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// the bar this fixes: the Order Status milestone list on File Overview
ok(deal.includes('class="tracker op-steps mf168-steps" data-milestones'), 'File Overview still draws the Order Status milestone bar');

const at = css.indexOf('/* MF-180 (Matt');
ok(at > 0, 'portal.css has the MF-180 phone block');
const rest = at > 0 ? css.slice(at) : '';
const media = rest.match(/@media \(max-width: (\d+)px\) \{([\s\S]*?)\n\}/);
ok(!!media, 'the MF-180 rules sit inside a max-width media query');
const limit = media ? Number(media[1]) : 0;
const body = media ? media[2] : '';
ok(limit >= 485 && limit <= 600, `the phone rule covers 320-485px phones and stops before tablet/desktop (limit ${limit}px)`);

// wrap: two rows of 5, and the columns may shrink below the label width (minmax(0, 1fr)), so nothing pushes the page wider
ok(/\.op-status \.tracker\.op-steps\.mf168-steps \{[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/.test(body), 'on a phone the 10 milestones wrap onto rows of 5 that can shrink to fit');
// the MF-168 rule that keeps 10 in one row is still there for wider screens, and the phone rule comes after it so it wins
const ten = css.indexOf('.op-status .tracker.op-steps.mf168-steps { grid-template-columns: repeat(10, 1fr); }');
ok(ten > 0 && ten < at, 'wider screens keep the MF-168 one-row layout, and the phone rule overrides it only on a phone');

// shrink a little: smaller labels and circles than the 11px / 17px used elsewhere
ok(/\.mf168-steps li \{[^}]*font-size: 10px/.test(body), 'on a phone the milestone labels are slightly smaller (10px)');
ok(/\.mf168-steps \.step \{ width: 15px; height: 15px; \}/.test(body), 'on a phone the milestone circles are slightly smaller (15px)');
ok(/\.step::after \{ content: ''; position: absolute; inset: -\d+px; \}/.test(body), 'the smaller circles keep a larger invisible tap area');

// nothing outside the phone block changes the milestone bar
const outside = css.slice(0, at) ;
ok(!/MF-180/.test(outside), 'MF-180 adds no milestone rules outside its phone block');

console.log(fail ? fail + ' failed' : 'MF-180 passed');
if (fail) process.exit(1);
