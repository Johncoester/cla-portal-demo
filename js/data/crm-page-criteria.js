/* Which saved-view criteria and column sorts the paged list reads the same way the browser does.
 * Anything else stays on the full list, so a view cannot quietly return the wrong people. */
export const CONTACT_SORTS = new Set([
  'name', 'companyName', 'relationshipStatus', 'county', 'email', 'ownerName', 'createdAt', 'modifiedAt', 'lastContactedOn',
  'orders', 'volume', 'lastActivityAt', 'roleInCompany', 'mobile', 'leadSource', 'phone', 'city', 'state', 'tags', 'title', 'zip',
]);
export const DEAL_SORTS = new Set([
  'amount', 'loanAmount', 'closingDate', 'openDate', 'createdAt', 'fileNumber', 'status', 'county', 'name', 'city', 'state', 'transactionType', 'stage',
]);
const CONTACT_FIELDS = new Set([
  'name', 'firstName', 'lastName', 'email', 'phone', 'mobile', 'company', 'companyName', 'county', 'city', 'state', 'zip', 'title',
  'relationshipStatus', 'leadSource', 'roleInCompany', 'contactType', 'ownerId', 'ownerName', 'notes', 'description', 'tags',
  'createdAt', 'modifiedAt', 'lastContactedOn', 'lastActivityAt', 'orders', 'volume',
  'salesVolumeLastYear', 'dealsClosedLastYear', 'agentSplit', 'archived',
]);
const DEAL_FIELDS = new Set([
  'name', 'propertyAddress', 'fileNumber', 'status', 'stage', 'county', 'city', 'state', 'clientName', 'contactName',
  'transactionType', 'ownerId', 'ownerName', 'salesReps', 'source', 'sourceText',
  'amount', 'loanAmount', 'closingDate', 'openDate', 'createdAt', 'lastActivityAt',
]);

export function sortServed(module, key) {
  if (key == null || key === '') return true;
  const name = String(key);
  if (module === 'contacts') return CONTACT_SORTS.has(name) || name.startsWith('cf_');
  if (module === 'deals') return DEAL_SORTS.has(name);
  return false;
}

// True only when every criterion is a field the page read compares the same way as the list on screen.
// An empty list is the ordinary list, which does not use view criteria.
export function criteriaServedExactly(module, criteria) {
  const list = Array.isArray(criteria) ? criteria.filter((c) => c && c.field) : [];
  if (!list.length) return true;
  const known = module === 'contacts' ? CONTACT_FIELDS : module === 'deals' ? DEAL_FIELDS : null;
  if (!known) return false;
  return list.every((c) => known.has(c.field) || (module === 'contacts' && String(c.field).startsWith('cf_')));
}
