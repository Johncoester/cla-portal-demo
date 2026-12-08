/* Which saved-view criteria and column sorts the paged list reads the same way the browser does.
 * A field is not enough: the operator and the field type have to match too.
 * Anything that is not proven equal stays on the full list. */
const TEXT_OPS = new Set(['is', 'isnt', 'contains', 'not_contains', 'starts', 'ends', 'empty', 'not_empty']);
const NUMBER_OPS = new Set(['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'between', 'not_between', 'empty', 'not_empty', 'is', 'isnt']);
const DATE_OPS = new Set(['is', 'isnt', 'before', 'after', 'between', 'not_between', 'empty', 'not_empty']);
const PICK_OPS = new Set(['is', 'isnt', 'empty', 'not_empty']);
const BOOL_OPS = new Set(['is', 'isnt', 'empty', 'not_empty']);
// Custom fields the page compares as text. Phone custom fields compare digits in the browser, so they stay on the full list.
const CF_TEXT = new Set(['text', 'textarea', 'email', 'url']);
const CF_SORT = new Set(['text', 'textarea', 'email', 'url', 'phone']);

export const CONTACT_SORTS = new Set([
  'name', 'companyName', 'relationshipStatus', 'county', 'email', 'ownerName', 'createdAt', 'modifiedAt', 'lastContactedOn',
  'orders', 'volume', 'lastActivityAt', 'roleInCompany', 'mobile', 'leadSource', 'phone', 'city', 'state', 'tags', 'title', 'zip',
]);
export const DEAL_SORTS = new Set([
  'amount', 'loanAmount', 'closingDate', 'openDate', 'createdAt', 'fileNumber', 'status', 'county', 'name', 'city', 'state', 'transactionType', 'stage',
]);

const CONTACT_NUMBER = new Set(['orders', 'volume', 'salesVolumeLastYear', 'dealsClosedLastYear', 'agentSplit']);
const CONTACT_DATE = new Set(['createdAt', 'modifiedAt', 'lastContactedOn', 'lastActivityAt']);
const CONTACT_PICK = new Set(['relationshipStatus', 'leadSource', 'roleInCompany', 'contactType']);
const CONTACT_TEXT = new Set([
  'name', 'firstName', 'lastName', 'email', 'phone', 'mobile', 'company', 'companyName', 'city', 'state', 'zip', 'county', 'title', 'ownerId', 'ownerName', 'notes', 'description', 'tags',
]);
const DEAL_NUMBER = new Set(['amount', 'loanAmount']);
const DEAL_DATE = new Set(['closingDate', 'openDate', 'createdAt', 'lastActivityAt']);
const DEAL_PICK = new Set(['status', 'stage']);
const DEAL_TEXT = new Set([
  'name', 'propertyAddress', 'fileNumber', 'county', 'city', 'state', 'transactionType', 'clientName', 'contactName', 'ownerId', 'ownerName', 'salesReps', 'source', 'sourceText',
]);

function namedOps(module, field) {
  if (module === 'contacts' && field === 'archived') return BOOL_OPS;
  const number = module === 'deals' ? DEAL_NUMBER : CONTACT_NUMBER;
  const date = module === 'deals' ? DEAL_DATE : CONTACT_DATE;
  const pick = module === 'deals' ? DEAL_PICK : CONTACT_PICK;
  const text = module === 'deals' ? DEAL_TEXT : CONTACT_TEXT;
  if (number.has(field)) return NUMBER_OPS;
  if (date.has(field)) return DATE_OPS;
  if (pick.has(field)) return PICK_OPS;
  if (text.has(field)) return TEXT_OPS;
  return null;
}

function opsForField(module, field, type) {
  if (String(field).startsWith('cf_')) return CF_TEXT.has(type) ? TEXT_OPS : null;
  const named = namedOps(module, field);
  if (!named) return null;
  // The list's field type narrows the operators. A user id does not take "contains".
  // A field the page does not read stays off the list even when its type would otherwise match.
  if (type === 'user' || type === 'picklist') return PICK_OPS;
  if (type === 'boolean') return BOOL_OPS;
  if (type === 'number' || type === 'currency' || type === 'percent') return NUMBER_OPS;
  if (type === 'date' || type === 'datetime') return DATE_OPS;
  return named;
}

export function sortServed(module, key, field) {
  if (key == null || key === '') return true;
  const name = String(key);
  if (name.startsWith('cf_')) {
    const type = field && field.type;
    return module === 'contacts' && CF_SORT.has(type);
  }
  if (module === 'contacts') return CONTACT_SORTS.has(name);
  if (module === 'deals') return DEAL_SORTS.has(name);
  return false;
}

// True only when every criterion is a field, operator and type the page read compares the same way as the list.
export function criteriaServedExactly(module, criteria, fields) {
  const list = Array.isArray(criteria) ? criteria.filter((c) => c && c.field) : [];
  if (!list.length) return true;
  if (module !== 'contacts' && module !== 'deals') return false;
  const byKey = new Map((fields || []).map((f) => [f.key, f]));
  return list.every((c) => {
    const known = byKey.get(c.field);
    const type = known && known.type;
    const ops = opsForField(module, c.field, type);
    return !!(ops && ops.has(c.op));
  });
}
