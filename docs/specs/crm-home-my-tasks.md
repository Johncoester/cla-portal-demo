# CRM Home My Tasks

**Requested by:** Janine, CRM Feedback 29 item 4. Confirmed Nov 16 2026.

**Tracker:** CRM Feedback 29 item 4.

**Status:** In progress. Pull request [336](https://github.com/Johncoester/cla-portal-demo/pull/336). Not merged. Not Live. No database file.

## What the user sees

On CRM Home, the task list (Open, Overdue, Closed, Today + Overdue, and every other choice in that menu) shows only tasks assigned to the person who is signed in.

An admin sees only their own tasks here too. A separate Tasks, Meetings, or Calls module for admins is not part of this change.

Dashboards and reports that list tasks are unchanged. Opening one task by its link is unchanged.

## What is stored

Nothing new. The task's assignee is still the owner already stored on the task. The Home list asks the database for that person only, using the owner column that is already indexed. It does not load every task and then hide the others in the browser.

## What this does not change

Who can open the CRM. Who can own a lead, client, company, or deal. Task, deal, and profile access rules. The file-page task list. Reminders still show only for the signed-in person, from the same Home list.

## Home speed

Home shows this person's open tasks first, up to 50, then older completed tasks, with Show more when there are more. The Tasks tab is a separate list of every task this person can see, 50 at a time, ordered by due date and then by id. Show more continues from the last row instead of skipping a long offset. Open, Completed, and All come from the server. Sorting a column rearranges the rows already on screen; Show more stays in due-date order. Someone who can see only a few deals gets those deals' tasks plus tasks that are not on a deal, without walking every hidden deal task. An admin still walks tasks in order and stops at 50. The activity check on one deal is unchanged. A note save uses the person already known on the page and does not wait for a new sign-in check or a cold staff list. Who can see every deal comes from the same check as the deal list (an admin, or a role granted both CRM and all deals, including a Preprocessor). A large visible set walks tasks in due order and stops at one page. A small set reads those deals plus tasks that are not on a deal. The cold-load wait is written up in docs/perf/crm-cold-load-breakdown.md and is not changed here. Database file `supabase/migrations/20261203100000_crm_all_tasks_page.sql`. Pull request 521. The earlier Home file `20261203080000` is on TEST as version 20261203092732.
