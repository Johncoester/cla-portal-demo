# Agent commission: type the amount on the Commission information task (MF-127)

Asked by Matt Landsberg, Dec 6 2026, 11:27 AM ET (Gmail 1a24c2ea923a7ccb, "The commission field does not work; no amount can be entered."), confirmed Dec 6 11:39 AM ET (Gmail 1a24c3a0d255731f). Tracker row MF-127. Priority: high (bug).

## What was wrong

Since FF-101b the **Commission ($)** box on an agent's Commission information task is a read-only copy of the amount in Agent fees (one place keeps the number: AF-8, PR 274, PR 351). It looked like any other empty box (white, showing 0) so an agent clicked in, typed, and nothing happened. The Agent fees box itself (Edit) always accepted an amount; the task box did not. The same two-places confusion is MF-131 (on hold).

## What it does now

- The **agent on that side** (listing agent on the Listing Agent task, buyer's agent on the Buyer Agent task) can type the commission amount on the task. Saving the task first saves that amount as their side's Agent fees commission (same checks, same change history, same "confirmed by the agent" record as the Agent fees box; the % is worked out from the sales price), then saves the task. Total commission = commission + broker fee updates as they type.
- Nothing typed yet shows an empty box, not 0.
- A bad amount ("abc", more than the sales price, no sales price on the order) shows a plain message under the box, keeps what was typed, and saves nothing.
- Left blank: an amount already in Agent fees is left alone.
- **CLA staff and the TC** (and anyone viewing as another role) still see a clearly read-only (grey) box with "Shown from Agent fees. Change it in Agent fees under the agent task section on Tasks." They change the amount in Agent fees as before (staff need a reason once the agent confirmed).
- A commission built with a commission base, an additional amount or a split stays read-only on the task (change it in Agent fees). A refinance has no agent fees. A finished task on an older version has no commission box.
- The Commission ($) amount saved on the task is still rewritten from Agent fees by the database guard, so there is still one source of truth.

## How it is built (no SQL)

`js/data/commission-task-edit.js`: `prepareCommissionEdit` (decides who may type, fills the box) and `saveCommissionFromTask` (maps the typed amount to the existing `saveAgentFees` call, keeping the side's admin and other fees). Used by the task page (`dealtaskform.js` render and save) and the Tasks tab "Expand all" form (`dealtasks.js`). Grey style for read-only boxes in `css/portal.css`. Test: `test/test-mf-127-commission-task-amount.js`.

## Invalid amount (follow-up, Dec 7 2026)

`parseCommissionTyped` checks the typed Commission ($) with no network. A bad value such as `abc` or `-5` throws the field error "Commission ($) must be a dollar amount, like 14,550." The form shows that message on blur and at the start of Save, before any request, and keeps what was typed. This matters in Demo view, where a later write is refused with a 403 that would otherwise hide the amount message. `tests/e2e-roles/specs/mf-127-commission-task.spec.js` covers Buyer Agent, Listing Agent and Processor on the seeded TEST file.
