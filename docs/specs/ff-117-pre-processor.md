# Pre-Processor designation and order role (FF-117)

**Requested by:** Francis Santos, Gmail 1a22e3ad93af96d3 (3:52 PM ET Nov 30 2026), confirmed Gmail 1a22e6b74a570a23 (4:45 PM ET Nov 30). Tracker row 520.

**Status:** In progress. Database file `supabase/migrations/20261131470000_ff117_pre_processor_designation.sql` is in the repo and is not applied by this pull request. Not Live until that file is applied on TEST and someone checks it there.

## What Francis saw

On a Super admin employee profile, Work information, Department = Processing, the Designation list is None, CEO, Vice-President, Processor, Administrator, Manager, Sales Person, and Transaction Coordinator. Pre-Processor is not there, so she cannot set Ellen Ahern as Pre-Processor and then assign her on orders.

## What it does

Pre-Processor is a designation. Saving it on an employee gives that login the Preprocessor portal role (the same role the order list already uses). Administrator, CEO, Manager, and Vice-President stay HR-only, the way they are today.

On an order, Preprocessor is its own assignment, stored on the order next to Processor. A file can have both at the same time. Place Order and Edit order details already had the dropdown. File Overview now has a Preprocessor row beside Processor, with Choose pre-processor / Change pre-processor for people who can already assign a Processor. Clients, agents, transaction coordinators, and sales see the name only on the screens where they already see the Processor. They do not get the picker. Staff Orders has a Preprocessor filter (Any / Unassigned / Assigned) on the orders already loaded.

This does not change Ellen's login. Francis sets the designation after the database file is applied on TEST.

## What is not in this change

No red "unassigned" warning for a file that has a Processor and no Preprocessor. A file without a Preprocessor is normal. The database file does not copy existing orders onto a Preprocessor. Contacts still follows the order field in the demo; the hosted database already kept the order field and this change does not add a second Contacts sync trigger.
