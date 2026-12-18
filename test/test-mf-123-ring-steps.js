/* MF-123 (Matt Landsberg, Dec 6 2026): the progress ring on the file overview counts the real steps (11, with Seller Info Received),
 * not a fixed 10. Transaction Coordinator view and client view. Fake data only. */
globalThis.location = { hash: '#/deals/d1', search: '', pathname: '/', href: 'http://localhost/' };
const { STAGES } = await import('../js/data/constants.js');
const { renderTcOverview } = await import('../js/pages/tc-overview.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
ok(STAGES.length === 11, 'the stored milestone list still has 11 steps (MF-168 hides one on screen only)');

const mk = (deal) => ({
  async listTasks() { return []; }, async getDeal() { return { participants: [] }; },
  async getMilestones() { return STAGES.map((name, index) => ({ index, name, state: index < deal.stage ? 'done' : index === deal.stage ? 'current' : 'todo', date: '' })); },
  async getEmdAlta() { return {}; }, async getContractInfo() { return {}; },
});
const ringOf = async (deal) => {
  const out = await renderTcOverview({ api: mk(deal), user: { id: 'u-tc', role: 'Transaction Coordinator', firstName: 'Tina', lastName: 'Coordinator' }, refresh() {} }, { id: 'd1', fileNumber: 'MD-26-90001', street: '1 Test St', city: 'Annapolis', state: 'MD', zip: '21401', ...deal });
  const body = String(out.body);
  return { text: (body.match(/data-co-ring="(\d+)"><div><span><b>([^<]+)<\/b>/) || []).slice(1), conic: (body.match(/conic-gradient\(var\(--co-bi\) 0 (\d+)%/) || [])[1] };
};

const first = await ringOf({ stage: 0, status: 'Open' });
// MF-168 (Matt, Dec 16 2026): the wire step is hidden, so the rings count the 10 shown steps. Rule 5: these four ring checks now expect /10.
ok(first.text[1] === '0/10', `a file on the first step reads 0/10 (got ${first.text[1]})`);
const mid = await ringOf({ stage: 4, status: 'Open' });
ok(mid.text[0] === '4' && mid.text[1] === '4/10' && mid.conic === '40', `stage 4 reads 4/10 and fills 40% (got ${mid.text[1]}, ${mid.conic}%)`);
const last = await ringOf({ stage: 10, status: 'Open' });
ok(last.text[1] === '9/10', `Disbursed Funds but not Closed yet reads 9/10 (got ${last.text[1]})`);
const closed = await ringOf({ stage: 10, status: 'Closed' });
ok(closed.text[1] === '10/10' && closed.conic === '100', `a Closed file reads 10/10 and fills the ring (got ${closed.text[1]}, ${closed.conic}%)`);

const { readFileSync } = await import('node:fs');
const src = readFileSync('js/pages/client-overview.js', 'utf8');
ok(!/\/10<\/b>steps done/.test(src) && src.includes('${shownDone}/${total}</b>steps done') && src.includes('const total = vp.total'), 'the client ring also counts out of the shown step count (MF-168: 10)');
const tcSrc = readFileSync('js/pages/tc-overview.js', 'utf8');
ok(!/\/10<\/b>steps done/.test(tcSrc) && !/Math\.min\(9,/.test(tcSrc + src), 'no fixed 10 or 9 is left in either ring');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
