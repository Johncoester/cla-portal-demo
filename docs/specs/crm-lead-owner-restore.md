# Restore two lead owners to Sloan Demo

## What was asked

After the edit-form fix, Aaron Kowalski's owner was already blank on TEST, and Darius Cole was still owned by Sam Demo. Both should be Sloan Demo again. Only those two leads. No change to who is allowed to own records.

## What the file does

`supabase/migrations/20261204140000_crm_lead_owner_restore.sql` sets the owner to Sloan Demo (`00000000-0000-4000-8d00-000000000004`):

- Aaron Kowalski (`b54c15f4-2d18-4f77-8c1a-387e508b508d`) only while the owner is blank.
- Darius Cole (`050a1ce4-cb16-416c-877a-637e29d50548`) only while the owner is Sam Demo (`00000000-0000-4000-8d00-000000000003`).

The rollback puts Aaron back to blank, and Darius back to Sam, only while Sloan is still the owner. Running either file a second time changes 0 rows.

## What blocks applying it on TEST

The lead trigger calls the owner check. Sloan Demo is Sales Team and does not have Can own CRM records, so that check refuses the new owner. The file does not turn the tick on and does not turn the trigger off. On a scratch database with that live check, both updates raise "The owner must be an active user who can own CRM records." and the leads stay as they were.

## What's not done

The two owners are not restored on TEST. Applying this file there will roll back with that error until the owner check allows Sloan Demo for these rows.
