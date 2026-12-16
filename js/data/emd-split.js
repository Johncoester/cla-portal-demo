/* NG-1 (Nathaly Guerrero, video 12/16/2026, confirmed by email Dec 16 2026 11:01 AM ET):
 * the earnest money deposit is split into Initial Deposit (the existing deals.emd_amount, so every existing file keeps its value)
 * and Additional Deposit (deals.emd_additional_amount). Wherever a total EMD is used, it is Initial + Additional. */
const num = (v) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

export function emdInitial(d) { return d ? num(d.emdAmount ?? d.emd_amount) : null; }
export function emdAdditional(d) { return d ? num(d.emdAdditionalAmount ?? d.emd_additional_amount) : null; }

// Initial + Additional. Blank when neither is filled in; a blank part counts as 0 when the other is filled in.
export function emdTotal(d) {
  const a = emdInitial(d), b = emdAdditional(d);
  if (a == null && b == null) return null;
  return Math.round(((a || 0) + (b || 0)) * 100) / 100;
}

// the total of two form values already read as numbers (blank = null)
export function emdTotalOf(initial, additional) {
  const a = num(initial), b = num(additional);
  if (a == null && b == null) return null;
  return Math.round(((a || 0) + (b || 0)) * 100) / 100;
}
