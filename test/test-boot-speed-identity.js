/* Boot speed (Dec 3 2026): the person confirmed for this tab is kept in memory, so a tab switch does not wait for getUser and the
 * profile again. These checks use the real adapter with a fake client (no hosted project, no secrets). They prove the kept person is
 * dropped on sign-out, on another person, on a failed token, after updateMyProfile and the identity writes, and that the background
 * check redraws when the server says otherwise. Also: getUser uses this tab's token (no auth lock), the ZIP table is not part of
 * sign-in, and the early client import in index.html is the same pinned address as the adapter's. */
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 8; i += 1) await wait(0); };

function rig({ who = 'A', role = 'Processor', withSession = true } = {}) {
  const state = { who, role, userCalls: 0, profileCalls: 0, tokenUserCalls: 0, rpcs: [], userAnswer: null, failToken: false };
  const hooks = {};
  const sb = {
    auth: {
      onAuthStateChange(fn) { hooks.cb = fn; },
      getUser(token) {
        state.userCalls += 1;
        if (token) state.tokenUserCalls += 1;
        if (state.userAnswer) return state.userAnswer();
        return Promise.resolve({ data: { user: state.who ? { id: state.who } : null }, error: state.who ? null : { status: 401, message: 'no session' } });
      },
      async signOut() { state.who = ''; return { error: null }; },
    },
    from() {
      return { select() { return this; }, eq() { return this; }, is() { return this; }, in() { return this; }, order() { return this; }, update() { return this; },
        then(res) { return Promise.resolve({ data: [], error: null }).then(res); },
        async single() { return { data: null, error: null }; }, async maybeSingle() { return { data: null, error: null }; } };
    },
    async rpc(name) {
      state.rpcs.push(name);
      if (name === 'my_profile') { state.profileCalls += 1; return { data: state.who ? { id: state.who, role: state.role, first_name: 'Fake', last_name: state.who, is_demo: false } : null, error: null }; }
      if (name === 'demo_view_status') return { data: { active: !!state.demo, expires_at: null }, error: null };
      return { data: [], error: null };
    },
  };
  if (withSession) sb.auth.getSession = async () => { const sid = state.sessionWho !== undefined ? state.sessionWho : state.who; return { data: { session: sid ? { access_token: 'TOKEN-' + sid, user: { id: sid } } : null } }; };
  return { sb, state, hooks };
}
async function boot(opts) {
  const r = rig(opts);
  globalThis.__fakeSB = r.sb;
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  r.hooks.cb('INITIAL_SESSION', { user: { id: r.state.who }, access_token: 'TOKEN-' + r.state.who });
  const moved = [];
  api.watchIdentity((why) => moved.push(why));
  const nav = async () => { const n = await api.beginNavigation(null); await n.hr; await n.demo; await n.mods; await settle(); return n; };
  return { api, ...r, moved, nav };
}

// 1. A tab switch for the same person does not wait for getUser or the profile; it still checks getUser in the background.
{
  const t = await boot();
  const first = await t.nav();
  const before = { user: t.state.userCalls, profile: t.state.profileCalls };
  let answered = false;
  t.state.userAnswer = () => new Promise((r) => setTimeout(() => { answered = true; r({ data: { user: { id: 'A' } }, error: null }); }, 50));
  const second = await t.api.beginNavigation(null);
  check(first.user && first.user.id === 'A' && second.user && second.user.id === 'A' && second.held === true && !answered, 'a tab switch shows the same person before the background sign-in check answers');
  check(t.state.userCalls === before.user + 1 && t.state.profileCalls === before.profile, 'the tab switch still asks getUser once (in the background) and does not read the profile again');
  await wait(80); await settle();
  check(t.moved.length === 0, 'the same person in the background check does not redraw the page');
}

// 2. getUser is asked with this tab's own token, so it does not hold the client's auth lock while the profile is read.
{
  const t = await boot();
  await t.nav();
  check(t.state.tokenUserCalls >= 1, 'getUser is asked with the session token (no auth lock)');
}

// 3. Sign-out drops the kept person: the next navigation does the full check and finds nobody.
{
  const t = await boot();
  await t.nav();
  await t.api.signOut();
  t.hooks.cb('SIGNED_OUT', null);
  const before = t.state.userCalls;
  const after = await t.api.beginNavigation(null);
  check(!after.user && after.held !== true && t.state.userCalls > before, 'after sign-out the kept person is not used and the next page has nobody');
}

// 4. A SIGNED_OUT event from the client (for example a refresh token that failed) drops the kept person.
{
  const t = await boot();
  await t.nav();
  t.state.who = '';
  t.hooks.cb('SIGNED_OUT', null);
  const after = await t.api.beginNavigation(null);
  check(!after.user && after.held !== true, 'a failed token (SIGNED_OUT from the client) drops the kept person');
}

// 5. A token event without a session (TOKEN_REFRESHED with nothing) drops the kept person too.
{
  const t = await boot();
  await t.nav();
  t.hooks.cb('TOKEN_REFRESHED', null);
  const after = await t.api.beginNavigation(null);
  await after.hr; await settle();
  check(after.held !== true, 'an auth event with no session drops the kept person');
}

// 6. Another person signing in on this tab is never shown as the kept person.
{
  const t = await boot();
  await t.nav();
  t.state.who = 'B';
  t.hooks.cb('SIGNED_IN', { user: { id: 'B' }, access_token: 'TOKEN-B' });
  const after = await t.nav();
  check(after.user && after.user.id === 'B' && after.held !== true, 'a user switch (A to B) does the full check and shows B, never A');
}

// 7. The background check finds another person (no auth event reached this tab): the kept person is dropped and the page redraws.
{
  const t = await boot();
  await t.nav();
  t.state.sessionWho = 'A'; t.state.who = 'B';   // the stored copy still says A, the server check now says B; this tab heard nothing
  const fast = await t.api.beginNavigation(null);
  await wait(10); await settle();
  check(fast.held === true && t.moved.includes('person'), 'a different person in the background check redraws the page');
  const next = await t.nav();
  check(next.user && next.user.id === 'B' && next.held !== true, 'after that redraw the next page shows the confirmed person (B)');
}

// 8. The background check is told the session is gone (401): drop and redraw to sign-in.
{
  const t = await boot();
  await t.nav();
  t.state.userAnswer = () => Promise.resolve({ data: { user: null }, error: { status: 401, message: 'JWT expired' } });
  await t.api.beginNavigation(null);
  await settle();
  t.state.userAnswer = null; t.state.who = '';
  const next = await t.api.beginNavigation(null);
  check(t.moved.includes('signed-out') && !next.user, 'a rejected token in the background check redraws to signed-out');
}

// 9. updateMyProfile returns the fresh profile and drops the kept person.
{
  const t = await boot();
  await t.nav();
  t.state.role = 'Processor';
  const profileBefore = t.state.profileCalls;
  const saved = await t.api.updateMyProfile({ firstName: 'Fresh' });
  check(saved && saved.id === 'A' && t.state.profileCalls === profileBefore + 1, 'updateMyProfile reads the profile again and returns it');
  const after = await t.nav();
  check(after.held !== true, 'after updateMyProfile the next navigation does the full check');
}

// 10. A role change seen by the background refresh drops the kept person and redraws.
{
  const t = await boot();
  await t.nav();
  const realNow = Date.now;
  Date.now = () => realNow() + 60000;   // past the 30 s refresh window
  try {
    t.state.role = 'Sales Person';
    await t.api.beginNavigation(null);
    await wait(5); await settle();
  } finally { Date.now = realNow; }
  check(t.moved.includes('profile'), 'a changed role in the background refresh redraws the page');
  const next = await t.nav();
  check(next.user && next.user.role === 'Sales Person' && next.held !== true, 'the redraw shows the new role from a full check');
}

// 11. The identity writes drop the kept person (demo view, role access, module switches, admin user changes).
{
  const t = await boot();
  await t.nav();
  try { await t.api.stopDemoView(); } catch (e) { /* the fake returns nothing; only the drop matters */ }
  const after = await t.nav();
  check(after.held !== true, 'stopping or starting a demo view drops the kept person');
  const again = await t.nav();
  check(again.held === true, 'an ordinary navigation after that keeps the person again');
  try { await t.api.setRoleAccess([]); } catch (e) { /* refused by the fake; still dropped */ }
  check((await t.nav()).held !== true, 'a role access change drops the kept person');
}

// 12. A Super admin's demo view is never served from the kept person.
{
  const t = await boot();
  t.state.demo = true;
  await t.nav();
  const after = await t.nav();
  check(after.held !== true, 'an active demo view always takes the full check');
}

// 13. Older fakes without getSession still work (getUser with no token, as before).
{
  const t = await boot({ withSession: false });
  const n = await t.nav();
  check(n.user && n.user.id === 'A' && t.state.tokenUserCalls === 0, 'a client without getSession asks getUser as before');
}

// 14. Static checks: the ZIP table is not loaded at sign-in, the early client import keeps the adapter's pin, and the early page
//     script fetch skips a page whose config flag is off.
{
  const offices = readFileSync('js/data/offices.js', 'utf8');
  const adapter = readFileSync('js/data/supabase-adapter.js', 'utf8');
  const index = readFileSync('index.html', 'utf8');
  const app = readFileSync('js/app.js', 'utf8');
  check(!/zip-centroids\.js/.test(offices) && /zip-centers\.js/.test(offices), 'offices.js no longer imports the 766 KB ZIP table');
  check(/await loadZipCenters\(\)/.test(readFileSync('js/data/supabase-offices.js', 'utf8')), 'the closest-office default loads the ZIP table before measuring');
  const pin = (adapter.match(/const SB = '([^']+)'/) || [])[1];
  check(!!pin && index.includes(`import('${pin}')`), 'index.html starts the same pinned Supabase client the adapter uses');
  const adapterStamp = (app.match(/data\/adapter\.js\?v=(\d+)/) || [])[1];
  check(!!adapterStamp && index.includes(`./js/data/adapter.js?v=${adapterStamp}`), 'index.html starts the same adapter copy (same stamp) app.js imports');
  check(/pageFlag && !\(api\.features \|\| \{\}\)\[pageFlag\]/.test(app), 'the early page script fetch skips a page whose config flag is off');
}

// 15. Another tab signs out (or the stored session is cleared) and no SIGNED_OUT reaches this tab: getUser answers "Auth session
//     missing" (400). That is a sign-out. The last known person is not served, held or not, and two navigations stay signed out.
const missing = () => Promise.resolve({ data: { user: null }, error: { status: 400, name: 'AuthSessionMissingError', message: 'Auth session missing!' } });
{
  const t = await boot();
  await t.nav(); await t.nav();
  t.state.who = '';   // the stored session is gone (getSession answers no session)
  t.state.userAnswer = missing;
  const n1 = await t.nav();
  const n2 = await t.nav();
  check(!n1.user && !n1.held && !n2.user && !n2.held, 'a silent sign-out in another tab: two navigations in a row end signed out with no held profile');
  let p = null;
  try { p = await t.api.getMyProfile(); } catch (e) { p = null; }
  check(!p || !p.role, 'a silent sign-out: the profile read does not serve the old role');
}
// 15b. The same when the held person's check runs in the background (session still stored at the start of the navigation, gone at getUser).
{
  const t = await boot();
  await t.nav(); await t.nav();
  t.state.userAnswer = missing;   // storage still says A, the server check says no session
  const n = await t.nav();
  await wait(20); await settle();
  const n2 = await t.nav();
  check(n.held === true && !n2.user && t.moved.includes('signed-out'), 'a session-missing answer in the background check drops the held person and redraws signed out');
}
// 15c. A different stored session id means the held person is not used.
{
  const t = await boot();
  await t.nav(); await t.nav();
  t.state.who = 'B';
  const n = await t.nav();
  check(n.user && n.user.id === 'B' && !n.held, 'a different stored session id is never served the held person');
}
// 16. Offline or a 5xx: the held person stays for the 10 minute limit, but only while a stored session still exists.
{
  const t = await boot();
  await t.nav(); await t.nav();
  t.state.userAnswer = async () => { throw new TypeError('Failed to fetch'); };
  const a = await t.nav(); await settle();
  check(a.user && a.user.id === 'A' && a.held === true, 'offline with a stored session: the held person is still shown');
  t.state.who = '';   // the session is cleared while the connection is down
  // No stored session and no connection: the navigation reports the network error (as it does on main) or signed out; never the old person.
  // Only a dropped connection is swallowed; any other throw fails the test.
  const offlineNav = async () => {
    try { return await t.nav(); }
    catch (e) {
      if (!/failed to fetch|network|timeout|load failed/i.test(String(e && e.message || e))) throw e;
      return { user: null };
    }
  };
  const b = await offlineNav(); await settle(); const c = await offlineNav();
  check(!b.user && !c.user, 'offline with the stored session cleared: the old person is not shown');
}

console.log(fail ? `${fail} failed` : 'boot speed identity passed');
if (fail) process.exit(1);
