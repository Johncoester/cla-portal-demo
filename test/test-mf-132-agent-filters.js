/* MF-132 (Matt Landsberg, Dec 6 2026): agents should not see the Type (Purchase/Refinance) or Closing to filters on Open Orders.
 * Staff, clients, and a coordinator keep those filters. Closing from stays for everyone. Fake data only. */
globalThis.location = { hash: '#/orders?s=Open', search: '', pathname: '/', href: 'http://localhost/' };
const { render } = await import('../js/pages/orders.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const api = { async listDeals() { return []; }, async listMyTasks() { return []; } };
const bodyOf = async (role) => String((await render({ api, user: { id: 'u-x', role, firstName: 'Test', lastName: 'User' } })).body);
const hasType = (html) => /<label>Type<select name="txType">/.test(html);
const hasClosingTo = (html) => /<label>Closing to<input type="date" name="closingTo">/.test(html);
const hasClosingFrom = (html) => /<label>Closing from<input type="date" name="closingFrom">/.test(html);

for (const role of ['Buyer Agent', 'Listing Agent']) {
  const html = await bodyOf(role);
  ok(!hasType(html) && !hasClosingTo(html) && hasClosingFrom(html), `${role}: no Type or Closing to filter; Closing from stays`);
}
for (const role of ['Processor', 'Super Admin', 'Client-Buyer', 'Client-Seller', 'Outside user', 'Sales Person']) {
  const html = await bodyOf(role);
  ok(hasType(html) && hasClosingTo(html) && hasClosingFrom(html), `${role}: still has Type, Closing to, and Closing from`);
}

// A real agent signs in as 'Outside user'; the agent role is on their files (fileRoles). This is what the E2E agents on TEST look like.
const bodyFor = async (user) => String((await render({ api, user: { id: 'u-x', firstName: 'Test', lastName: 'User', ...user } })).body);
for (const fileRoles of [['Buyer Agent'], ['Listing Agent'], ['Client-Buyer', 'Buyer Agent']]) {
  const html = await bodyFor({ role: 'Outside user', fileRoles });
  ok(!hasType(html) && !hasClosingTo(html) && hasClosingFrom(html), `Outside user with file roles ${fileRoles.join(' + ')}: no Type or Closing to filter; Closing from stays`);
}
for (const fileRoles of [['Client-Buyer'], ['Client-Seller'], []]) {
  const html = await bodyFor({ role: 'Outside user', fileRoles });
  ok(hasType(html) && hasClosingTo(html) && hasClosingFrom(html), `Outside user with file roles [${fileRoles.join(' + ')}]: still has Type, Closing to, and Closing from`);
}
for (const role of ['Transaction Coordinator', 'Sales Team']) {
  const html = await bodyFor({ role, fileRoles: ['Buyer Agent'] });
  ok(hasType(html) && hasClosingTo(html), `${role}: file roles never hide the filters for staff`);
}

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
