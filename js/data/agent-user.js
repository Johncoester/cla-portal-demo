/* Who counts as an agent for screens that change for agents (MF-132 Orders filters, MF-126 open-tasks banner and sign-in landing).
 * A real agent signs in as 'Outside user'; the Buyer Agent / Listing Agent role is on their files (user.fileRoles, filled for every
 * outside login by the session read, the same list outsideTypeLabel uses to call someone a Realtor). The built-in demo people carry
 * the role directly (user.role). Staff, the Transaction Coordinator and a client with no agent role on any file are not agents. */
import { isAgent } from './constants.js?v=202612080470';

export function holdsAgentRole(user) {
  if (!user) return false;
  if (isAgent(user.role)) return true;
  if (user.role !== 'Outside user') return false;
  return [...(user.fileRoles || []), ...(user.roles || [])].some((r) => isAgent(r));
}

/* NG-14 (Nathaly Guerrero, Selling Agent UAT Video 04, confirmed Fri Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a; tracker row 697):
 * the top-right user header shows just the agent's name. An agent can be the Buyer Agent on one file and the Listing Agent on another,
 * so no per-file role ("Buyer Agent", "Listing Agent", "... on this file", "Outside user") is shown next to their name.
 * Staff, admins, the Transaction Coordinator and clients keep the label they had. */
const AGENT_LABELS = ['Buyer Agent', 'Listing Agent', "Buyer + Buyer's Agent", 'Seller + Listing Agent'];
const TC_LABEL = 'Transaction Coordinator';
const isAgentLabel = (r) => AGENT_LABELS.includes(r);

export function headerShowsAgentNameOnly(u, deal) {
  if (!u) return false;
  if (isAgent(u.role)) return true;                                   // built-in demo agent people carry the role directly
  if (u.role !== 'Outside user') return false;                        // staff, admins, Transaction Coordinator: unchanged
  if (deal) {                                                         // inside a file: this file's own role decides
    const label = deal.myRoleLabel || deal.myRole || '';
    if (label === TC_LABEL) return false;                             // an agent's TC on this file keeps "Transaction Coordinator"
    const roles = deal.myRoles && deal.myRoles.length ? deal.myRoles : [deal.myRole];
    return roles.some((r) => isAgent(r)) || isAgentLabel(label);
  }
  if (u.actingAs === 'client') return false;                          // MF-114: a person viewing the portal as Buyer / Seller is a client here
  const all = [...(u.fileRoles || []), ...(u.fileLabels || [])];
  return all.some((r) => isAgent(r) || isAgentLabel(r));
}
