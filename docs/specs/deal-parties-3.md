# Link a saved company to the CRM (DEAL-PARTIES-3)

**Requested by:** tech lead review. Tracker row 551. Built Dec 16 2026.

**Status:** On a branch. No pull request yet. Not applied on TEST. Not Live.

## What the user sees

Nothing on the screen changes. Saving a file contact or another company (HOA, payoff lender, utility, and the other company types) still looks the same.

Behind that save, a Realtor or a Lender is tied to the CRM company with the same name. If that company is not in the CRM yet, one is added with no owner and no state. An archived CRM company with the same name is used, not copied. A buyer, a seller, or a transaction coordinator contact is not tied to a CRM company. A Preprocessor or a Transaction Coordinator staff login still saves the contact the way they do today, with no CRM company added.

If the link cannot be made, the contact or company still saves. The failure is a database warning, not a message on the screen.

## What is stored

`contacts.account_id` is set when a Processor (or a CRM editor) saves a Realtor or Lender whose company name is not blank.

`other_companies.crm_account_id` is set when that same person adds an other company.

A new CRM company is marked `created_by_link`. A signed-in person cannot set or change that mark. A blank state is allowed only on those rows. That rule is pending the CRM user's confirmation and can be removed with the column. The order's property state is not copied.

No existing contacts or companies are rewritten.

## What this does not change

Who can edit a contact. The rule that stops a Processor from typing a CRM company id by hand. Who can see a row. The screens.
