# CRM deal order fields (JN-CRM-FIELDS-1)

**Requested by:** Janine Santos, Nov 27 2026, Gmail 1a21e44825d25e5b. She answered the transaction coordinator question on Dec 1 2026, Gmail 1a2338e0c896d16d: the buyer's agent's transaction coordinator and the listing agent's transaction coordinator, not CLA's assigned transaction coordinator.

**Status:** In progress. Not Live. The first database file is on TEST. The follow-up that keeps a company name out of Loan Officer is not applied on TEST.

## What the user sees

On a CRM deal, the summary shows six order fields: State, Lender, Loan Officer, Buyer Agent TC, Listing Agent TC, and Processor. A blank one shows a dash.

On Deals, Manage columns lists the same six. They start off, the same way County does, so the usual columns stay put. Turn one on and it sorts when you click the heading. The search box matches them. A custom view, report, or dashboard that filters Deals can use them the same way it uses the other deal text fields.

## Where each value comes from

A deal is a portal order.

- **State** is the order's property state (`deals.state`). It is not read out of the address line.
- **Lender** is the lender name saved on the order. If that is blank, it is the company on the Lender party. A loan officer's company is used only when the file has no other lender party.
- **Loan officer** is the first Lender party whose contact type is Loan Officer (`contacts.lender_role` = loan_officer). If the file has no one marked that way, it is the order's lender contact (`deals.lender_contact`), which the order summary already labels Loan Officer. That contact is left blank when it is the same text as the Lender, ignoring capital letters and spaces at the ends. It is also left blank when it is the same text as the lender name saved on the order. A CRM job title of "Loan Officer" by itself is not used.
- **Buyer Agent TC** is the first person on the file in the role Buyer Agent TC.
- **Listing Agent TC** is the first person on the file in the role Listing Agent TC.
- **Processor** is CLA's processor on the order (`deals.processor_id`). If that is empty, it is the Processor party on the file.

Buyer Agent TC and Listing Agent TC are read the same way the CRM already reads Buyer Agent and Listing Agent: the file party, oldest first. They are not CLA's transaction coordinator (`deals.tc_user_id` or the role Transaction Coordinator). A coordinator who is only linked to an agent, and is not a party on the file, is not shown. The portal puts a linked coordinator on the file as that party. This read uses the party.

The Deals list loads these for every visible deal in one read (`public.crm_deal_order_fields`). It does not look up each row on its own. Until that database file is applied, the six fields stay blank and the list still opens. The error is not shown.

## What this does not change

Who can see a deal. Sign-in. Row security. CLA's transaction coordinator. Buyer agent and listing agent columns on reports. Earnest money. The order page itself.

## Database file

`supabase/migrations/20261202120000_crm_deal_order_fields.sql` is on TEST.

Follow-up (JN-CRM-FIELDS-1b), not applied by this change: `supabase/migrations/20261202130000_crm_deal_order_fields_loan_officer.sql`

Rollback of the follow-up: `supabase/rollbacks/20261202130000_crm_deal_order_fields_loan_officer.sql`. It puts the first read back, byte for byte.

TEST only, after merge. Never production. The lead's report: 3 of 12 TEST deals that have a lender contact store the company name there (MD-26-97386, "123 Test lender"; VA-26-97492, "TowneBank Mortgage").
