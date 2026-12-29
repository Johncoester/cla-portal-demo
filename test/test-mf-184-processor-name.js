/* MF-184 (Matt Landsberg, Dec 27 2026): Start a conversation shows the Processor's name to buyers and sellers. Fake data only. */
import { readFileSync } from 'node:fs';
import { processorNameFrom, startConversationTo, portalReplyTo } from '../js/pages/dealmsgs.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const team = [{ profileId: 'p1', firstName: 'Cara', lastName: 'Fake', teamRole: 'processor' }, { profileId: 'p2', firstName: 'Elle', lastName: 'Fake', teamRole: 'preprocessor' }];
for (const myRole of ['Client-Buyer', 'Client-Seller']) {
  const d = { id: 'd1', myRole, processorId: 'p1', processorName: '' };
  ok(startConversationTo(d).mode === 'processor' && processorNameFrom(d, team) === 'Cara Fake', myRole + ': the Processor name comes from the CLA team');
  ok(processorNameFrom(d, []) === '' && processorNameFrom(d, null) === '', myRole + ': no team read keeps the fallback');
  ok(processorNameFrom({ ...d, processorId: 'p9' }, team) === '', myRole + ': another person is never shown');
  ok(processorNameFrom({ ...d, processorId: null }, team) === '' && startConversationTo({ ...d, processorId: null }).fileInbox, myRole + ': no Processor still goes to the CLA Title inbox');
}
for (const myRole of ['Buyer Agent', 'Listing Agent', 'Processor', 'Preprocessor', 'Transaction Coordinator', 'Sales Person', 'Admin']) ok(startConversationTo({ myRole, processorId: 'p1' }).mode === 'picker', myRole + ': keeps the recipient picker');
ok(portalReplyTo({ fromEmail: 'x@example.test' }, [{ id: 'p1', firstName: 'Cara', lastName: 'Fake' }], { processorId: 'p1' }).name === 'Cara Fake', 'the Reply window names the Processor too');
const src = readFileSync(new URL('../js/pages/dealmsgs.js', import.meta.url), 'utf8');
const i = src.indexOf('processorNameFrom(deal, teamRead)');
ok(i > src.indexOf("$('#newthread', root)") && i < src.indexOf('const processorTo'), 'the name is filled when the window opens, before To is drawn');
ok(src.includes('if (!known && teamRead) team = teamRead;'), 'the Preprocessor line reuses the same read');
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
