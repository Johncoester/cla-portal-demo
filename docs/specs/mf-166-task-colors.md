# MF-166: Task Grid colors (red box for overdue, orange X for due soon)

Source: Matt Landsberg, "Portal Feedback Dec 16", Dec 16 2026 12:34 PM ET (Gmail 1a27febd80ca6c04): "Change the due soon to an orange X and Past due as a RED BOX."
Confirmed Dec 16 3:49 PM ET (Gmail 1a2809e2634dba7c). Answers to the color questions, Dec 17 9:40 AM ET (Gmail 1a28472bc7513e01):
1. "yes, replace the colors. Filled red box is overdue."
2. "the tasks due date is due soon"
3. "yes, red box" (Open Tasks list and dashboards switch to the red box)

## Rule (replaces MF-078)
For an open task (to do, started, blocked):
- **Overdue**: the task's own due date is before today (starts the day after the due date). Filled red box.
- **Due soon**: the task's own due date is today or up to 3 days ahead. Orange X.
- Otherwise no mark. Done and cancelled tasks never get a mark. The settlement date is no longer used.
- A party with both an overdue and a due-soon task shows overdue.

Defaults pending Matt's confirmation: `DUE_SOON_DAYS = 3`, `OVERDUE_AFTER_DAYS = 1` in `js/data/task-urgency.js`.

## Where
- Task Grid (Admin / Super admin): party cells.
- File Tasks tab (all roles that see it).
- Open Tasks list, All tasks / Work queue list, dashboards' task lists and "N overdue" labels, Open Orders list, Intake by person, buyer / seller home cards: the light "overdue" pill becomes a filled red box with the same words.
- Not changed: CRM task lists, the TC dashboard EMD card (an EMD, not a task), title search queues.

No database change and no new page calls.
