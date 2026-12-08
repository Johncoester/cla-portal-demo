# Place Order contact list speed

Place Order loads the people already saved so a processor can pick a buyer, seller, agent, or lender. On TEST that read was the slowest call on the page: about 1.95 seconds for a Super admin, and about 34.4 kB on the wire.

## What the page uses

Place Order calls the contact list with an empty search (`contact_directory`). From each row it uses the person's id, first name, last name, company, email, and phone. It also keeps the login id (so a demo login can be left off the list) and the hidden-contact flag. The contact type (agent, lender, and so on) comes from a second, smaller read, not from this list. The list's shape does not change, because other screens share it.

## Why it was slow

The list asked, for every contact, whether that person may be seen and whether their email and phone may be shown. Each of those questions started over and looked up the signed-in person again. A Super admin is allowed to see every contact, with email and phone, but the database still did the lookup about 1,526 times (the TEST contact count on Dec 8 2026). There was no missing index on the contact id, and the list was not building one big JSON document in the database. The time was the repeated lookup.

## What changed

The list reads who is signed in once.

- A Processor, Preprocessor, or admin still sees every contact, with email and phone. That is one read of the contact rows.
- Everyone else still sees only the people on files they can already open, plus their own contact record. Which files those are is decided in one pass, not once per contact.
- Search, sort (first name, then last name), blank email when a contact is hidden, and the hidden-contact flag stay the same.

Who can see a person is unchanged. The list is still a security-definer function in the private schema, with the same locked search path, owned by the database owner, and the same grants: signed-in users can call it, and anonymous users cannot. The public wrapper that the page calls is unchanged. Row security on the contacts table is unchanged. Place Order does not read the table directly.

A later change to the shared visibility helpers does not flow into this list until this change is rewritten. The migration refuses to run if those helpers are not the ones read from TEST on Dec 8 2026.

## What the scratch database measured

Postgres 17, fake people, row security on, signed in with `set role authenticated` and `request.jwt.claims`. EXPLAIN (ANALYZE, BUFFERS). The byte count is the JSON of the rows the list returns (not the compressed size on the wire).

At the TEST counts (1,526 contacts, 304 orders, 159 people-on-files):

- Super admin: 377 ms and 8,310 buffer hits, down to 3.1 ms and 593 buffer hits. 1,526 rows, 318,687 bytes, same before and after.
- Processor: 389 ms and 11,350 buffer hits, down to 3.0 ms and 593 buffer hits. Same 1,526 rows and 318,687 bytes.
- Outside buyer agent: 306 ms and 16,880 buffer hits, down to 13.9 ms and 1,691 buffer hits. 4 rows, 934 bytes, same before and after.

At ten times the TEST contact count (15,260 contacts, 3,040 orders, 1,590 people-on-files):

- Super admin: 3,767 ms down to 13.7 ms. 15,260 rows, 3,208,083 bytes, same before and after.
- Processor: 3,962 ms down to 13.7 ms. Same rows and bytes.
- Outside buyer agent: 2,959 ms down to 12.0 ms. Still 4 rows and 934 bytes.

Hosted TEST was about 1.95 s and 34.4 kB for a Super admin. 318,687 bytes of JSON is that same list; 34.4 kB is the compressed copy on the wire. The rows do not get smaller. The database time on the scratch copy fell by about 100 times (377 ms to 3.1 ms). Applied to the hosted 1.95 s, the database part of that call is expected to land around 20 ms, so the page should see well under a tenth of a second. The wire size stays about 34 kB.

## What was checked

On a local scratch database only (Postgres 17, fake people, no connection to TEST or production):

- The old list and the new list return the same rows for a Super admin, Processor, Preprocessor, Sales Team, Sales Person, Transaction Coordinator, buyer agent, listing agent, buyer, seller, a person on both sides, an agent who is also the buyer, a coordinator linked to an agent, a coordinator on the file, an admin login that is not flagged as admin, an employee, a disabled login, and a user id that is not a login. "View as" a buyer agent matches that agent.
- A search, a blank search, and a search that is null match too.
- A direct read of one demo contact, as a non-demo Super admin, still returns nothing. The list still includes that demo contact, as it did before.
- Rolling the change back makes a schema dump match the schema from before the change. Applying the change twice leaves the schema the same.

## Not done

The file is not applied on TEST. Production is not touched.
