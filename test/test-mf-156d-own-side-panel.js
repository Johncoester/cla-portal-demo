/* MF-156d (MF-156 follow-up; Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; John browser check Dec 15 2026):
 * the Scheduling details box on a buyer's or seller's file shows only their own side's section. The other side's heading must not
 * appear at all (it used to show "Not scheduled yet" under it). Agents and staff still see both sides. Fake data only. */
import { schedulingPanelHtml } from '../js/pages/scheduling-panel.js';
import { maskOtherSide } from '../js/data/own-side-only.js';

let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; };
const deal = { id: 'deal-1', schedBuyerDate: '2027-01-12', schedBuyerTime: '10:00', schedBuyerPlace: 'office', schedSellerDate: '2027-01-14', schedSellerTime: '15:30', schedSellerPlace: 'other', schedSellerStreet: '9 Seller Ct' };
const text = (v) => String(v);

const buyer = text(schedulingPanelHtml({ deal: maskOtherSide({ ...deal, myRoles: ['Client-Buyer'] }), staff: false, choices: [], links: [] }));
ok(buyer.includes('data-sched-side="buyer"') && buyer.includes('Buyer side') && !buyer.includes('data-sched-side="seller"') && !buyer.includes('Seller side'), 'buyer: own section only, no Seller side heading');
ok(buyer.includes('data-own-side-only') && buyer.includes('2027-01-12'), 'buyer: own date shown');
ok(!buyer.includes('2027-01-14') && !buyer.includes('9 Seller Ct'), 'buyer: no seller details');

const seller = text(schedulingPanelHtml({ deal: maskOtherSide({ ...deal, myRoles: ['Client-Seller'] }), staff: false, choices: [], links: [] }));
ok(seller.includes('data-sched-side="seller"') && seller.includes('Seller side') && !seller.includes('data-sched-side="buyer"') && !seller.includes('Buyer side'), 'seller: own section only, no Buyer side heading');
ok(!seller.includes('2027-01-12'), 'seller: no buyer details');

const agent = text(schedulingPanelHtml({ deal: maskOtherSide({ ...deal, myRoles: ['Buyer Agent'] }), staff: false, choices: [], links: [] }));
ok(agent.includes('data-sched-side="buyer"') && agent.includes('data-sched-side="seller"') && !agent.includes('data-own-side-only'), 'agent: both sides (unchanged)');
const staff = text(schedulingPanelHtml({ deal, staff: true, choices: [], links: [] }));
ok(staff.includes('data-sched-side="buyer"') && staff.includes('data-sched-side="seller"') && staff.includes('data-settlement-agent-side="buyer"') && staff.includes('data-settlement-agent-side="seller"'), 'staff: both sides with their settlement agent boxes (unchanged)');
const both = text(schedulingPanelHtml({ deal: maskOtherSide({ ...deal, myRoles: ['Client-Buyer', 'Client-Seller'] }), staff: false, choices: [], links: [] }));
ok(both.includes('data-sched-side="buyer"') && both.includes('data-sched-side="seller"'), 'a person on both sides sees both (unchanged)');

console.log('mf-156d own-side scheduling panel passed (' + n + ' checks)');
