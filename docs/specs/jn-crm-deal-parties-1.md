# Phone and Company on a CRM deal

**Requested by:** Janine Santos. Confirmed Dec 2 2026. Tracker: JN-CRM-DEAL-PARTIES-1.

**Status:** In progress. Pull request [532](https://github.com/Johncoester/cla-portal-demo/pull/532). No database file. Not Live until someone checks a deal on TEST.

## What the user sees

On a CRM deal, People on the file still lists Role, Name, and Email. It also lists Phone and Company.

A phone shows as xxx-xxx-xxxx, the same way the rest of the CRM shows a phone. A missing phone or company is a blank cell. It does not say null or undefined.

The names, emails, phones, and companies are escaped, the same way the other cells on that table are.

## What is stored

Nothing new is stored. The deal's people already come from `deal_contacts`, which already returns company and phone. Opening the deal now keeps those two values. The demo data does the same from the contact already on the file.

A contact the viewer is not allowed to see still has a blank phone and a blank email. The company still shows, which is what that read already returns.

## What this does not change

The Deals list. Order Contacts. Who can see a deal. No new read, and no extra read per person.
