/* MF-123 (Matt Landsberg, Dec 6 2026): the progress ring on the file overview counts the real steps (11, with Seller Info Received),
 * not a fixed 10. Transaction Coordinator view and client view. Fake data only. */
globalThis.location = { hash: '#/deals/d1', search: '', pathname: '/', href: 'http://localhost/' };
const { STAGES } = await import('../js/data/constants.js');
const { renderTcOverview } = await import('../js/pages/tc-overview.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
ok(STAGES.length === 11, 'the milestone bar has 11 steps');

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
ok(first.text[1] === '0/11', `a file on the first step reads 0/11 (got ${first.text[1]})`);
const mid = await ringOf({ stage: 4, status: 'Open' });
ok(mid.text[0] === '4' && mid.text[1] === '4/11' && mid.conic === '36', `stage 4 reads 4/11 and fills 36% (got ${mid.text[1]}, ${mid.conic}%)`);
const last = await ringOf({ stage: 10, status: 'Open' });
ok(last.text[1] === '10/11', `Disbursed Funds but not Closed yet reads 10/11 (got ${last.text[1]})`);
const closed = await ringOf({ stage: 10, status: 'Closed' });
ok(closed.text[1] === '11/11' && closed.conic === '100', `a Closed file reads 11/11 and fills the ring (got ${closed.text[1]}, ${closed.conic}%)`);

const { readFileSync } = await import('node:fs');
const src = readFileSync('js/pages/client-overview.js', 'utf8');
ok(!/\/10<\/b>steps done/.test(src) && src.includes('${done}/${total}</b>steps done') && src.includes('const total = STAGES.length'), 'the client ring also counts out of the real step count');
const tcSrc = readFileSync('js/pages/tc-overview.js', 'utf8');
ok(!/\/10<\/b>steps done/.test(tcSrc) && !/Math\.min\(9,/.test(tcSrc + src), 'no fixed 10 or 9 is left in either ring');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
