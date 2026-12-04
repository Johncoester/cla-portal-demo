# Portal reload speed (PORTAL-RELOAD-SPEED-1)

Owner: Leader. Requested by John Coester (reloads in 1–2 s). TEST only. No database file, RLS unchanged.

## What we measured on TEST (Dec 3, 8:57–9:04 PM ET)

A reload (F5) of file MD-26-97225 as Super admin sent 40–41 reads and was ready at 1.6–2.4 s. The TEST edge logs show the reads in rounds ("waves"), each round costing about two round trips because the browser asks permission first (CORS preflight) for almost every read after a reload:

- Round 0 (0–65 ms): sign-in check, my profile, HR role, View-as status, module switches.
- Round 1 (about 120–280 ms): about 20 reads together, plus role access, the HR employee row (only after the HR role answered), the bell, the Gmail banner and the voice check (an edge function, about 0.2–0.3 s plus its preflight).
- The page waited for the module access, HR and the voice check before it read the file. The voice check ended at about +750 ms.
- Round 2 (500–760 ms): the file overview reads. Round 3 (760–900 ms): underwriter split log, my agreement acknowledgements and the agreement status (each waited for the one before).
- Drawn at about 1.0–1.1 s after the first request. After that: the sidebar file list, staff feedback and the fee fill-in check (accounting fees, last at +1.43 s).
- The file's Gmail list was read twice (the list and the Email unread count), and role access twice (sign-in check and module map).

Evidence: `/workspace/perf-tabs/findings.md` and `test-logs/edge-0157-timeline.txt`, `edge-0200-timeline.txt` on the Leader's box.

## How it should work

- The voice check no longer holds the page. The page reads and draws as soon as the module access and HR answer. The shell (with its voice menu) still waits for the voice check, so the menu is right the first time it shows. A late answer only counts for the person it was asked for.
- Role access is read once: the read starts with the module switches and the module map reuses it while it is in flight (and the kept rows afterwards, as before).
- The HR employee row is read alongside the HR role when the stored session names the person; it is only used when the role read says HR (as before).
- The file's Gmail list and the Email unread count share one `list_deal_emails` call while it is in flight, for the same confirmed person and file. Nothing is kept after it answers. With no confirmed person nothing is shared. An empty list is the answer: the staff table is read only if `list_deal_emails` itself failed.
- Reads that do not depend on each other run together: agreements, my acknowledgements and the staff status; the underwriter splits and their log; update requests and shared access with the file check (rows used only after the file is found); the Edit order coordinator list and the staff profiles.
- Agent fees and agent fee sides start together with the task list on the Tasks tab (not for a pure client, as before).
- The fee fill-in check (accounting fees) runs after the file page is drawn.

## Safety

- No identity check was removed: the sign-in check, my profile and View-as status still run on every navigation, and every carried read keeps its owner and View-as key (PRs 522/523/525 rules).
- A shared Gmail call is keyed by the carry owner (the confirmed person plus View-as / demo state), the file, and the write count, and only while in flight. The map is also cleared on View-as changes, sign-out and writes, so a send that finishes during an older read cannot be reused, and a demo start or stop cannot share a list with the other view. The server (RLS) still decides what every read returns.
- Role access is one in-flight read per person and View-as state. A later person, or a View-as change, never waits on or keeps the earlier rows; sign-out and View-as drop the kept rows too.
- Reads started early are only used after the check they used to wait for (the file found, the HR role, the role).

## Tests

- `test/test-reload-speed.js` (new): the Gmail list and count share one call; not shared after it answered, across people, with no confirmed person, across a View-as change, or after a write or a cleared map; an empty list does not read the staff table, a failed call still does; role access is one read in flight, kept rows used, forced read reads again, empty answer not kept, a later person does not reuse or keep the first person's rows, and a dropped cache reads again; source checks for the voice gate, role access start, the View-as/write share keys, agreements, HR row, agent fees and the fee fill-in.
- Stamp-pin tests moved to 202612032300 for the changed modules and their importers only, above PR 528 (202612032200).

## Measured (rig, fake Supabase at TEST latency: 100 ms per request, preflights 100 ms, 8–15 ms extra per read in flight)

- File reload (Super admin) drawn 1729 → 1554 ms (burst 15), 1735 → 1515 ms (burst 8); reads 42 → 40.
- CRM Home reload unchanged in the rig (989–999 ms); its CRM reads start earlier on TEST because the voice check no longer holds the page.

## Not done (follow-ups)

- CRM Home (names-by-id follow-up round, staff feedback list then item) and CRM Leads (8 reads in 5 rounds): CRM Bot area, reported.
- A second sign-in check → my profile → View-as status chain seen on every TEST reload at +285–500 ms; not reproduced in the rig. Needs a signed-in TEST browser trace.
- The preflights (about 100 ms per round) would go away if the API were served from the portal's own address. Infrastructure; reported only.
