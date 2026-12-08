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
