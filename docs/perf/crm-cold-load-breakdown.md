# Cold CRM Home and a tab switch

Measured on main `a5089deb` (the code after PR 520). This pull request does not change the boot or the sign-in check. The lead owns that speed in a separate change.

## Rig

Headless Chrome (Playwright), local portal, fake sign-in, no credentials. Cache disabled. Network latency 40 ms, download 20 Mbps, upload 5 Mbps. Injected server delays: sign-in check 450 ms, profile 280 ms, each data call 160 ms. The Supabase client is the real `https://esm.sh/@supabase/supabase-js@2.45.4`. Cold Home is the time from navigation until the My Tasks table (`#home-tasks`) is on screen. The tab switch is Home to Leads, until the Leads heading is on screen.

Five-run range from the reviewer's repeat of this rig: cold Home 4,373–4,440 ms on main, tab switch 1,859–1,876 ms. The single run below is the same shape.

The reviewer's three runs on the same rig, on main `a5089deb`:

| | main |
| --- | --- |
| Cold Home until My Tasks | 4,435–4,494 ms |
| Tab switch until the Leads heading shows | 1,424 ms (one run, until the heading) |
| Tab switch until the last request finishes | 1,865–1,958 ms |

A single earlier run on the same rig saw cold Home at 4,290 ms. The order of the waits is the same. The numbers below use the reviewer's rerun where it differs.

## Cold Home, in order

1. `index.html` loads `js/app.js`. The script starts about 47 ms after navigation and finishes about 165 ms. File: `js/app.js`, function `render` is not running yet.
2. `render` in `js/app.js` waits on `getAdapter()` in `js/data/adapter.js`. That pulls in `js/data/supabase-adapter.js` (about 958–1,043 ms) and the adapter's own imports, including `js/data/supabase-crm.js`.
3. `createSupabaseAdapter` in `js/data/supabase-adapter.js` then imports the Supabase client from `esm.sh`. On the reviewer's rerun that download is about 150 ms, not 370. Nothing in the database has been asked yet.
4. `beginNavigation` in `js/data/supabase-adapter.js` calls `fetchAuthUser` → `readAuthUser` → `sb.auth.getUser`. The sign-in check starts about 2,503 ms after load and takes 450 ms. The profile read does not start until this returns, because a client profile call waits on the same lock as `getUser`.
5. `meFrom` in `js/data/supabase-adapter.js` calls `my_profile`. In the rig that is 280 ms. It overlaps `getModuleAccess` in `js/data/supabase-modules.js` (`module_settings` and `role_module_access`), `hrSessionExtras` in `js/data/supabase-hr.js` (`hr_role`), and `demoViewStatus` (`demo_view_status`). Each of those data calls is 160 ms in the rig.
6. After the profile returns, the browser still has to fetch `js/pages/crm.js` and `js/pages/crm-home.js`. On the reviewer's rerun those files arrive about 3,671–3,898 ms, so about 550 ms passes between the end of the profile and the first CRM read. `render` in `js/app.js` waits on that import before `renderCrm` runs.
7. `renderCrm` in `js/pages/crm.js` calls `crmMe` (the profile is already held, so this does not call `getUser` again) and starts the seven Home reads together in `js/data/supabase-crm.js`: `listCrmTasks`, `listCrmHomeLeads`, `listCrmHomeStages`, `listCrmOwners`, `listCrmAssignees`, `getCrmSettings`, and the call-reminder list. On the reviewer's rerun they leave in one wave, about 3,802 ms.
8. Three single reads then run one after another: `crm_call_reminders`, `gmail_send_problem`, and `crm_home_charts`. At 160 ms each that tail is about 640 ms. My Tasks is on screen at the end of that, 4,435–4,494 ms.

The script and client download is about 2.5 s before the sign-in check. After that the critical path is the sign-in check (450 ms), the profile (280 ms), the CRM page scripts (about 550 ms), the Home wave, and the three single reads (about 640 ms).

## Tab switch, in order

A move from Home to Leads calls `render` again. The scripts are already in memory. The wait is the sign-in path and the new page's reads.

1. `beginNavigation` calls `getUser` again. 450 ms in the rig. It does not reuse the user confirmed on the previous page.
2. `meFrom` calls `my_profile` again. 280 ms. A repeat sign-in event of the same person drops the profile that was already loaded, so the page waits for a new one.
3. Module access, HR, and the demo flag run again (160 ms, overlapping the profile).
4. The Leads page in `js/pages/crm.js` reads leads, then accounts and saved views. The heading is on screen at 1,424 ms. The last request finishes later: 1,865–1,958 ms on the reviewer's rerun. Those are two different end points. 1,424 ms is the heading. 1,865–1,958 ms is the last request.

The repeated `getUser` plus profile is the largest part of the tab switch. It is about 730 ms of the rig's injected delay, before any Leads data.

## What a minimal fix would be

Not built here. Shared files (`js/app.js`, `js/data/supabase-adapter.js`) stay at cache stamps only.

**Keep the confirmed person for the session.** In `beginNavigation`, if `getUser` returns the same id already held, reuse that profile instead of calling `my_profile` again. A 401, a sign-out, a different id, and `updateMyProfile` still have to drop it and read again. That removes the 280 ms profile wait from every tab switch and from a reload that still has a valid token. It does not remove the `getUser` wait. Caching the verified user as well, and calling `getUser` in the background, would also remove the 450 ms from a tab switch. The page would have to drop itself if that background check returns 401. That is the larger behavior change, and it belongs in the lead's boot and sign-in pull request.

**Start the Supabase client sooner.** `js/app.js` could import `https://esm.sh/@supabase/supabase-js@2.45.4` as soon as the page is in Supabase mode, while `app.js` is still loading the adapter. On the reviewer's rerun that download is about 150 ms and it still sits on the critical path after `supabase-adapter.js` starts. Starting it during step 2 would let the sign-in check begin when the adapter is ready instead of after the client arrives. It does not change who is signed in. The URL has to stay the same pin as `js/data/supabase-adapter.js`, or the page loads the client twice.

**Fetch the CRM page scripts during the sign-in check.** `render` in `js/app.js` waits until `beginNavigation` returns before it imports `js/pages/crm.js`. Starting that import at the same time as `getAdapter()` would hide the 550 ms gap between the profile and the first CRM read. That is a shared-file change and is left for the lead.
