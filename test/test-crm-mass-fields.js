/* Mass update offers every editable field, and Create a task assigns a CRM user. */
import { readFileSync } from 'node:fs';
import { BULK_FIELDS, bulkFieldsFor, fieldPatch } from '../js/data/crm-bulk.js';
import { defaultSettings } from '../js/data/crm-config.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const keys = (module) => (BULK_FIELDS[module] || []).map((f) => f.key);
const spec = (module, key) => (BULK_FIELDS[module] || []).find((f) => f.key === key);

for (const module of ['lead', 'contact', 'account']) {
  ok(keys(module).includes('notes') && keys(module).length > 3, module + ' offers more than the old short list (' + keys(module).length + ')');
}
const orderOwned = ['street', 'city', 'state', 'zip', 'closingDate', 'purchasePrice', 'loanAmount'];
ok(keys('deal').includes('notes') && keys('deal').includes('lenderName') && orderOwned.every((k) => !keys('deal').includes(k)), 'a deal mass update keeps notes and lender name, and leaves the order fields off');
ok(spec('lead', 'closingDate') == null && spec('opportunity', 'expectedClose').type === 'date', 'a closing date stays off a lead, and an expected close is a date');
ok(spec('lead', 'agentSplit').type === 'number' && spec('lead', 'relationshipStatus').type === 'picklist', 'a number and a picklist use their own inputs');
const leadStatus = spec('lead', 'relationshipStatus').options.map((o) => o.value);
const clientStatus = spec('contact', 'relationshipStatus').options.map((o) => o.value);
ok(leadStatus.includes('Hot Prospect') && !leadStatus.includes('Potential/Warm') && !leadStatus.includes('Unresponsive') && !leadStatus.includes('Churn'), 'leads offer only the lead status list');
ok(clientStatus.includes('Potential/Warm') && !clientStatus.includes('Hot Prospect'), 'clients offer only the client status list');
ok(spec('contact', 'relationshipStatus').options.find((o) => o.value === 'Prospecting').label === 'Prospecting', 'a status option shows its label and keeps its value');
ok(spec('account', 'kind').options.includes('brokerage'), 'company type is the existing list');

let threw = '';
try { fieldPatch('lead', 'email', 'ada@example.test'); } catch (e) { threw = e.message; }
ok(/cannot be changed/.test(threw), 'email is not a bulk field');
try { fieldPatch('lead', 'agentSplit', 'nope'); } catch (e) { threw = e.message; }
ok(/number/.test(threw), 'a number field rejects words');
try { fieldPatch('lead', 'relationshipStatus', 'Not a status'); } catch (e) { threw = e.message; }
ok(/list/.test(threw), 'a picklist rejects a value that is not on the list');
ok(fieldPatch('opportunity', 'expectedClose', '2026-12-04').expectedClose === '2026-12-04', 'a date field keeps the date');
try { fieldPatch('deal', 'closingDate', '2026-12-04'); } catch (e) { threw = e.message; }
ok(/cannot be changed/.test(threw), 'a deal closing date is not a bulk field');
ok(fieldPatch('lead', 'notes', 'Called').notes === 'Called', 'notes is still an allowed bulk field');
const retired = defaultSettings();
retired.picklists.leadRelationshipStatus = retired.picklists.leadRelationshipStatus.map((o) => o.value === 'Hot Prospect' ? { ...o, retired: true } : o);
retired.picklists.relationshipStatus = retired.picklists.relationshipStatus.map((o) => o.value === 'Prospecting' ? { ...o, label: 'New Client - 2nd Deal' } : o);
const leadRetired = bulkFieldsFor('lead', retired).find((f) => f.key === 'relationshipStatus').options;
const clientLabel = bulkFieldsFor('contact', retired).find((f) => f.key === 'relationshipStatus').options.find((o) => o.value === 'Prospecting');
ok(!leadRetired.some((o) => o.value === 'Hot Prospect'), 'a retired lead status is not offered');
ok(clientLabel.label === 'New Client - 2nd Deal' && clientLabel.value === 'Prospecting', 'the dialog shows the configured label and sends the stored value');
retired.picklists.roleInCompany = retired.picklists.roleInCompany.map((o) => o.value === 'Team Lead' ? { ...o, retired: true } : o);
retired.picklists.leadSource = retired.picklists.leadSource.map((o) => o.value === 'Warm Call' ? { ...o, label: 'Warm introduction' } : o);
const roles = bulkFieldsFor('lead', retired).find((f) => f.key === 'roleInCompany').options;
const sources = bulkFieldsFor('lead', retired).find((f) => f.key === 'leadSource').options;
ok(!roles.some((o) => o.value === 'Team Lead') && roles.some((o) => o.value === 'Realtor'), 'a retired role is not offered');
ok(sources.find((o) => o.value === 'Warm Call').label === 'Warm introduction' && sources.find((o) => o.value === 'Warm Call').value === 'Warm Call', 'a lead source shows its configured label');
let retiredThrow = '';
try { fieldPatch('lead', 'relationshipStatus', 'Hot Prospect', retired); } catch (e) { retiredThrow = e.message; }
ok(/list/.test(retiredThrow), 'a retired lead status is refused');

const page = readFileSync(new URL('../js/pages/crm-bulk.js', import.meta.url), 'utf8');
ok(page.includes('o.label') && page.includes('value="${value}"'), 'the value box shows the label and sends the stored value');
ok(page.includes('data-bulk-assignee') && page.includes('Assign to') && page.includes('ownerId'), 'Create a task offers a CRM user lookup');
ok(page.includes("entity: 'deal'") && page.includes('ownerId') && !page.includes("Assigned to the file's Processor") && !page.includes("assignedRole: 'Processor'"), 'a deal task asks who to assign and is not forced onto the file processor');
ok(page.includes("type: 'date'") || page.includes('type="date"') && page.includes('inputmode="decimal"'), 'the value box matches the field type');
ok(page.includes('crmMassUpdate'), 'selected rows and matching rows use the one bulk write');

console.log(fail ? fail + ' failed' : 'crm mass fields passed');
if (fail) process.exit(1);
