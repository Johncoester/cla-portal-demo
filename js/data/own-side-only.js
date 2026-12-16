/* MF-156 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
 * "For both buyer and seller users, do not show the scheduling details for the opposing sides." Answer: "I think Scheduling Details.
 * Final agreed closing date/time should NOT show on both sides. Each side only sees their own details."
 * A buyer (Client-Buyer) or seller (Client-Seller) on a file gets only their own side's scheduling and signing details. The file-level
 * scheduled closing (the agreed date, time and place) and the file closing time are replaced by their own side's details.
 * Agents and CLA staff are unchanged. Pure helpers. No network. */
import { isClient } from './constants.js?v=202612080470';

const SIDE_SIGN_KEYS = ['SignStatus', 'SignedOn', 'PlaceKind', 'OfficeId', 'SigningDate', 'SigningTime', 'ManualStreet', 'ManualCity', 'ManualState', 'ManualZip'];
const cap = (s) => (s === 'seller' ? 'Seller' : 'Buyer');

// 'buyer' or 'seller' when every role this person holds on the file is that one client role; otherwise null (agents, staff, both sides)
export function clientOnlySide(roles) {
  const list = (roles || []).filter(Boolean);
  if (!list.length || !list.every(isClient)) return null;
  const sides = new Set(list.map((r) => (r === 'Client-Seller' ? 'seller' : 'buyer')));
  return sides.size === 1 ? [...sides][0] : null;
}

export const rolesOfDeal = (d) => (d && Array.isArray(d.myRoles) && d.myRoles.length ? d.myRoles : d && d.myRole ? [d.myRole] : []);

// this side's own settlement details, from the processor's Scheduling Details (sched<Side>*) or the side signing fields
export function ownClosing(d, side) {
  const p = cap(side); const s = side === 'seller' ? 'seller' : 'buyer';
  const date = d['sched' + p + 'Date'] || d[s + 'SigningDate'] || '';
  const time = d['sched' + p + 'Time'] || d[s + 'SigningTime'] || '';
  if (!date && !time) return null;
  return { side: s, date: String(date).slice(0, 10), time: String(time).slice(0, 5) };
}

export function timeLabel(t) {
  const m = /^(\d{2}):(\d{2})/.exec(t || ''); if (!m) return '';
  const h = Number(m[1]); return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function maskOtherSide(d, roles = rolesOfDeal(d)) {
  const side = d ? clientOnlySide(roles) : null;
  if (!side) return d;
  const other = side === 'buyer' ? 'seller' : 'buyer'; const P = cap(other);
  const out = { ...d };
  for (const k of Object.keys(out)) if (k.startsWith('sched' + P)) delete out[k];
  for (const k of SIDE_SIGN_KEYS) delete out[other + k];
  // the other side's settlement agent / notary (buyer side: settlementAgent*, seller side: sellerSettlementAgent*)
  for (const k of Object.keys(out)) if (other === 'seller' ? k.startsWith('sellerSettlementAgent') : /^settlementAgent[A-Z]/.test(k)) delete out[k];
  if (out.scheduling && out.scheduling.buyer && out.scheduling.seller) out.scheduling = { ...out.scheduling, [other]: { side: other } };
  out.scheduledClosing = null;
  out.closingTime = '';
  out.ownClosing = ownClosing(out, side);
  // the file closing date: their own side's date when there is one (otherwise the order's settlement date, which both sides have in the contract)
  if (out.ownClosing && out.ownClosing.date) out.closingDate = out.ownClosing.date;
  out.ownSideOnly = side;
  return out;
}
