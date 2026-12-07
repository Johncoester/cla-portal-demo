# CRM mass update owners (JN-CRM-MASS-OWNER)

Janine Santos, tracker row 570. The lead approved widening the live owner rule (option b) instead of ticking each person.

On Leads, Clients, and Companies, Update a field can set Lead Owner, Client Owner, or Company Owner. The list is the same list as Edit. A name is shown with the role, the same way the Edit form already does, and the name is escaped.

## Who can be an owner

CRM access is the rule that already lets someone into the CRM. It is not a new flag.

In the database, `private.crm_module_user()` is `private.crm_user()` and `private.role_can('crm')`.

- `private.crm_user()` is the CRM feature switch, plus an admin, or the role Processor, Preprocessor, Sales Person, or Sales Team.
- `private.role_can('crm')` is an admin, or the Role access row for module `crm`.

The shell uses the same people. `canUseCrm` in `js/data/crm.js` is an admin, or one of those four roles whose Role access row for CRM is on. The menu also needs the CRM feature flag and the module switch. Those are portal-wide. They are not a property of the person being chosen, so the owner check does not repeat them. The owner list still calls `crm_need()`, which refuses when the CRM is off or the signed-in person cannot open it.

The previous owners stay. An active user with Can own CRM records turned on, and an active Sales Person, can still be chosen even if Role access later turns CRM off for that role. A disabled or removed person is still left off the list. A Sales Person can still assign a record only to themselves, and a mass update still skips records they do not own.

Deal Owner is not this list. It stays the salesperson and the tick.

## Mass update

`public.crm_mass_update` did not accept an owner. It now accepts `ownerId` for leads (`owner_id`), clients (`crm_owner_id`), and companies (`owner_id`). It checks the person once with `private.crm_owner_check`, then one update writes the rows. The row trigger checks the owner again on each row. A person who cannot be an owner is refused and nothing is saved. A value that is not a person id says "Choose an owner from the list."

## Database file

`supabase/migrations/20261207230000_crm_owner_crm_access.sql`

Rollback: `supabase/rollbacks/20261207230000_crm_owner_crm_access.sql`

The before definitions are in `docs/specs/jn-crm-mass-owner-before.sql`. On PostgreSQL 16 their checksums are:

- `private.crm_owner_check(uuid, uuid, boolean)` `e4fe2738160858a24876287a83d2479a`
- `private.rpc_crm_owners()` `b9bd5cf7ca5e0ce5fa2c798da72d9aee`
- `public.crm_mass_update(text, jsonb, text, text, uuid[])` `fd5a7c04d7750bf06671558ec1c6f947`

No table, index, policy, or row security change. The owner functions keep the grants they already had. Mass update keeps the same revoke and grant.

Not applied on TEST. The lead applies it. Never production.

## Cache stamp

202612072300, so a saved copy of the shell loads the new list.
