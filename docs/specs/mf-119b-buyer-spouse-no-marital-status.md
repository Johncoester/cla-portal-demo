# Buyer spouse: remove "Marital status" (MF-119B)

Asked by Matt Landsberg, Dec 4 2026, 7:16 PM ET (Gmail 1a2438fa9dec22f2, his answer to the follow-up question, relayed by Matts Feed Back): "both buyers and sellers". Tracker row MF-119B (Requests row 580). It finishes MF-119 (PR 538, sellers), which had to leave buyers alone until he answered.

## What it does

A buyer's Spouse information (the Personal information task, and the Spouse tab on the file) no longer has a **Marital status** question, the same as a seller's. This covers every Client-Buyer on a file, including a co-buyer. The buyer's own Marital status on Personal information is not touched, and it still hides Spouse information when it is Single (MF-098).

## Rules

- If a buyer's spouse already has a Marital status saved, it stays in the record: the form carries it in a hidden box, so saving never erases it.
- Other spouse questions (full name, citizenship, gender, phones, email, date of birth, POA given, Social Security number) are unchanged. "POA given" keeps its old wording for buyers (MF-117 was sellers only).
- The Contacts page's Spouse summary line lists whatever the record holds, so a Marital status saved earlier still shows there. Nothing new is saved.
- No database file, no new request to the server, no change to who can see what.

## How it is built

`spouseAsksMaritalStatus(role)` in `js/pages/spouse.js` now returns false for Client-Seller and Client-Buyer. Both places that draw the question (`spouseSectionHtml` and the Spouse tab card) already used that one function for sellers.
