/* MF-156 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be).
 * A buyer or seller sees only their own side's scheduling details; the file's agreed closing does not show to them. Fake data only. */
import { readFileSync } from 'node:fs';
import { clientOnlySide, maskOtherSide, ownClosing, timeLabel } from '../js/data/own-side-only.js';
import { scheduleNavLines } from '../js/data/scheduling-details.js';

let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; };
const deal = { id: 'deal-1', closingDate: '2026-11-17', closingTime: '10:00', scheduledClosing: { at: '2026-11-17T10:00', location: 'CLA office' },
  schedBuyerDate: '2027-01-12', schedBuyerTime: '10:00', schedBuyerPlace: 'office', schedBuyerOfficeName: 'Rockville (fake)',
  schedSellerDate: '2027-01-14', schedSellerTime: '15:30', schedSellerPlace: 'other', schedSellerStreet: '9 Seller Ct', schedSellerCity: 'Bethesda',
  buyerSigningDate: '2027-01-12', sellerSigningDate: '2027-01-14', sellerSigningTime: '15:30', sellerManualStreet: '9 Seller Ct',
  settlementAgentName: 'Nora Notary', sellerSettlementAgentName: 'Sam Seller-Notary', sellerSettlementAgentPhone: '301-555-0199' };

ok(clientOnlySide(['Client-Buyer']) === 'buyer' && clientOnlySide(['Client-Seller']) === 'seller', 'one client role: that side');
ok(clientOnlySide(['Client-Buyer', 'Buyer Agent']) === null && clientOnlySide(['Listing Agent']) === null && clientOnlySide([]) === null && clientOnlySide(['Client-Buyer', 'Client-Seller']) === null, 'agents, staff, both sides: unchanged');

const b = maskOtherSide({ ...deal, myRoles: ['Client-Buyer'] });
ok(!Object.keys(b).some((k) => k.startsWith('schedSeller')) && !b.sellerSigningDate && !b.sellerSigningTime && !b.sellerManualStreet, 'buyer: no seller scheduling or signing fields');
ok(!b.sellerSettlementAgentName && !b.sellerSettlementAgentPhone && b.settlementAgentName === 'Nora Notary', "buyer: own settlement agent kept, the seller's removed");
ok(b.scheduledClosing === null && b.closingTime === '' && b.closingDate === '2027-01-12', 'buyer: no agreed closing; the closing date is their own');
ok(JSON.stringify(b.ownClosing) === JSON.stringify({ side: 'buyer', date: '2027-01-12', time: '10:00' }) && b.ownSideOnly === 'buyer', 'buyer: own closing');
ok(scheduleNavLines(b).length === 1 && scheduleNavLines(b)[0].startsWith('Buyer:'), 'Scheduling Details button: buyer line only');

const s = maskOtherSide({ ...deal, myRole: 'Client-Seller' });
ok(!Object.keys(s).some((k) => k.startsWith('schedBuyer')) && !s.buyerSigningDate && !s.settlementAgentName && s.sellerSettlementAgentName === 'Sam Seller-Notary', 'seller: no buyer fields, own agent kept');
ok(s.ownClosing.date === '2027-01-14' && s.ownClosing.time === '15:30' && scheduleNavLines(s).every((l) => l.startsWith('Seller:')), 'seller: own details only');

for (const roles of [['Buyer Agent'], ['Listing Agent'], ['Processor'], ['Client-Buyer', 'Buyer Agent']]) {
  const x = maskOtherSide({ ...deal, myRoles: roles });
  ok(x.scheduledClosing && x.schedSellerDate && x.schedBuyerDate && !x.ownSideOnly, roles.join('+') + ': unchanged');
}
const none = maskOtherSide({ id: 'd', closingDate: '2026-12-01', scheduledClosing: { at: '2026-12-01T09:00' }, myRoles: ['Client-Buyer'] });
ok(none.ownClosing === null && none.scheduledClosing === null && none.closingDate === '2026-12-01', 'nothing scheduled for my side: no agreed time; the order date stays');
ok(ownClosing({ buyerSigningDate: '2027-02-01', buyerSigningTime: '09:30' }, 'buyer').time === '09:30', 'falls back to the side signing date');
ok(timeLabel('15:30') === '3:30 PM' && timeLabel('00:15') === '12:15 AM' && timeLabel('') === '', 'time label');
ok(maskOtherSide(null) === null, 'no deal: nothing to do');

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ad = src('js/data/supabase-adapter.js');
ok((ad.match(/maskOtherSide\(/g) || []).length >= 3, 'hosted: file, list and shell reads are masked');
ok(/function dealView\(u, x\) \{ return maskOtherSide\(dealView0\(u, x\)\); \}/.test(src('js/data/mock-adapter.js')), 'mock: same');
ok(src('js/pages/client-overview.js').includes('data-own-side-closing') && src('js/pages/dealclosing.js').includes('data-own-side-closing'), 'Overview and Closing show Your settlement');
console.log('mf-156 own side scheduling: ' + n + ' checks passed');
