# Tab import retry

## What was measured

A signed-in TEST check of the Documents tab (after PR 528) saw one transient HTTP 503 on `/js/data/file-open.js?v=202611091030` while a file opened. That stamp is expected: `file-open.js` has not changed since it was added, and it serves 200 now. Route scripts already retry a failed `import()` three times (200 ms, then 600 ms). File tab modules did not: `prefetchDealTab` and the current-tab wait used a bare `import()`, and a background warm swallowed the failure. Landing directly on Documents could fail with no retry. A later open would try again only if nothing reused the failed load.

## How it should work

- File tab loads use `importWithRetry` (3 tries, 200 ms then 600 ms), including `prefetchDealTab` and the awaited current-tab import when a file opens on a tab such as Documents.
- A background warm of another tab stays silent if it fails. That failed attempt is not kept. The next real open starts a new set of tries.
- The older buyer file page retries its tab import the same way. CRM header search and create do too. CRM and Library page routes already use the route retry helper.
- Security is unchanged: tab modules still do not check who is signed in at load time; the tab still checks and reads when it opens. No SQL, RLS or guards.

## Tests

- Landing directly on Documents: two 503 failures, then success, with the 200/600 ms waits.
- A failed background warm is not reused: the next Documents open retries and can succeed.
- Source checks that file tabs, the older buyer page, and the CRM header modules go through the helper.
