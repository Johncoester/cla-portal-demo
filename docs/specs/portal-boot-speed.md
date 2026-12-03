# Portal boot and sign-in speed (PORTAL-BOOT-SPEED-1)

Owner: Leader. Requested by John Coester (full reloads in 1–2 s, CRM Home 1.5 s, tab switches under 0.87 s). TEST only. No database file.

## How it should work

- A full reload starts the data layer and the pinned Supabase client while app.js and its imports download, so nothing waits in line for script before the first request.
- The page for the address in the bar starts downloading while sign-in is still being checked.
- Once the server has confirmed who is signed in, that person and their profile are kept in memory for this browser tab, so a tab switch does not wait on sign-in and the profile again. The server still checks the person in the background on every navigation, and RLS on every read stays the real gate.
- CRM Home asks for call reminders, the Gmail problem banner and the charts at the same time instead of one after another.

## Rules for the kept identity

- Kept only after `auth.getUser` returned the person and the profile, HR extras, demo status and module access all loaded without an error.
- Used only for the same signed-in person (stored session id), in the same identity generation, within 10 minutes, and never while a demo view is active.
- Dropped at once on: sign-out, any auth event with no session (SIGNED_OUT, a failed token refresh), a different person signing in, updateMyProfile / updateMyAgentProfile (the next read is fresh), password change, demo start/stop/reset, user admin, role access or module changes, invite acceptance, HR employee or manager changes.
- Each navigation that uses it re-checks `getUser` in the background. A signed-out or different person drops it and redraws; a changed profile, role, HR extras, demo or module access (checked at most every 30 s) drops it and redraws, unless a form has unsaved changes.

## Other changes

- No stored session (another tab signed out, session cleared) is a sign-out: the last known person is never served for it, held or not. Offline or a 5xx still keeps the held person up to 10 minutes, but only while a stored session exists.
- `getUser(token)` with the stored access token: the same server check, without holding the auth lock that queued every other read behind it. A rejected token falls back to the plain `getUser()` once.
- Unread-count and thread reads use the confirmed person instead of a second `getUser` call each.
- The 766 KB ZIP centroid table loads only when an office distance is needed (closing office default), not at boot.
- Role access is a read, so it no longer clears carried order reads.

## Tests

- `test/test-boot-speed-identity.js` (new): kept identity reuse; token getUser; sign-out, SIGNED_OUT, null TOKEN_REFRESHED; person A→B; background different person and 401; updateMyProfile returns fresh data; role change redraws; identity writes drop it; demo views never kept; a silent sign-out (AuthSessionMissing / no stored session) leaves two navigations signed out with no held profile, and a session-missing background check redraws signed out; a different stored session id is never served the held person; offline or a 5xx keeps the held person only while a stored session still exists; static checks for the ZIP split, the index.html early import and the page flag.
- `test/test-supabase-auth-startup.js`: module settings may now start before the profile read is sent; it still must not wait for the profile (rule 5 note in the PR).

## Not done (follow-ups)

- CRM Leads still reads crm_settings → crm_leads → crm_account_list → crm_views one after another (crm.js, CRM Bot area).
- The client Tasks tab reads agreements → acknowledgements → documents one after another.
- About 0.6 s of JavaScript module waterfall remains before the first sign-in request on a cold load.
