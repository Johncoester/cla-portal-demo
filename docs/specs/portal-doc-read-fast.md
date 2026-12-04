# Staff document read fast path (PORTAL-DOC-READ-FAST-1)

Owner: Leader. Requested by John Coester (every tab switch and action under 1 s). TEST only. Database file plus rollback; rule 27 review.

## Why

On TEST (Dec 3 2026, Super admin 149e612a, read-only EXPLAIN ANALYZE): the documents read of one file (4 documents) took 145 ms in the database, because the read rule `documents_select` runs `private.readable_document_ids()`, which walks all 5,193 documents in the portal (49,000 buffer hits) and then keeps the 4. The API log showed the same read at 202-386 ms on file open. Every documents read pays it: file open, Documents tab, folder counts, downloads.

## How it should work

- `documents_select` first asks `private.document_reader_sees_all()` once per query. It is true only when the reader has an active profile and is an admin (`is_admin`) or a Processor, Sales Team or Transaction Coordinator. The reader is chosen exactly like `readable_document_ids` does: the View-as person while a Super admin's View-as is on, otherwise the signed-in person.
- For those readers `readable_document_ids` already returns every document (every order, every folder including staff-only ones, wire documents, no client sharing rules, and `folder_id` always points at a folder because of the foreign key), so the full walk is skipped.
- Everyone else (Admin without `is_admin`, Preprocessor, Sales Person, buyers, sellers, agents, inactive or unknown people, and a Super admin viewing as any of them) still goes through `readable_document_ids`, unchanged.
- The restrictive `demo_scope` policy still applies on top for everyone (demo and real files stay apart).

## Safety

- Not changed: `readable_document_ids`, `document_readable`, `demo_scope`, the insert and update policies, and every other policy that calls `readable_document_ids`.
- The check is STABLE SECURITY DEFINER with a fixed search_path; authenticated can run it, anon and public cannot.
- The migration refuses unless the live `readable_document_ids` body (md5 bca75c77…) and `documents_select` (md5 3d862e44…) are the ones checked here, and refuses a second apply. The rollback refuses unless the fast path is installed and restores the exact previous rule.

## Tests

- `test/test-doc-read-staff-fast.js` (new, throwaway local Postgres, fake data at TEST volume: 241 orders, 5,193 documents, 316 in folders, 172 folders): the 28 viewer cases (every role, inactive and unknown people, outside users on and off files, View-as active, expired, stopped, by a non-admin, of an inactive person) read exactly the same documents before and after, for all documents and for one busy file; the fast path is on only for the expected readers; a Super admin's file read goes from about 200 ms to under 2 ms and the full walk is never run; a client's read is unchanged; grants; second apply and second rollback refuse; rollback restores every viewer; re-apply works.

## Expected on TEST

- Super admin / Processor / Sales Team / TC file documents read: 145 ms → about 2 ms in the database (API about 200-390 ms → about 20-40 ms).

## Not done

- Clients and agents still pay the full walk (about 330 ms in the scratch copy at TEST volume). A per-file version of the client rules is a separate, larger change.
