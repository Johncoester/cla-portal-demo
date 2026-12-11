// MF-135 (Matt, confirmed Dec 9 2026): activity timer for Processors and Preprocessors; Admin > Activity Time.
// The SQL side is test/test-mf-135-activity-time-sql.sh (same rule: a gap over 10 minutes is inactive).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activeMinutes, periodStarts, activitySummary, tracksActivity, canSeeActivityTime, startActivityTracker, stopActivityTracker, fmtMinutes, ACTIVITY_EVENTS } from '../js/data/activity-time.js';
import { activityTimeMock } from '../js/data/activity-time-part.js';

const M = 60000; const b = Date.parse('2026-12-11T14:00:00Z');
assert.equal(activeMinutes([]), 0);
assert.equal(activeMinutes([b]), 1, 'one active minute');
assert.equal(activeMinutes([b, b + M, b + 2 * M]), 3);
assert.equal(activeMinutes([b, b + 10 * M]), 11, 'a 10-minute gap still counts');
assert.equal(activeMinutes([b, b + 11 * M]), 2, 'over 10 minutes is inactive');
assert.equal(activeMinutes([b + M, b, b]), 2, 'order and repeats do not matter');
const p = periodStarts(Date.parse('2026-12-11T11:40:00Z'));   // Fri Dec 11 2026 6:40 AM EST
assert.equal(new Date(p.day).toISOString(), '2026-12-11T05:00:00.000Z');
assert.equal(new Date(p.week).toISOString(), '2026-12-07T05:00:00.000Z', 'week starts Monday');
assert.equal(new Date(p.month).toISOString(), '2026-12-01T05:00:00.000Z');
assert.equal(new Date(periodStarts(Date.parse('2026-11-04T15:00:00Z')).month).toISOString(), '2026-11-01T04:00:00.000Z', 'month start before the daylight-saving change');
const now = Date.parse('2026-12-11T15:00:00Z');
const sum = activitySummary([now - 5 * M, now - 4 * M, now - 3 * 864e5, now - 20 * 864e5], now);
assert.deepEqual([sum.todayMin, sum.weekMin, sum.monthMin, sum.activeNow], [2, 3, 3, true]);
assert.equal(activitySummary([now - 11 * M], now).activeNow, false, 'over 10 minutes ago: not active now');
assert.equal(fmtMinutes(0), '0m'); assert.equal(fmtMinutes(125), '2h 05m');

assert.equal(tracksActivity({ role: 'Processor' }), true); assert.equal(tracksActivity({ role: 'Preprocessor' }), true);
for (const role of ['Sales Person', 'Sales Team', 'Admin', 'Super admin', 'Transaction Coordinator', 'Outside user']) assert.equal(tracksActivity({ role }), false, role);
assert.equal(tracksActivity({ role: 'Processor', status: 'inactive' }), false);
assert.equal(canSeeActivityTime({ isAdmin: true }), true); assert.equal(canSeeActivityTime({ role: 'Processor' }), false);
assert.deepEqual(ACTIVITY_EVENTS, ['pointerdown', 'keydown', 'hashchange', 'focus'], 'clicks, typing, navigation, focus');

// the browser sends at most once a minute, and one set of listeners per person across page renders
const handlers = new Map(); const win = { addEventListener: (e, f) => handlers.set(e, f), removeEventListener: (e) => handlers.delete(e) };
let t = 0; let sent = 0; const api = { recordStaffActivity: async () => { sent++; return true; } };
const settle = () => new Promise((r) => setTimeout(r, 1600));
startActivityTracker({ id: 'p', role: 'Processor' }, api, { win, now: () => t });
await settle();
assert.equal(sent, 0, 'starting (a page render) records nothing by itself');
handlers.get('pointerdown')(); await new Promise((r) => setTimeout(r, 5));
assert.equal(sent, 0, 'sent a moment after the click, not during the page change');
await settle(); assert.equal(sent, 1, 'a click records');
handlers.get('keydown')(); await settle();
assert.equal(sent, 1, 'not again within the minute');
startActivityTracker({ id: 'p', role: 'Processor' }, api, { win, now: () => t }); handlers.get('focus')(); await settle();
assert.equal(sent, 1, 'a re-render keeps the same tracker');
t += 61000; handlers.get('hashchange')(); await settle();
assert.equal(sent, 2, 'next minute records');
startActivityTracker({ id: 'q', role: 'Sales Person' }, api, { win, now: () => t });
assert.equal(handlers.size, 0, 'a sales login is not tracked');
stopActivityTracker();

// mock adapter: only processor-type people are recorded; only admins read
const store = { profiles: [{ id: 'a', role: 'Admin', isAdmin: true, firstName: 'A' }, { id: 'p', role: 'Processor', firstName: 'P' }, { id: 's', role: 'Sales Person', firstName: 'S' }] };
let who = 'p'; const fail = (m) => { throw new Error(m); };
const part = activityTimeMock({ load: () => store, save: () => {}, needUser: () => store.profiles.find((x) => x.id === who), fail });
assert.equal(await part.recordStaffActivity(), true);
who = 's'; assert.equal(await part.recordStaffActivity(), false);
await assert.rejects(part.staffActivityReport(), /Only an Admin or Super admin/);
who = 'a'; const rep = await part.staffActivityReport();
assert.deepEqual(rep.map((r) => [r.profileId, r.todayMin, r.activeNow]), [['p', 1, true]]);

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
assert.match(app, /'admin\/activity': \(\) => loadRoute/); assert.match(app, /add\('activity-time', 'Activity Time', '#\/admin\/activity'/);
assert.match(app, /startActivityTracker\(u, api\)/);
assert.match(readFileSync(new URL('../js/data/locked-links.js', import.meta.url), 'utf8'), /p === 'admin\/activity'\) return !!u\.isAdmin/);
console.log('mf-135 activity time: ok');
