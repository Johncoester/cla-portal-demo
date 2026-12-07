// Who may be picked as the owner of a CRM record. The tick starts off for everyone.
// Sales Person and Sales Team still decide who can see the sales team's records. That is separate.
import { canUseCrm } from './crm.js?v=202612022100';

export const canOwnCrmRecords = (p) => !!p && p.status === 'active' && p.canOwnCrm === true;

// F35 row 415. Deal Owner still uses this list: an active Sales Person, or anyone with the tick.
// A disabled or removed person is never a choice. The tick itself is unchanged.
export const crmDealOwnerOption = (p) => !!p && p.status === 'active' && (p.role === 'Sales Person' || p.canOwnCrm === true);

// JN-CRM-MASS-OWNER (Janine Santos, tracker row 570). Lead, client, and company owners.
// The previous choices stay. Anyone who can open the CRM is added.
// canUseCrm is the shell rule: an admin, or a Processor, Preprocessor, Sales Person, or Sales Team
// whose Role access row for crm is on. The same rule is private.crm_module_user (crm_user and role_can('crm')).
// Who may edit a record they do not own is unchanged. A disabled or removed person is never a choice.
export const crmOwnerOption = (p) => crmDealOwnerOption(p) || (!!p && p.status === 'active' && canUseCrm(p));
