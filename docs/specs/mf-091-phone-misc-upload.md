# Phone upload keeps Miscellaneous/Other (MF-091)

**Requested by:** Matt Landsberg, Portal Feedback Dec 1, Gmail 1a2326dd12b46efb, Dec 1 2026 11:26 AM ET. Buyer User item 1. Tracker row MF-091 (Requests row 524). He confirmed the read-back on Dec 1 2026 at 3:16 PM ET, Gmail 1a23340d083262bb. He did not correct the item. On a phone, Miscellaneous/Other was not still showing, the file never got submitted, and it was basically deleted. No file number.

**Status:** Building. Not Live until this is merged and Matt checks it on TEST. No database file. See [ROADMAP.md](../../ROADMAP.md).

## What the user sees

On Documents, Upload here, a buyer, seller, or agent who picks Miscellaneous/Other can upload the file. The choice stays selected after they pick a photo. If they leave the type on Choose…, the page says to choose a document type and the file stays in the list so they can try again.

Staff can still upload with no document type, the same as before.

## What this does not change

- A different listed type, such as Contract / addendum, is still stored as that type.
- A short free-text label after Miscellaneous/Other is still stored as that label (MF-005). Typing Misc or Miscellaneous/Other in that box is saved as Other, the same as leaving it blank.
- Buyers, sellers, and agents can still name a file on upload (MF-089). A duplicate name is still saved with a number on the end.
- No database, row security, or server check is changed.
