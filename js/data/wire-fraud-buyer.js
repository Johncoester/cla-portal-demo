/* FF-037 / FF-057 (Francis Santos): the BUYER wording for the Wire Fraud Prevention Buyer Acknowledgment.
 * Source: Francis's Word file "Wire Fraud Prevention - Buyer Acknowledgment", sent Dec 2 2026 12:47 PM ET (Gmail 1a237ded3261c780).
 * Francis's capitals and punctuation are kept as she wrote them.
 * Shown only to a buyer who is not also an agent on the file (the same rule as isPureBuyer in client-overview.js). Sellers, agents and CLA staff
 * keep the existing Wire Fraud Warning card until Francis sends their wording. The saved acknowledgement is unchanged: the same
 * agreement code ("wire_fraud") and version (1), so a buyer who already acknowledged still counts as acknowledged.
 * The signature line in her Word file is a document merge field. In the portal, the Acknowledge button (saved with the buyer's name and the time) is the signature. */
export const BUYER_WIRE_FRAUD_TITLE = 'Wire Fraud Prevention Buyer Acknowledgment';

export const BUYER_WIRE_FRAUD = {
  warning: {
    lead: 'IMPORTANT:',
    text: 'Real estate wire fraud is one of the fastest-growing financial crimes. Criminals may impersonate title companies, lenders, realtors, attorneys, or other parties to convince you to send your funds to a fraudulent account.',
    closing: 'Once a wire is sent, recovery is often impossible.',
  },
  policyTitle: 'Our Security Policy',
  policy: 'CLA Title & Escrow delivers wire instructions ONLY through the secure portal. Any wiring instructions received outside the portal should be treated as suspicious until verified directly with our office.',
  doHeading: 'DO',
  neverHeading: 'NEVER DO THIS',
  rows: [
    ['Use wire instructions found in the secure portal.', 'Trust emailed wire instructions.'],
    ['Verify any suspicious request by calling CLA.', "Accept 'updated' wiring instructions."],
    ['Stop and call us if anything changes.', 'Wire funds based on a text or phone call.'],
    ['Ask questions before sending money.', 'Trust instructions from anyone outside the portal.'],
  ],
  stopTitle: 'If You Receive Different Wire Instructions',
  stopSteps: [
    'STOP immediately.',
    'Do NOT send your wire.',
    'Call CLA Title & Escrow using a trusted phone number you already have.',
    'Verify the instructions before sending any funds.',
  ],
  ackTitle: 'Buyer(s)/Borrower(s) Acknowledgment',
  ackBullets: [
    'I understand the risks of wire fraud.',
    'I will only use wire instructions provided through the secure portal.',
    'I will not rely upon wiring instructions received outside the portal.',
    'I will contact CLA Title & Escrow before sending any funds if I receive conflicting instructions.',
    'I understand that failure to follow this policy may result in the permanent loss of my funds.',
  ],
};

// A buyer on this file who is not also an agent on it (same rule as isPureBuyer; a test keeps the two in step).
export const sawBuyerWireFraud = (user) => {
  const r = (user && (user.roles || [user.role])) || [];
  return r.includes('Client-Buyer') && !r.some((x) => /Agent$/.test(x));
};

// The listAgreements result as THIS viewer should see it: a buyer gets the buyer wire-fraud title and wording; everyone else gets it unchanged.
export function agreementsForViewer(user, result) {
  if (result && Array.isArray(result.agreements) && result.needed && !keepsWireAwareness(user)) {
    // MF-169: agents (and TCs, treated as agents) see the Wire Fraud Warning text but no checkbox; it no longer counts as pending for them.
    result = { ...result, wireAwarenessHidden: true, pending: result.agreements.filter((a) => a && !a.myAck && a.code !== 'wire_fraud').length };
  }
  if (!result || !Array.isArray(result.agreements) || !sawBuyerWireFraud(user)) return result;
  return { ...result, agreements: result.agreements.map((a) => (a && a.code === 'wire_fraud' ? { ...a, title: BUYER_WIRE_FRAUD_TITLE, buyerWording: true } : a)) };
}

/* MF-169 (Matt Landsberg, Portal Feedback Dec 16 2026, Gmail 1a27febd80ca6c04; confirmed Dec 16 3:49 PM ET, Gmail 1a2809e2634dba7c):
 * the wire awareness checkbox (the "I have read and understand the Wire Fraud Warning" box on Agreements) is kept only for buyers and sellers.
 * Agents no longer get it. Matt did not say whether transaction coordinators count as agents; for now a TC is treated like an agent.
 * A person who is a buyer or seller on this file keeps the box even if they are also an agent here. */
export const keepsWireAwareness = (user) => {
  const r = (user && (user.roles || [user.role])) || [];
  return r.includes('Client-Buyer') || r.includes('Client-Seller');
};
