# Parties role matches Contacts (FF-119)

Source: Francis Santos, email "Incorrect Party Roles in File Overview", Nov 30 2026, 4:19 PM ET (Gmail 1a22e546438b1362). She confirmed on Nov 30 2026, 4:45 PM ET (Gmail 1a22e6b74a570a23, item 3). Tracker row FF-119 (row 522). Example file MD-26-97532.

## What was wrong

On File Overview > Parties, a person showed as Selling Agent. On Contacts, that same person is a Transaction coordinator. On the example file the contact type is Transaction coordinator and the order row was saved as Buyer Agent, while another person was already the buyer agent.

## What the user sees

File Overview > Parties uses the same assigned role as Contacts.

- Staff (processor, admin, sales, and the file's Transaction Coordinator view) see **Selling Agent Transaction Coordinator** or **Listing Agent Transaction Coordinator**.
- Buyers, sellers, and agents see **Transaction coordinator** on that row. They do not see that person as the selling agent, buyer agent, or listing agent.
- The realtor who is actually the agent stays Selling Agent (staff) or Buyer Agent / Listing Agent (everyone else).
- A contact type of Transaction coordinator does not replace the only agent on that side. The agent row stays.

## What is saved

Buyer Agent TC and Listing Agent TC stay the stored roles. The database file `supabase/migrations/20261131470000_ff119_party_role.sql` (rollback in `supabase/rollbacks/`) changes an existing row from Buyer Agent or Listing Agent to the matching coordinator role only when the contact type is Transaction coordinator, another person already holds that agent role, the file is not a refinance, and the contact is not a CLA staff login. It also records the link to that agent.

That link is the same one the portal makes when someone is added as a coordinator. It places the coordinator on every file that agent is on, including closed files and demo files, and on any file that agent is added to later. Once that person has a login, they can open those files. The rollback removes those placed rows and the tasks created for them, then the link, then puts the original role back. If staff later reuse one of those added links, the rollback would still delete that link. The file is not applied by the pull request. The open commission task that was copied when the person was saved as the agent stays on that row, still assigned as the agent.

Editing the role on the contact form is a separate item (FF-118) and is not part of this change.
