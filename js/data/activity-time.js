/* MF-135 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; tracker row 623): an activity timer for processor-type
 * roles only (Processor, Preprocessor). Activity = a click, typing, moving to another page, or coming back to the portal tab (focus).
 * A gap over 10 minutes between two activities counts as inactive. Admins see each person's active time today, this week and this month,
 * and who is active now. The same rule is in SQL (supabase/migrations/20261211100000_mf135_staff_activity_time.sql, public.staff_activity_report).
 * The browser records at most one "active minute" per minute while there is activity; nothing about WHAT they did is kept. */
export const ACTIVITY_ROLES = ['Processor', 'Preprocessor'];
export const ACTIVITY_GAP_MIN = 10;   // over 10 minutes between activities = inactive
export const ACTIVITY_SEND_MS = 60 * 1000;   // one record per minute at most
export const ACTIVITY_SEND_DELAY_MS = 1500;   // after the event, so it never competes with the page it opened
export const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'hashchange', 'focus'];   // click, typing, navigation, coming back to the tab
export const tracksActivity = (u) => !!u && ACTIVITY_ROLES.includes(u.role) && (u.status || 'active') === 'active' && !u.isDemo;
export const canSeeActivityTime = (u) => !!u && !!u.isAdmin;

const MIN = 60 * 1000;
/* minutes of active time from a person's active-minute stamps (ms): each stamp counts the time to the next one when that gap is
 * 10 minutes or less, otherwise one minute (the last stamp counts one minute) */
export function activeMinutes(stamps) {
  const t = [...new Set(stamps)].sort((a, b) => a - b); let total = 0;
  for (let i = 0; i < t.length; i++) { const gap = i + 1 < t.length ? (t[i + 1] - t[i]) / MIN : Infinity; total += gap <= ACTIVITY_GAP_MIN ? gap : 1; }
  return Math.round(total);
}
/* the start of today, this week (Monday) and this month in America/New_York, as ms */
export function periodStarts(nowMs = Date.now(), tz = 'America/New_York') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(nowMs)).map((p) => [p.type, p.value]));
  const sinceMidnight = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + (nowMs % 1000);
  const day = nowMs - sinceMidnight; const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
  const fix = (ms) => { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms))); return h === 0 ? ms : h === 23 ? ms + 3600e3 : ms - h * 3600e3; };   // a daylight-saving change between
  return { day, week: fix(day - dow * 864e5), month: fix(day - (Number(parts.day) - 1) * 864e5) };
}
export function activitySummary(stamps, nowMs = Date.now(), tz = 'America/New_York') {
  const p = periodStarts(nowMs, tz); const s = stamps.filter((x) => x <= nowMs); const last = s.length ? Math.max(...s) : null;
  return { todayMin: activeMinutes(s.filter((x) => x >= p.day)), weekMin: activeMinutes(s.filter((x) => x >= p.week)), monthMin: activeMinutes(s.filter((x) => x >= p.month)),
    lastAt: last ? new Date(last).toISOString() : null, activeNow: last != null && nowMs - last <= ACTIVITY_GAP_MIN * MIN };
}
export const fmtMinutes = (m) => { const n = Math.max(0, Math.round(Number(m) || 0)); const h = Math.floor(n / 60); return h ? `${h}h ${String(n % 60).padStart(2, '0')}m` : `${n}m`; };

/* browser side: one record per minute while the person is doing something in the portal */
let stopFn = null; let trackingId = ''; let last = -Infinity;
export function startActivityTracker(u, api, { win = typeof window !== 'undefined' ? window : null, now = () => Date.now() } = {}) {
  if (!win || !tracksActivity(u) || !api || !api.recordStaffActivity) { stopActivityTracker(); return () => {}; }
  if (stopFn && trackingId === u.id) return stopFn;   // every page render calls this: the same person keeps one set of listeners
  stopActivityTracker(); trackingId = u.id; const mine = u.id; last = -Infinity; let busy = false;
  const on = () => { const t = now(); if (busy || t - last < ACTIVITY_SEND_MS) return; last = t; busy = true;
    // sent a moment later, never in the middle of the page change the click started (the page's own reads go first)
    new Promise((r) => setTimeout(r, ACTIVITY_SEND_DELAY_MS)).then(() => (trackingId === mine ? api.recordStaffActivity() : null)).catch(() => { /* best effort: a missed minute only shortens the count */ }).finally(() => { busy = false; }); };
  ACTIVITY_EVENTS.forEach((e) => win.addEventListener(e, on, { passive: true, capture: true }));
  // no record on start: the first click, key, page change or focus records (a page load is followed by one anyway)
  stopFn = () => ACTIVITY_EVENTS.forEach((e) => win.removeEventListener(e, on, { capture: true }));
  return stopFn;
}
export const stopActivityTracker = () => { if (stopFn) stopFn(); stopFn = null; trackingId = ''; };
