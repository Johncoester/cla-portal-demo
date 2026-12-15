// MF-161 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
// "Before allowing a new file with the same address to be opened, state that a file with this address already exists and confirm a new file
// is to be opened." Matt: the warning shows the existing file number(s).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sameAddressConfirm, duplicateOrders } from '../js/data/order-duplicates.js';
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

assert.deepEqual(sameAddressConfirm([]).ask, false, 'no file at this address: no question');
assert.equal(sameAddressConfirm(null).ask, false);
const one = sameAddressConfirm([{ id: 'd1', fileNumber: 'MD-26-00001', street: '1 Main St', city: 'Annapolis', state: 'MD', zip: '21401', status: 'Open' }]);
assert.equal(one.ask, true); assert.equal(one.title, 'A file with this address already exists');
assert.equal(one.intro, 'There is already a file at this address:');
assert.match(one.lines[0].text, /^MD-26-00001 — Open file at 1 Main St Annapolis, MD 21401$/); assert.equal(one.lines[0].id, 'd1');
const two = sameAddressConfirm([{ id: 'd1', fileNumber: 'MD-26-00001', status: 'Open' }, { id: 'd2', fileNumber: 'MD-26-00002', status: 'Closed' }]);
assert.equal(two.intro, 'There are already 2 files at this address:'); assert.match(two.lines[1].text, /MD-26-00002 — Closed file/);
assert.equal(two.yes, 'Yes, open a new file'); assert.equal(two.no, 'Cancel');
// the rows come from the existing address check (same street, city, state; ZIP when both have one)
const orders = [{ id: 'x', fileNumber: 'DC-26-1', street: '77 Placeholder Street NW', city: 'Washington', state: 'DC', zip: '20001', status: 'Open', buyerIds: [], sellerIds: [] }];
assert.equal(sameAddressConfirm(duplicateOrders({ street: '77 placeholder street nw', city: 'washington', state: 'DC', zip: '20001', orders })).ask, true);
assert.equal(sameAddressConfirm(duplicateOrders({ street: '78 Placeholder Street NW', city: 'Washington', state: 'DC', zip: '20001', orders })).ask, false);

// wiring: Place order and Save as draft (which also opens a file) both ask before createDeal; Cancel stops without an error
const on = src('js/pages/ordernew.js');
const ask = on.indexOf('go = await confirmSameAddress()'); const create = on.indexOf('deal = await api.createDeal(input)');
assert.ok(ask > 0 && create > ask, 'the question comes before the file is created');
assert.match(on, /if \(!go\) return; \}/);
assert.match(on, /data-same-address-yes/);
assert.match(on, /dupLast && dupLast\.key === addrKey\(f\) \? dupLast\.p : checkAddress\(f\)/, 'reuses the review-step check for the same address');
console.log('mf-161 same address confirm passed');
