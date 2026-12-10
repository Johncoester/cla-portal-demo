# FF-121: Brokerage and License ID optional on Commission information

**Asked by:** Francis Santos. Reported Dec 9 2026 6:28 PM ET (Gmail 1a25d2326bf0e5eb) as a Buyer Agent: both fields are required when completing the task. Confirmed for the listing agent too on Dec 10 2026 9:10 AM ET (Gmail 1a2604aa805ad7bb, "Yes please thanks"). Tracker row 607.

**Change.** Brokerage and License ID on the Commission information task (template code `commissions`) are optional for both the Buyer Agent and the Listing Agent.

**Where "required" came from.**
- The template's field list (`task_templates.fields`) stores `"req": true` on the `brokerage` and `license_id` questions, in every commissions version (1, 2 and 3 on TEST).
- The page draws the red star from `f.req` (`js/pages/dealtaskform.js`) and checks it on Mark complete (`validateForm` in `js/data/templates.js`).
- The database checks it on complete too (`private.validate_form`, called by `save_task_form` and the `tasks_guard` trigger).
- No table column is NOT NULL for these answers (they live in `tasks.form_data`), and no other function checks them.

**Fix.** One database file sets `"req": false` on those two questions in every commissions template version. Finished copies that stay on an older version behave the same. No new template version, no task moves, no answer changes, no permission or function changes.

**Unchanged.** Payout method and its FedEx / Wire follow-ups stay required. Labels, order and wording of the questions stay the same.

**Rollback.** `supabase/rollbacks/20261210180000_ff121_commission_brokerage_license_optional.sql` sets the flag back to true.
