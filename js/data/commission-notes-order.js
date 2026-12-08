/* MF-128 (Matt Landsberg, Dec 6 2026): Notes sits under the commission amounts, before payout.
 * Existing Commission information tasks keep the stored Notes answers (same key). The form
 * applies this order when it is drawn, so no template version or database change is needed. */
export function withCommissionNotesUnderAmounts(fields) {
  const list = Array.isArray(fields) ? fields.slice() : [];
  const notesAt = list.findIndex((f) => f && f.k === 'notes');
  const totalAt = list.findIndex((f) => f && f.k === 'total_commission');
  if (notesAt < 0 || totalAt < 0 || notesAt === totalAt + 1) return list;
  const [notes] = list.splice(notesAt, 1);
  const at = list.findIndex((f) => f && f.k === 'total_commission');
  list.splice(at + 1, 0, notes);
  return list;
}
