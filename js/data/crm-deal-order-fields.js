/* JN-CRM-FIELDS-1 (Janine Santos, Nov 27 2026; Dec 1 2026). Order fields on a CRM deal.
 * A deal is a portal order. These six values are read the same way the CRM already reads
 * the buyer agent and the listing agent: the first person on the file in that role.
 * State is the order's property state (deals.state), not a word pulled out of the address.
 * Lender is the order's lender name, then the lender company's name on the file.
 * Loan officer is a Lender party whose contact is a loan officer, then the order's lender contact.
 * That contact is left blank when it is the same text as the lender (the company), comparing
 * trim and lower case the way the database compares lower(btrim()).
 * Buyer Agent TC and Listing Agent TC are those file roles. They are not CLA's Transaction Coordinator.
 * Processor is CLA's processor on the order (deals.processor_id). A Processor party is used only when
 * that id is empty. PURE. FAKE DATA ONLY when called from the demo. */

export const ORDER_FIELD_KEYS = ['state', 'lenderName', 'loanOfficerName', 'buyerAgentTcName', 'listingAgentTcName', 'processorName'];

const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const personName = (c) => clean(`${(c && (c.firstName || c.first_name)) || ''} ${(c && (c.lastName || c.last_name)) || ''}`);

export function isLoanOfficerContact(c) {
  if (!c) return false;
  return (c.lenderRole || c.lender_role || '') === 'loan_officer';
}

/* participants: [{ role, removed, createdAt, id, contact: { firstName, lastName, company, lenderRole } }]
 * Already in the order they should be read (oldest first). The first match wins, same as buyer agent. */
export function orderFieldsOf({ state, lenderName, lenderContact, processorId, processorName, participants } = {}) {
  const ps = (Array.isArray(participants) ? participants : []).filter((p) => p && !p.removed);
  const contact = (p) => (p && p.contact) || {};
  const first = (role, pred) => ps.find((p) => p.role === role && (!pred || pred(contact(p)))) || null;
  const lenderParty = first('Lender', (c) => !isLoanOfficerContact(c)) || first('Lender');
  const officer = first('Lender', (c) => isLoanOfficerContact(c));
  const named = clean(processorName);
  const processorParty = processorId ? null : first('Processor');
  const trim = (v) => String(v == null ? '' : v).trim();
  const sameText = (a, b) => trim(a).toLowerCase() === trim(b).toLowerCase();
  /* Resolved lender matches the database: the order's lender name, or the lender company's name when that is blank. */
  const resolvedLender = trim(lenderName) || trim(contact(lenderParty).company);
  const contactIsLender = sameText(lenderContact, resolvedLender) || sameText(lenderContact, lenderName);
  return {
    state: clean(state),
    lenderName: clean(lenderName) || clean(contact(lenderParty).company),
    loanOfficerName: personName(contact(officer)) || (contactIsLender ? '' : clean(lenderContact)),
    buyerAgentTcName: personName(contact(first('Buyer Agent TC'))),
    listingAgentTcName: personName(contact(first('Listing Agent TC'))),
    processorName: processorId ? named : (named || personName(contact(processorParty))),
  };
}

/* extra is one row of crm_deal_order_fields (or empty when that read is not on this database yet).
 * A blank extra does not wipe a value the deal row already has. Missing keys stay blank, not undefined,
 * so sort and filters treat them like the other text columns. */
export function applyOrderFields(row, extra) {
  const out = { ...(row || {}) };
  const x = extra && typeof extra === 'object' ? extra : null;
  for (const k of ORDER_FIELD_KEYS) {
    if (x && x[k] != null && clean(x[k]) !== '') out[k] = x[k];
    else if (out[k] == null || out[k] === '') out[k] = '';
  }
  return out;
}
