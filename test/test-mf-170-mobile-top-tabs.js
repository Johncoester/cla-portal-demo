/* MF-170 (Matt Landsberg, "Portal Feedback Dec 16", Dec 16 2026, Gmail 1a27febd80ca6c04, confirmed 3:49 PM ET,
 * Gmail 1a2809e2634dba7c, "every page in a file, every role"; tracker row 677): on a phone, Tasks, the file's
 * messages (Inbox / Messages) and Documents sit at the top of every file page, next to This File.
 * Source checks only. No browser, no database.
 * Run: node test/test-mf-170-mobile-top-tabs.js */
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = read('js/app.js');
const css = read('css/portal.css');
const html = read('index.html');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// markup: the quick buttons sit right after the This File button and before the This File drawer
const shellLine = (app.split('\n').find((l) => l.includes('const thisFileNav = dealNav ?')) || '');
ok(shellLine.includes('data-this-file-toggle') && shellLine.includes('${thisFileQuick}<li class="this-file-nav"'), 'the quick buttons are placed right after the This File button, before the drawer');
ok(app.includes('data-mf170-quick-nav'), 'the quick buttons are in one group');
const quick = (app.split('\n').find((l) => l.includes('const thisFileQuick = dealNav ?')) || '');
ok(/quickTasks/.test(quick) && /\/inbox`/.test(quick) && /\/documents`/.test(quick), 'the group has Tasks, the file messages and Documents');
ok(quick.indexOf('quickTasks') < quick.indexOf('/inbox`') && quick.indexOf('/inbox`') < quick.indexOf('/documents`'), 'the order is Tasks, messages, Documents');
ok(quick.includes("isClient(deal.myRole) ? 'Messages' : 'Inbox'"), 'the messages button keeps the name the role already sees (Inbox, or Messages for a client)');
ok(app.includes("`#/deals/${dealId}/tasks?mine=1`, 'My Tasks'") && app.includes("pureBuyer ? 'To-do list' : 'Tasks'"), 'agents keep their My Tasks link and name (FF-101a); others get Tasks');
ok(app.includes('data-mf170-quick="${key}"'), 'each quick button is marked for checks');

// desktop: hidden, and the This File drawer markup is unchanged
const desktopCss = css.split(/@media\s*\(\s*max-width:\s*860px\s*\)/)[0];
ok(desktopCss.includes('.this-file-quick { display: none; }') && desktopCss.includes('.this-file-tool, .this-file-nav-head, .this-file-backdrop { display: none; }'), 'on a computer the quick buttons are hidden with the This File button');
ok(desktopCss.includes('.this-file-nav { display: contents; }') && desktopCss.includes('.left-bar { position: fixed;'), 'the computer sidebar is unchanged');

// phone: shown in a row next to This File, large enough to tap
const at = css.indexOf('/* MF-170 (Matt');
ok(at > 0, 'portal.css has the MF-170 phone block');
const before = css.slice(0, at);
const mediaStart = before.lastIndexOf('@media');
ok(/@media \(max-width: 860px\)/.test(css.slice(mediaStart, at)), 'the MF-170 rules are inside the 860px phone breakpoint');
const block = css.slice(at, css.indexOf('\n}', at));
ok(/\.this-file-quick \{ display: flex;/.test(block), 'on a phone the quick buttons show');
ok(/\.this-file-tool \{ flex: 0 0 auto; \}/.test(block), 'on a phone This File no longer takes the whole row, so the buttons fit beside it');
ok(/min-height: 44px/.test(block), 'the quick buttons are at least 44px tall to tap');
ok(/flex-wrap: wrap/.test(block), 'on a very narrow phone the buttons wrap instead of overflowing');

// the This File drawer still works as before (JC-MOBILE-1)
ok(app.includes('function wireThisFileNav()') && app.includes('data-this-file-close'), 'the This File drawer and its Close button stay');

// MF-171 (separate PR, after MF-170) adds the unread messages count to the top Inbox button, so this check now only
// confirms MF-170's button maker is still the one used; test-mf-171-mobile-inbox-badge.js checks the count itself.
const btn = (app.split('\n').find((l) => l.includes('const quickBtn = ')) || '');
ok(btn && btn.includes('data-mf170-quick="${key}"'), 'the MF-170 quick button maker is still used (the message count on it is MF-171)');

ok(html.includes('js/app.js?v=202612221820') && html.includes('css/portal.css?v=202612221810'), 'the published page loads the updated shell and layout styles');

console.log(fail ? fail + ' failed' : 'MF-170 mobile top tabs passed');
if (fail) process.exit(1);
