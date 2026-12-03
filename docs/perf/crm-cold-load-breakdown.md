# Cold CRM Home and a tab switch

Measured on main `a5089deb` (the code after PR 520). This pull request does not change the boot or the sign-in check. The lead owns that speed in a separate change.

## Rig

Headless Chrome (Playwright), local portal, fake sign-in, no credentials. Cache disabled. Network latency 40 ms, download 20 Mbps, upload 5 Mbps. Injected server delays: sign-in check 450 ms, profile 280 ms, each data call 160 ms. The Supabase client is the real `https://esm.sh/@supabase/supabase-js@2.45.4`. Cold Home is the time from navigation until the My Tasks table (`#home-tasks`) is on screen. The tab switch is Home to Leads, until the Leads heading is on screen.

Five-run range from the reviewer's repeat of this rig: cold Home 4,373–4,440 ms on main, tab switch 1,859–1,876 ms. The single run below is the same shape.

| | main |
| --- | --- |
| Cold Home until My Tasks | 4,290 ms |
| Tab switch, Home to Leads | 1,424 ms |

## Cold Home, in order

1. `index.html` loads `js/app.js`. The script starts about 47 ms after navigation and finishes about 165 ms. File: `js/app.js`, function `render` is not running yet.
2. `render` in `js/app.js` waits on `getAdapter()` in `js/data/adapter.js`. That pulls in `js/data/supabase-adapter.js` (about 958–1,043 ms) and the adapter's own imports, including `js/data/supabase-crm.js`.
3. `createSupabaseAdapter` in `js/data/supabase-adapter.js` then imports the Supabase client from `esm.sh`. That download runs about 1,950–2,318 ms. Nothing in the database has been asked yet. The first request leaves about 2.1–2.5 s after navigation.
4. `beginNavigation` in `js/data/supabase-adapter.js` calls `fetchAuthUser` → `readAuthUser` → `sb.auth.getUser`. In the rig that is 450 ms (started about 2,126 ms, finished about 2,576 ms). The profile read does not start until this returns, because a client profile call waits on the same lock as `getUser`.
5. `meFrom` in `js/data/supabase-adapter.js` calls `my_profile`. In the rig that is 280 ms, starting about 2,586 ms.
6. Still inside `beginNavigation`, these start together after the sign-in check and overlap the profile read: `getModuleAccess` in `js/data/supabase-modules.js` (reads `module_settings` and `role_module_access`), `hrSessionExtras` in `js/data/supabase-hr.js` (`hr_role`), and `demoViewStatus` (`demo_view_status`). Each data call is 160 ms in the rig.
7. `renderCrm` in `js/pages/crm.js` then calls `crmMe` (the profile is already held, so this does not call `getUser` again) and starts the Home reads in `js/data/supabase-crm.js`: `listCrmTasks`, `listCrmHomeLeads`, `listCrmHomeStages`, `listCrmCallReminders`, `listCrmOwners`, `listCrmAssignees`, and `getCrmSettings`. In the trace they leave in two waves, about 3,308 ms and about 3,475 ms, because the browser only opens a few connections to one host at a time. Later single calls (`crm_call_reminders` if it missed the wave, `gmail_send_problem`, `crm_home_charts`) add more 160 ms steps. My Tasks is on screen at 4,290 ms.

The script and client download is about 2.1 s before the sign-in check. After that the critical path is the sign-in check (450 ms), then the profile (280 ms), then the Home reads (a few 160 ms waves).

## Tab switch, in order

A move from Home to Leads calls `render` again. The scripts are already in memory. The wait is the sign-in path and the new page's reads.

1. `beginNavigation` calls `getUser` again. 450 ms in the rig. It does not reuse the user confirmed on the previous page.
2. `meFrom` calls `my_profile` again. 280 ms. A repeat sign-in event of the same person drops the profile that was already loaded, so the page waits for a new one.
3. Module access, HR, and the demo flag run again (160 ms, overlapping the profile).
4. The Leads page in `js/pages/crm.js` reads leads, then accounts and saved views, one after another. In the rig the heading was up at 1,424 ms.

The repeated `getUser` plus profile is the largest part of the tab switch. It is about 730 ms of the rig's injected delay, before any Leads data.

## What a minimal fix would be

Not built here. Shared files (`js/app.js`, `js/data/supabase-adapter.js`) stay at cache stamps only.

**Keep the confirmed person for the session.** In `beginNavigation`, if `getUser` returns the same id already held, reuse that profile instead of calling `my_profile` again. A 401, a sign-out, a different id, and `updateMyProfile` still have to drop it and read again. That removes the 280 ms profile wait from every tab switch and from a reload that still has a valid token. It does not remove the `getUser` wait. Caching the verified user as well, and calling `getUser` in the background, would also remove the 450 ms from a tab switch. The page would have to drop itself if that background check returns 401. That is the larger behavior change, and it belongs in the lead's boot and sign-in pull request.

**Start the Supabase client sooner.** `js/app.js` could import `https://esm.sh/@supabase/supabase-js@2.45.4` as soon as the page is in Supabase mode, while `app.js` is still loading the adapter. In this rig the client download is about 370 ms and it sits on the critical path after `supabase-adapter.js` starts (about 1,950–2,318 ms). Starting it during step 2 would let the sign-in check begin when the adapter is ready instead of after the client arrives. It does not change who is signed in. The URL has to stay the same pin as `js/data/supabase-adapter.js`, or the page loads the client twice.
