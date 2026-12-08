/* MF-122 (Matt Landsberg, Dec 6 2026; answer Dec 7: "for an agent task, the agent can write notes and CLA can also see them").
 * A private note on each agent task (the Tasks tab). The agent who owns the task writes it. They and CLA staff on the file read it.
 * Buyers, sellers and the other side's agent never get it. The database makes the same checks (migration 20261208060000). */
import { AGENT_ROLES } from './templates.js?v=202612080700';

export const AGENT_NOTE_LABEL = 'My notes';
export const AGENT_NOTE_STAFF_LABEL = "Agent's notes";
export const AGENT_NOTE_HINT = 'Only you and CLA Title staff can see this note.';
export const AGENT_NOTE_MAX = 4000;
export const AGENT_NOTE_FIELD = 'agent_task_note';   // the box name; never saved with the task answers

export const isAgentTask = (t) => !!t && AGENT_ROLES.includes(t.assignedRole);

/* Loads the note for the agent's own task, or for staff reading it. The server decides: no access = no note shown. */
export async function prepareAgentNote({ api, user, t }) {
  try {
    if (!isAgentTask(t) || t.formHidden || t.status === 'cancelled' || !api.getAgentTaskNote || !user) return t;
    const r = await api.getAgentTaskNote(t.id);
    if (!r) return t;
    t.agentNote = { note: String(r.note || ''), updatedAt: r.updatedAt || null, canWrite: !!(t.ownerId || t.ownerProfileId) && (t.ownerId || t.ownerProfileId) === user.id && t.canFill !== false };
  } catch (e) { /* no note box: the form works as before */ }
  return t;
}

export function cleanAgentNote(text) {
  const v = String(text == null ? '' : text).trim();
  if (v.length > AGENT_NOTE_MAX) throw new Error('Notes can be up to 4,000 characters.');
  return v;
}
