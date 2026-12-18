-- Rollback for FF-133 (20261217152000_ff133_messages_autocc_preprocessor.sql).
-- Removes the trigger that CC's the file's Preprocessor on new conversations started by a buyer, seller or agent.
-- Preprocessor rows already added to conversations stay (they are ordinary participants); nothing else changes.
drop trigger if exists ff133_cc_preprocessor on public.messages;
drop function if exists private.ff133_cc_preprocessor();
