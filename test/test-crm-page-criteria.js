/* Saved-view criteria and column sorts. The page read is used only when it matches the list.
 * Every field and operator is either served exactly or kept on the full list. No network. */
import { viewModuleFields } from '../js/data/crm-views.js';
import { opsFor } from '../js/data/crm-analytics.js';
import { criteriaServedExactly, sortServed } from '../js/data/crm-page-criteria.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const SERVED = {
  contacts: ['firstName', 'createdAt', 'relationshipStatus', 'phone', 'lastActivityAt', 'orders'],
  deals: ['stage', 'loanAmount', 'transactionType', 'lastActivityAt', 'propertyAddress', 'sourceText'],
};
const HELD = {
  contacts: ['createdBy', 'modifiedBy', 'lastActivityBy'],
  deals: ['createdBy', 'lastActivityBy', 'lenderName', 'modifiedAt'],
};

for (const module of ['contacts', 'deals']) {
  const fields = viewModuleFields(module, { customFields: [], picklists: {} });
  ok(fields.length > 5, module + ' has view fields (' + fields.length + ')');
  for (const field of fields) {
    for (const [op] of opsFor(field.type)) {
      const on = criteriaServedExactly(module, [{ field: field.key, op, value: op === 'empty' ? '' : '1' }]);
      const allowed = field.key.startsWith('cf_') && module === 'contacts';
      if (SERVED[module].includes(field.key) || allowed) ok(on, module + ' ' + field.key + ' ' + op + ' stays on the server');
      else if (HELD[module].includes(field.key)) ok(!on, module + ' ' + field.key + ' ' + op + ' stays on the full list');
      else ok(on === criteriaServedExactly(module, [{ field: field.key, op, value: 'a|b' }]), module + ' ' + field.key + ' ' + op + ' does not change its mind for a multi-value');
    }
  }
}

ok(criteriaServedExactly('contacts', []), 'an ordinary client list has no view criteria');
ok(!criteriaServedExactly('deals', [{ field: 'lenderName', op: 'contains', value: 'Bank' }]), 'a lender criterion is not sent to the deal page');
ok(criteriaServedExactly('deals', [{ field: 'loanAmount', op: 'gt', value: '300000' }, { field: 'stage', op: 'is', value: 'Opened' }]), 'loan amount and stage are served together');
ok(!criteriaServedExactly('deals', [{ field: 'stage', op: 'is', value: 'Opened' }, { field: 'lenderName', op: 'is', value: 'Bank' }]), 'one unsupported criterion keeps the whole view on the full list');
ok(sortServed('contacts', 'roleInCompany') && sortServed('contacts', 'cf_color', { type: 'text' }) && !sortServed('contacts', 'cf_amount', { type: 'currency' }) && !sortServed('contacts', 'cf_color') && !sortServed('deals', 'lenderName') && !sortServed('deals', 'clientName'), 'unsupported header sorts are not offered on the paged list');
ok(!criteriaServedExactly('contacts', [{ field: 'cf_amt', op: 'gt', value: '1' }], [{ key: 'cf_amt', type: 'currency' }]), 'a number custom field is not compared as text');
ok(criteriaServedExactly('contacts', [{ field: 'cf_note', op: 'contains', value: 'a' }], [{ key: 'cf_note', type: 'text' }]), 'a text custom field uses the text operators');
ok(!criteriaServedExactly('contacts', [{ field: 'cf_note', op: 'gt', value: '1' }], [{ key: 'cf_note', type: 'text' }]), 'a text custom field does not take a number operator');
ok(sortServed('deals', 'stage') && sortServed('deals', 'state') && sortServed('deals', 'closingDate'), 'the deal sorts the page can order are offered');

console.log(fail ? fail + ' failed' : 'crm page criteria passed');
if (fail) process.exit(1);
