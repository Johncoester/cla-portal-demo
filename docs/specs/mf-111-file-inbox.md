# MF-111: message CLA Title on a file with no Processor yet

Requested by Matt Landsberg, Dec 2 2026 (Gmail 1a2378f2929feda0 at 11:20 AM ET; 1a237c8bc03146e6 at 12:23 PM ET). Tracker row MF-111.

## Why it was blocked

1. The Start conversation window (MF-087) made a buyer or seller write to the file's Processor only, and stopped with "This file has no Processor yet".
2. The database function that starts a conversation (`private.rpc_create_thread`) needs at least one other person. A file with no Processor has none to offer a buyer or seller, and an agent's To list has no CLA person either, so it answers "Pick at least one recipient on this order".

Nothing in the read, reply or notification rules blocked it.

## How it works now

- `public.threads.file_inbox` marks a conversation addressed to the file's general inbox.
- `create_file_inbox_thread(deal, subject, body)`: a buyer, seller, buyer agent or listing agent on the file, while `deals.processor_id` is empty, in the same demo scope as the file. The sender is the only participant.
- Reading is unchanged (`private.thread_member`): the sender; Processor, Preprocessor, Admin and Transaction Coordinator who can open the file. Nobody else.
- `join_file_inbox_thread(thread)`: CLA staff who can already read a file inbox conversation join it with their first reply. View-only Sales cannot.
- Trigger `deals_file_inbox_processor`: when a Processor is assigned or changed, they join the file's inbox conversations.
- No new notification. The existing message trigger notifies people on a conversation.

## Checks

- `test/test-mf-111-file-inbox-sql.sh`: scratch Postgres with the exact TEST helper bodies. Start, read, reply, assign, refuse, rollback, reapply.
- `test/test-mf-111-file-inbox.js`: window, list, mock adapter.
