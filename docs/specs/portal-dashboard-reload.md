# Dashboard reload speed

## What was measured

A reload (F5) of the TEST Dashboard (`#/dashboard`, Super admin) made 32 `/rest` and `/functions` calls in several rounds. The Admin overview waited for the whole Users directory (seven tables, one after another), the whole Teams list (three more) and a 300-row activity log (read twice, one after the other), then drew three counts, a team list and eight log rows. In the rig (110 ms latency, fake data) the reload drew in about 1.49 s with 30 reads.

## How it should work

- The Admin overview (Super admin and Admin) reads what it draws, in one round: active, disabled and removed counts and every name (one narrow `profiles` read), teams, team members, and the eight newest user changes (`activity_log`, type `user`, limit 8). Every read still goes through row security. The Admin check still comes first.
- The Admin dashboard's open-file read skips the closed-files count, the viewer's role on each file and the processor names, which the Admin page does not draw. File titles and the per-file task counts are still read (the Overdue Tasks card needs them).
- These reads start with the page script, as soon as the signed-in person is known (`app.js`), only for an Admin on the dashboard in the portal or Everything view, on a route that is allowed. The page then uses the same reads.
- The early reads are shared inside one navigation only, not in the 30-second carry. The share key is the carry owner (signed-in person plus View-as/demo state), the file-read generation, and the write count. Another person, a View-as start, stop or switch, or any save never gets an earlier read. A failed read is not kept.
- `directory()` (the Users page) and `listTeams()` (the Teams page) send their reads together. Same tables, same shaping code, same order of error checks.
- The Activity page reads its whole log and its filtered rows together instead of one after the other. A caller that only draws the rows (`itemsOnly`, used by the mock-mode Dashboard fallback) with a filter set does not read the unfiltered log.
- Every other role (Processor, Sales Person/Sales Team, Transaction Coordinator, agents, clients, Outside users) sends the same reads as before. Mock mode uses the full lists through the same shape.

## Security

No SQL, RLS, guard or sign-in change. The only identity-related code is the share key, which reuses `ownerOf` (person + View-as). A non-Admin is refused the overview with the same words as the Users page.

## Tests

`test/test-dashboard-reload.js`: overview content equals the old three full reads; the Admin page text equals the old page; the other roles (Processor, Sales Person, Transaction Coordinator, Client-Buyer) send no overview reads and draw the same text; the early reads are shared, dropped by a new navigation, a write, View-as start/switch/stop, another person and a failed read; Users and Teams parity and parallel reads; the Activity page and `itemsOnly`.
