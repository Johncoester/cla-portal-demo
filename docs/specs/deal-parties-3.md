# Link a saved company to the CRM (DEAL-PARTIES-3)

**Requested by:** tech lead review. Tracker row 551. Built Dec 16 2026.

**Status:** Pull request 666, updated for Janine's confirm-back (Gmail msg 1a27ffba86c2ac0f, Dec 16 2026 12:51 PM ET). Not applied on TEST. Not Live.

## What the user sees

CRM Companies gains one new company type, Mortgage Company, which can be chosen and filtered like the other types. Otherwise the screens look the same.

Behind that save, a Realtor, a Lender, or a mortgage broker is tied to the CRM company with the same name. If that company is not in the CRM yet, one is added with no owner and no state. An archived CRM company with the same name is used, not copied. A buyer, a seller, or a transaction coordinator contact is not tied to a CRM company. A ground rent leaseholder or an "other company" is not tied either, for now. A Preprocessor or a Transaction Coordinator staff login still saves the contact the way they do today, with no CRM company added.

If the link cannot be made, the contact or company still saves. The failure is a database warning, not a message on the screen.

## What is stored

`contacts.account_id` is set when a Processor (or a CRM editor) saves a Realtor, a Lender, or a mortgage broker whose company name is not blank.

| Saved as | CRM company type |
|---|---|
| Realtor | Brokerage |
| Lender, loan officer, lender TC | Lender |
| Mortgage broker | Mortgage Company (new type `mortgage_company`) |
| Payoff lender | Payoff lender |
| HOA, HOA management | HOA |
| Utility | Utility |
| Ground rent leaseholder, other company | Not linked (item 5 pending Janine's clarification) |
| Buyer/seller, agent TC | Not linked |

The new type `mortgage_company` is added to the `crm_accounts` kind check, to the Company Type list (`crm_picklist_options`), and to the mass update company type check. The screens read the list from `ACCOUNT_KINDS` in `js/data/crm.js`, which gains Mortgage Company after Lender.

`other_companies.crm_account_id` is set when that same person adds a payoff lender, an HOA, an HOA management company, or a utility.

A new CRM company is marked `created_by_link`. A signed-in person cannot set or change that mark. A blank state is allowed only on those rows. Janine confirmed that on Dec 16 2026. The order's property state is not copied.

No existing contacts or companies are rewritten.

## What this does not change

Who can edit a contact. The rule that stops a Processor from typing a CRM company id by hand. Who can see a row. The screens, apart from the new Mortgage Company type.
