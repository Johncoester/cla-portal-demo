# FF-133: the file's Preprocessor is CC'd on conversations started by a buyer, seller or agent

**Asked by:** Francis Santos (Processor). Email Dec 17 2026 12:43 PM ET (Gmail 1a2851a79cc9e12d, buyer on VA-26-97492); confirmed with all answers Dec 17 2026 1:27 PM ET (Gmail 1a28542a12042a09).

## Confirmed behaviour
- The file's Preprocessor is CC'd automatically. There is no CC picker.
- The same applies to the Seller and to agents.

## Before
Messages > Start a conversation for a buyer or seller said "This conversation is sent to the Processor on this file. To <Processor> (Processor)". The Preprocessor was not on the conversation, so was not notified and could not reply as a participant (a Preprocessor can read every conversation on files they can open).

## Change
- `js/pages/dealmsgs.js`: new `conversationCcPreprocessor(deal)`; the window shows "CC <Preprocessor name> (Preprocessor)" under the To line for a buyer, seller, agent or agent TC, only when a Preprocessor is assigned, a Processor is assigned, and the two are different people.
- `supabase/migrations/20261217152000_ff133_messages_autocc_preprocessor.sql`: BEFORE INSERT trigger on `public.messages`. On the first message of a new conversation started by an outside buyer, seller, agent or agent TC, it adds `deals.preprocessor_user_id` to `thread_participants` (unless missing, inactive, the sender, or the Processor; not for staff-coordinated or file inbox conversations).
- `js/data/mock-part-msgs.js`: the same rule in the mock data.
