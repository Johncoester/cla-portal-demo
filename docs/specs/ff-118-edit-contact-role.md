# Edit contact from agent to coordinator (FF-118)

Source: Francis Santos, Gmail 1a22e47e2280ae10 (4:06 PM ET, Nov 30 2026), confirmed Gmail 1a22e6b74a570a23 (4:45 PM ET). File MD-26-97532. Tracker row 521. Tennille Thacker had been added as the listing agent by mistake. Edit contact, Contact type Transaction coordinator, Assigned to Listing Agent TC, showed: "This person is already the Listing Agent on this order. A transaction coordinator must be a different person."

## What the user sees

On Order Contacts, Edit contact, for a person who is the buyer's agent or the listing agent:

- Contact type can be changed to Transaction coordinator.
- Assigned to is required: Buyer's Agent TC or Listing Agent TC.
- Save changes that same person's role on this file. The listing agent becomes the Listing Agent TC, or the buyer's agent becomes the Buyer's Agent TC. The agent spot they left is empty until the real agent is added.
- The same save can move them to the other side's coordinator. The agent row that was opened is removed, and they are saved as the coordinator that was chosen.
- Leaving Assigned to on Select... is refused. The form stays, including what was typed.
- A different person who is already the agent on that side is still refused, including when the email typed on the form is that agent's email. The sentence is unchanged.

Parties and the file overview show the new role. The empty agent spot says Not specified. After the real agent is added, that agent and this coordinator are linked, and the coordinator is listed with that agent.

## Who can see it

The same people who can already edit contacts on the file (staff who run orders).

## What is saved

The contact type is saved as Transaction coordinator. The old agent row on this file is removed, then the coordinator row is added. If the coordinator row cannot be saved, the agent row is put back. Other files are not changed. A buyer or seller row for the same person is left in place unless that person is also the agent on the side being saved, in which case the agent row is the one removed.

Nothing new is stored in the database structure. The existing before-insert guard still refuses a new coordinator row when a different row is already that side's agent and it is the same person. This edit removes the person's own agent row first, so that guard does not count it.

## Portal access

Access follows the role already on the file. After the change they are not the agent. They can still open the file because they are on it. They do not get the agent's tasks or the agent's view until a real agent is on that side. When that agent is added, the existing link puts this coordinator with that agent, and the portal names them Transaction Coordinator and lets them do what that agent can do on the file.

## What this does not change

- Add contact, Place Order, and Parties still refuse making the agent their own coordinator while that agent row stays.
- A buyer, seller, or lender row is not removed when the contact type is changed to Transaction coordinator. The coordinator role is added beside it.
- The dialog does not turn a coordinator back into an agent. Contact type Realtor does not ask which agent role to use.
- The known gap on tracker row 518 is unchanged: `pg_trigger_depth() > 1` still silences the "added to order" email when a linked coordinator is placed because an agent was added. This change does not edit that trigger.

No database file. Not applied on TEST by the pull request.
