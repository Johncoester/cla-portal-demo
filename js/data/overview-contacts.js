/* MF-099 (Matt Landsberg, Dec 1 2026). Contacts lists deal participants.
 * File Overview also shows the Processor and the Preprocessor from the order,
 * and a salesperson from the sales list. Those three are not always a participant,
 * so they showed on File Overview and not on Contacts.
 * A buyer, seller, agent, lender, or transaction coordinator added from Parties
 * is already a participant. This does not add a second row for them, and it does
 * not create a contact. Staff only: callers must not pass the result to a client
 * or an agent. No extra read. The names are already on the file. */

const PLACEHOLDER = /^(unassigned|not specified|not set)$/i;

function cleanName(name) {
  const n = String(name || '').trim();
  if (!n || PLACEHOLDER.test(n)) return '';
  return n;
}

function splitName(name) {
  const bits = cleanName(name).split(/\s+/).filter(Boolean);
  return { firstName: bits[0] || '', lastName: bits.slice(1).join(' ') };
}

function profileIdOf(p) {
  if (!p || !p.contact) return '';
  return p.contact.profileId || '';
}

function hasStaffRole(participants, role, profileId) {
  return (participants || []).some((p) => p && !p.removed && p.role === role && profileId && profileIdOf(p) === profileId);
}

function row(role, profileId, name, kind) {
  const n = splitName(name);
  return {
    id: `overview:${kind}:${profileId || 'file'}`,
    role,
    contactId: '',
    overviewOnly: true,
    overviewKind: kind,
    profileId: profileId || '',
    contact: {
      id: '',
      profileId: profileId || null,
      firstName: n.firstName,
      lastName: n.lastName,
      company: 'CLA Title & Escrow',
      email: '',
      phone: '',
      contactType: null,
      contactHidden: false,
    },
  };
}

/* People File Overview already shows who are not a participant row.
 * An empty list means Contacts already has each of them. */
export function staffContactsMissingFromParties(deal) {
  const d = deal || {};
  const participants = d.participants || [];
  const out = [];
  const processorId = d.processorId || '';
  if (processorId && !hasStaffRole(participants, 'Processor', processorId)) out.push(row('Processor', processorId, d.processorName, 'processor'));
  const preId = d.preprocessorUserId || '';
  if (preId && !hasStaffRole(participants, 'Preprocessor', preId)) out.push(row('Preprocessor', preId, d.preprocessorName, 'preprocessor'));
  for (const s of d.salesPeople || []) {
    const id = s && (s.id || s.salesId) || '';
    if (!id) continue;
    const role = s.role === 'Sales Team' ? 'Sales Team' : 'Sales Person';
    if (hasStaffRole(participants, 'Sales Person', id) || hasStaffRole(participants, 'Sales Team', id)) continue;
    const made = row(role, id, s.name || `${s.firstName || ''} ${s.lastName || ''}`, 'sales');
    if (!made.contact.firstName && !made.contact.lastName) continue;
    out.push(made);
  }
  return out;
}
