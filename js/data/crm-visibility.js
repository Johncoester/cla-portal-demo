/* Who may change a CRM record. Admins and Super admins (isAdmin) may change every
 * record. A Processor or Preprocessor is read-only even when they own the record.
 * Everyone else may change only a record they own. The same rule is enforced
 * in the database. This file only decides what the screen shows. */

import { crmReadOnly } from './crm.js?v=202612022100';

export const CRM_LOCK_NOTE = 'Only the owner or an admin can change this record.';
export const CRM_READONLY_NOTE = 'The Processor has read-only access to the CRM.';

export function canChangeCrmRecord(me, record) {
  if (!me || !record) return false;
  if (crmReadOnly(me)) return false;
  if (me.isAdmin) return true;
  const owner = record.ownerId || record.crmOwnerId || '';
  return !!(owner && me.id && String(owner) === String(me.id));
}

export function splitOwnedRecords(rows, me) {
  const owned = [];
  const skipped = [];
  (rows || []).forEach((r) => { (canChangeCrmRecord(me, r) ? owned : skipped).push(r); });
  return { owned, skipped, skippedCount: skipped.length };
}

export function skippedLine(count) {
  const n = Number(count) || 0;
  if (!n) return '';
  return n === 1
    ? `1 skipped. ${CRM_LOCK_NOTE}`
    : `${n} skipped. ${CRM_LOCK_NOTE}`;
}
