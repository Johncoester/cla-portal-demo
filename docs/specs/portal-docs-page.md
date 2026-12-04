# Documents tab speed (PORTAL-DOCS-PAGE-1)

Owner: Leader. Requested by John Coester (every tab under 1 s). TEST only. No database file, RLS unchanged.

## What we measured on TEST (Dec 3)

- MD-26-99001 has 5,145 documents (one folder with 305, 4,840 unfiled). Its Documents tab showed 1,000 rows and took 670–760 ms to open. Almost all of that was one 568–590 ms browser task drawing the rows.
- On a reload, `documents?select=*&deal_id=…&order=created_at.desc` took 1,072 ms. The staff policy is now about 7 ms (PR 526), so the time is the rows sent (about 1,000 × 24 columns).
- The file overview read every document row only to show the number of documents.
- The API sends at most 1,000 rows, so on this file the folder numbers and the overview's document number were counted from 1,000 of the 5,145 rows and were wrong.

## How it should work

- The All files, Received and Sent tabs read 100 documents at a time, newest first, along with how many there are in all. Received and Sent are filtered by the server: Sent = uploaded by you; Received = uploaded by anyone else or not recorded.
- The page shows with its first 20 rows. The rest of the 100 are added right after, a slice at a time. Each slice stops after about 20 ms and lets the browser respond before the next one, so no single task draws hundreds of rows.
- "Show more (100 of 5,145 shown)" reads and draws the next 100.
- Search and any sort other than newest first need every row. They read the rest of the list first (1,000 at a time), draw it a slice at a time, and then filter or sort. While this happens the Show more button says "Loading every document to search and sort…".
- Lists read only the columns a row uses. The title-package and policy columns are left out.
- Folder numbers are count queries, one per folder plus Unfiled, read together. The overview's document number is one count query. Both go through RLS like the list, so they count exactly what the person can see, past the 1,000-row limit.
- All files, Received and Sent read only the folder names (each row shows its folder). The numbers are shown on the Folders tab only, so they are only counted there.
- The Folders tab still reads its list as before, because its Move form can move any document. Its numbers are the server counts.
- One click handler per table replaces one per row, so rows added later work the same.

## Safety

- Every page and count read goes through the same carry rules as the full list: it is keyed by the signed-in person and View-as, nothing is kept while View-as is on, and any save drops it. The carry keys are unchanged (`docs:` prefix).
- The person's id goes into the Sent/Received filter only if it is a uuid. Anything else reads the whole list.
- The new reads are named as reads (`listDocumentsPage`, `readDocumentCount`, `readDocumentSenders`), so they do not count as saves.
- The server (RLS) still decides every row and every count.

## Tests

- `test/test-docs-page.js` (new) covers:
  - the adapter: one page of 100 with the total, only the list columns, newest first with id as a tie-break, the Received and Sent filters, a non-uuid id is never put into a filter, Unfiled is a head count, page and count reads are reads, the same page is reused, another person reads it again;
  - the page in a local DOM: the first 20 rows show with the page, then 100 in order; Show more says how many of how many and reads the next 100; a search reads the rest and finds a row that was not read yet; Show more goes away once every row is read; Sent reads only your uploads; the Folders tab uses the server counts; the slice budget; the overview asks for a count.
- Edited (rule 5):
  - `test-tab-switch-speed.js`: the fake client answers count queries the way PostgREST does, and `is(col, null)` now filters. The folder-count check now expects two count queries and no second documents read.
  - `test-doc-search-sort.js`: search and sort may read the rest of the same list, but nothing else.
  - `test-docs-full-width.js`: the rows are still drawn in the sorted order; the check follows the new variable names.
- Stamp pins moved to 202612032200 for the changed modules and their importers.

## Not done (follow-ups)

- The Folders tab and its Move form still read the full list (up to 1,000 rows). A search-as-you-type picker would remove that.
- The client-side duplicate-name check on upload only sees the rows read so far. The server upload path checks against the full list as before.
