/* MF-114 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; repeat of his Dec 2 item #2; tracker row 622):
 * "Following an invite for a specific file must log the user in as that user type for that file (same email as buyer on one file and agent
 * on another -> buyer invite opens the buyer file), and add an option inside the portal to switch user types."
 * One portal login can be a buyer or seller on some files and a buyer agent, listing agent or agent TC on others. Each file already acts on
 * that file's role (deal.myRole). This keeps a per-browser "View as" choice for the rest of the portal: Agent shows only the files they
 * work as an agent (agent dashboard), Buyer / Seller shows only their own purchases and sales (the client Open Orders cards).
 * Opening a file switches the choice to that file's role, so an invite link to the buyer file leaves them in the buyer view.
 * Screen only: which files a person may open is still decided by the database. Nothing here widens access. */
import { isClient } from './constants.js?v=202612080470';

const KEY = (id) => `cla-portal:acting-as:${id}`;
const clientRole = (r) => isClient(r);
const agentRole = (r) => !!r && !isClient(r);   // Buyer Agent, Listing Agent, agent TC, "Buyer + Buyer's Agent" labels
export const ACTING_LABEL = { agent: 'Agent', client: 'Buyer / Seller' };

/* the user types this login holds across files: ['agent', 'client'] for a multi-role person, else one or none */
export function actingKinds(user) {
  if (!user || user.role !== 'Outside user' || user.accountRole) return [];
  const roles = user.fileRolesAll || user.fileRoles || [];
  const kinds = [];
  if (roles.some(agentRole)) kinds.push('agent');
  if (roles.some(clientRole)) kinds.push('client');
  return kinds;
}
export const kindOfRole = (role) => (clientRole(role) ? 'client' : role ? 'agent' : '');
const store = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);
export function readActing(user, s) {
  const kinds = actingKinds(user); if (kinds.length < 2) return '';
  try { const v = store(s) && store(s).getItem(KEY(user.id)); return kinds.includes(v) ? v : kinds[0]; } catch (e) { return kinds[0]; }
}
export function writeActing(user, kind, s) {
  if (!user || !actingKinds(user).includes(kind)) return false;
  try { const st = store(s); if (!st) return false; const was = st.getItem(KEY(user.id)); st.setItem(KEY(user.id), kind); return was !== kind; } catch (e) { return false; }
}
/* the user the rest of the portal sees: fileRoles narrowed to the chosen type (fileRolesAll keeps every role for the switcher) */
export function applyActing(user, s) {
  const kind = readActing(user, s); if (!kind) return user;
  const all = user.fileRolesAll || user.fileRoles || [];
  const keep = all.filter((r) => (kind === 'client' ? clientRole(r) : agentRole(r)));
  const labels = (user.fileLabelsAll || user.fileLabels || []).filter((r) => (kind === 'client' ? clientRole(r) || r.includes('+') : !clientRole(r)));
  return { ...user, fileRolesAll: all, fileLabelsAll: user.fileLabelsAll || user.fileLabels || [], fileRoles: keep, fileLabels: labels.length ? labels : keep, actingAs: kind, actingKinds: actingKinds(user) };
}
/* lists (Open Orders, dashboard): only the files of the chosen type; a file where they hold both (an agent buying for themselves) stays in both */
export function dealsForActing(user, deals) {
  if (!user || !user.actingAs || !Array.isArray(deals)) return deals;
  const want = user.actingAs === 'client' ? clientRole : agentRole;
  return deals.filter((d) => { const roles = (d.myRoles && d.myRoles.length ? d.myRoles : [d.myRole]).filter(Boolean); return !roles.length || roles.some(want); });
}
/* the "my tasks" list on the dashboard: task rows carry no role, so a task on a file that the chosen type leaves out (from the same
 * dashboard read, no extra call) is left out too; a task on a file not in that read stays */
export function tasksForActing(user, tasks, allDeals = [], keptDeals = []) {
  if (!user || !user.actingAs || !Array.isArray(tasks)) return tasks;
  const kept = new Set(keptDeals.map((d) => d.id)); const out = new Set(allDeals.filter((d) => !kept.has(d.id)).map((d) => d.id));
  return tasks.filter((t) => !out.has((t.deal && t.deal.id) || t.dealId));
}
