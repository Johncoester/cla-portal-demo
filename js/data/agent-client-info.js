// MF-141 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 3): an agent (buyer agent, listing agent, or their TC)
// does not see the buyer's or seller's phone and email in Parties or Contacts, on either side of the file. Names stay.
// CLA staff, buyers and sellers are unchanged. An agent who is also the buyer or seller still sees their own row.
import { isAgentTcRole } from './agent-tc.js?v=202612080470';
export const CLIENT_PARTY_LABELS = ['Buyer', 'Borrower', 'Seller'];
export const CLIENT_PARTY_ROLES = ['Client-Buyer', 'Client-Seller'];
const AGENT_ROLES = ['Buyer Agent', 'Listing Agent'];
export function agentHidesClientInfo(user, staffView) {
  if (staffView || !user) return false;
  const roles = [user.role, ...(user.roles || [])].filter(Boolean);
  return roles.some((r) => AGENT_ROLES.includes(r) || isAgentTcRole(r));
}
export function clientInfoHidden({ label = '', role = '', profileId = '' } = {}, user, staffView) {
  if (!agentHidesClientInfo(user, staffView)) return false;
  if (!(CLIENT_PARTY_LABELS.includes(label) || CLIENT_PARTY_ROLES.includes(role))) return false;
  return !(profileId && user && profileId === user.id);
}
