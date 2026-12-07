/* FF-119 (Francis Santos, Nov 30 2026, 4:19 PM ET, confirmed 4:45 PM ET).
 * File Overview > Parties and Contacts must describe the same role.
 * Contacts already shows a Transaction coordinator contact type. Parties was
 * reading only the order row, so a coordinator saved as Buyer Agent showed
 * as Selling Agent. The assigned role is the stored order role, except when
 * the contact type is Transaction coordinator and that row is Buyer Agent or
 * Listing Agent while another person already holds that agent role. */
import { AGENT_TC_TYPE } from './constants.js?v=202612080330';
import { BUYER_AGENT_TC, LISTING_AGENT_TC, AGENT_TC_PICK, agentTcLabel, isAgentTcRole, sideAgentName } from './agent-tc.js?v=202612080330';

export const SELLING_AGENT_TC_TITLE = 'Selling Agent Transaction Coordinator';
export const LISTING_AGENT_TC_TITLE = 'Listing Agent Transaction Coordinator';

export function contactIdOf(party) {
  if (!party) return '';
  return String(party.contactId || (party.contact && (party.contact.id || party.contact.contactId)) || '');
}

export function contactTypeOf(party) {
  if (!party) return '';
  if (party.contactType) return party.contactType;
  const c = party.contact;
  return (c && c.contactType) || '';
}

export function storedPartyRole(party) {
  if (!party) return '';
  return party.role || party.fileRole || '';
}

function emailOf(party) {
  const c = party && party.contact;
  return String((c && c.email) || (party && party.email) || '').trim().toLowerCase();
}

/* Same saved contact, or the same non-blank email. Matches private.same_person. */
export function samePartyPerson(a, b) {
  const idA = contactIdOf(a);
  const idB = contactIdOf(b);
  if (idA && idB && idA === idB) return true;
  const emailA = emailOf(a);
  const emailB = emailOf(b);
  return !!(emailA && emailB && emailA === emailB);
}

/* Another person already holds this agent role on the file. The same contact
 * or the same email does not count. The only agent is left as the agent so
 * the Selling Agent or Listing Agent row is not emptied. */
export function otherAgentOnFile(party, participants, role) {
  return (participants || []).some((p) => {
    if (!p || p.removed) return false;
    if (storedPartyRole(p) !== role) return false;
    return !samePartyPerson(party, p);
  });
}

/* The role Contacts and Parties both use. */
export function assignedPartyRole(party, participants) {
  const role = storedPartyRole(party);
  if (isAgentTcRole(role)) return role;
  if (contactTypeOf(party) !== AGENT_TC_TYPE) return role;
  if (role !== 'Buyer Agent' && role !== 'Listing Agent') return role;
  if (!otherAgentOnFile(party, participants, role)) return role;
  return role === 'Listing Agent' ? LISTING_AGENT_TC : BUYER_AGENT_TC;
}

export function staffCoordinatorTitle(role) {
  if (role === BUYER_AGENT_TC) return SELLING_AGENT_TC_TITLE;
  if (role === LISTING_AGENT_TC) return LISTING_AGENT_TC_TITLE;
  return '';
}

export function shownAsOwnAgent(party, participants, side) {
  const role = assignedPartyRole(party, participants);
  return (side === 'buyer' && role === 'Buyer Agent') || (side === 'seller' && role === 'Listing Agent');
}

export function shownAsSideCoordinator(party, participants, side) {
  const role = assignedPartyRole(party, participants);
  return side === 'buyer' ? role === BUYER_AGENT_TC : role === LISTING_AGENT_TC;
}

/* Match an overview row back to the contact on the file so the contact type
 * is available. Overview rows do not carry contact type themselves. */
export function participantForPartyRow(row, participants) {
  const id = contactIdOf(row);
  if (!id) return null;
  const hits = (participants || []).filter((p) => p && !p.removed && contactIdOf(p) === id);
  const want = row.fileRole || row.label || '';
  return hits.find((p) => storedPartyRole(p) === want) || hits[0] || null;
}

/* Move a Selling Agent / Listing Agent overview row onto the coordinator row
 * when the assigned role is the coordinator. A real agent row is unchanged. */
export function retargetOverviewParty(row, participants) {
  if (!row) return row;
  const part = participantForPartyRow(row, participants);
  const source = {
    role: (part && part.role) || row.fileRole || ((row.label === 'Buyer Agent' || row.label === 'Listing Agent') ? row.label : ''),
    fileRole: row.fileRole || '',
    contactId: contactIdOf(row) || contactIdOf(part),
    contactType: contactTypeOf(part) || contactTypeOf(row),
    contact: (part && part.contact) || row.contact || null,
    label: row.label || '',
  };
  const role = assignedPartyRole(source, participants);
  if (!isAgentTcRole(role)) return row;
  if (row.agentTc && row.fileRole === role) return row;
  const others = (participants || []).filter((p) => contactIdOf(p) !== source.contactId);
  return {
    ...row,
    label: agentTcLabel(role),
    fileRole: role,
    agentTc: true,
    addRole: AGENT_TC_PICK,
    replaceId: (part && part.id) || row.replaceId || '',
    agentNote: sideAgentName(others, role) || row.agentNote || '',
    contactType: source.contactType,
  };
}
