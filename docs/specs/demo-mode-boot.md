# Demo mode boot (DEMO-MODE-BOOT-1)

Asked by: John Coester (Leader diagnosis, Dec 3 2026). Symptom: Super admin login accepted, "Loading this page", then back to #/login with an empty form and no console error, for 30 minutes after Demo mode > Sam Demo (Sales Person). TEST logs: no logout, no 401/403/500 for the user; after `start_demo_view` only my_profile / hr_role / demo_view_status / module_settings repeated (about 200 my_profile calls).

## Cause

- `private.rpc_my_profile()` returns the profile of `private.effective_uid()`, which is the demo target while `private.view_as_sessions` has an active row for the Super admin (30 minutes, keyed by the actor, so signing in again or clearing storage does not help).
- `js/data/supabase-adapter.js` required `loaded.id === user.id` in `beginNavigation`, `getSession` and `me()` (since 20288c35, Nov 8), so the boot retried 4 times, returned no user, and `js/app.js` sent the page to `#/login`.

## Rule

A profile whose id is not the signed-in id is accepted only when this auth user's own `demo_view_status` is `active === true`, `actor_id === user.id` and `target_id === profile.id`. The accepted person is the target's profile plus `authId` (the signed-in id), `authEmail` and `demoViewActive: true`.

- Every identity key stays on the auth id: navigation owner, held identity, `lastGoodUser`, session cache, carry owner (with PR 523's View-as key), and the task-list person checks.
- The person shown is the target: name, role, `isAdmin: false`, menus and route rules.
- Writes: unchanged and blocked by the server trigger `private.view_as_readonly()` while the view is on.
- No SQL.

## Tests

`test/test-demo-mode-boot.js` (real adapter, fake client): active demo boots as the target in one read each; no active demo rejects a different id; an expired demo falls back to the real user (also from a stale first profile answer); a different target or actor rejects; carried order reads are not shared across demo start/stop/expiry.
