# MF-168: remove the Wire/Cash to Close Awareness milestone

**Asked by:** Matt Landsberg, email "Portal Feedback Dec 16", Gmail 1a27febd80ca6c04 (Dec 16 2026 12:34 PM ET). Confirmed "yes, staff included", Gmail 1a2809e2634dba7c (Dec 16 2026 3:49 PM ET). Tracker row 675.

**Request (Matt):** "remove the wire/cash to close acknowledgement on the milestones for all users. This has now been covered by the wire awareness checkbox completion."

**Behaviour**
- Every Order Status / closing progress display leaves out the wire step (stored index 5): the staff / sales / agent Order Status bar, the buyer / seller closing progress, and the Transaction Coordinator closing progress.
- "X of N complete" and the rings count the 10 shown steps. A wire step that was checked earlier is not counted.
- If a file's stored stage sits on the hidden wire step, the next shown step (Processing) is shown as the current one.
- Stored data is unchanged: STAGES, deals.stage and milestones_done keep 11 entries. No database change.
