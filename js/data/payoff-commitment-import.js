/* FF-127 (Francis, Dec 15 2026 3:02 PM ET; confirmed 3:59 PM ET, Gmail 1a27b4c94f1deed0 / 1a27b80ab8c2ed9a): Payoffs > Recording Info > "Import From Commitment".
 * The button reads the file's Deed of Trust requirements from the title commitment (Schedule B-I, template dot_release) and fills the Recording Info boxes
 * of the open payoff tab. Pure functions only: the page does the reading and the filling. FAKE DATA in tests.
 *  - 0 Deeds of Trust: a plain message.   1: fill it.   More than 1: a dropdown labeled "original mortgagee - $amount"; fill when one is picked.
 *  - Fills ONLY boxes that are blank. A typed value is never overwritten. Cert of Title # and Doc # are not on the requirement, so they are left alone.
 *  - Values are cut to the 60-character limit of a Recording Info box. The user presses Save payoff to keep them. */

export const NO_DOT_MESSAGE = 'No Deed of Trust requirement on this title commitment yet.';
export const REC_MAX = 60;
/* requirement field -> Recording Info key (the box is named rec_<key>) */
export const DOT_TO_RECORDING = [['dotLender', 'originalMortgagee'], ['dotTrustee', 'originalTrustee'], ['dotAmount', 'originalAmount'], ['dotDate', 'dotDate'],
  ['dotRecordedDate', 'dateRecorded'], ['dotInstrumentNumber', 'instrument'], ['dotBook', 'book'], ['dotPage', 'page']];

const s = (v) => (v == null ? '' : String(v)).trim();
const has = (v) => v != null && s(v) !== '';
const usd = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* the label of one Deed of Trust in the dropdown: "<original mortgagee> — $<amount>" */
export function dotLabel(d) {
  const who = s(d && d.dotLender) || 'Lender not entered';
  const amt = d && has(d.dotAmount) && Number.isFinite(Number(d.dotAmount)) ? usd(d.dotAmount) : 'amount not entered';
  return who + ' \u2014 ' + amt;
}

/* the dropdown choices, in the order of the commitment. Two with the same label get "(Deed of Trust 2)" so they can be told apart. */
export function dotChoices(items) {
  const list = (items || []).filter(Boolean);
  const labels = list.map(dotLabel);
  return list.map((d, i) => ({ id: d.id, label: labels.filter((l) => l === labels[i]).length > 1 ? labels[i] + ' (Deed of Trust ' + (i + 1) + ')' : labels[i], dot: d }));
}

/* what to put in the Recording Info boxes: { key: value } for every box that is blank now and has a value on the requirement.
 * current: { key: whatIsTypedNow }. The amount is a number (the page shows it as money); text is trimmed and cut to 60 characters. */
export function recordingFill(dot, current) {
  const out = {}; const cur = current || {};
  for (const [from, key] of DOT_TO_RECORDING) {
    if (!has(dot && dot[from]) || has(cur[key])) continue;
    out[key] = key === 'originalAmount' ? (Number.isFinite(Number(dot[from])) ? Number(dot[from]) : null) : s(dot[from]).slice(0, REC_MAX);
    if (out[key] == null) delete out[key];
  }
  return out;
}

/* the plain sentence shown after a fill */
export function fillMessage(filled, skipped, label) {
  const n = filled; const k = skipped;
  if (!n && !k) return 'That Deed of Trust has no recording details to import.';
  if (!n) return 'Nothing was filled: the Recording Info boxes that match already have a value. Clear a box to import into it.';
  return 'Filled ' + n + ' box' + (n === 1 ? '' : 'es') + ' from ' + label + (k ? '; ' + k + ' already had a value and was left as typed' : '') + '. Press Save payoff to keep it.';
}

/* how many boxes the requirement could fill, and how many of those were already typed (for the message) */
export function skippedCount(dot, current) {
  const cur = current || {}; return DOT_TO_RECORDING.filter(([from, key]) => has(dot && dot[from]) && has(cur[key])).length;
}

/* normalise a requirement row from either adapter to the camelCase shape above */
export function dotFromRow(r) {
  const x = r || {}; const pick = (a, b) => (x[a] !== undefined ? x[a] : x[b]);
  return { id: x.id, position: x.position, status: x.status,
    dotLender: pick('dotLender', 'dot_lender'), dotTrustee: pick('dotTrustee', 'dot_trustee'), dotAmount: pick('dotAmount', 'dot_amount'), dotDate: pick('dotDate', 'dot_date'),
    dotRecordedDate: pick('dotRecordedDate', 'dot_recorded_date'), dotInstrumentNumber: pick('dotInstrumentNumber', 'dot_instrument_number'), dotBook: pick('dotBook', 'dot_book'), dotPage: pick('dotPage', 'dot_page') };
}
