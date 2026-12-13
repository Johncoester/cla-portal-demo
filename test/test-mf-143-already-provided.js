// MF-143 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 5): "Already provided" at the top of Confirm client contact info completes the task.
import { readFileSync } from 'node:fs';
import { validateAgentAnswers } from '../js/data/agent-portal.js';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const clients = [{ participantId: 'p1', name: 'Ben Buyer' }];
const out = validateAgentAnswers('agent_client_contacts', { alreadyProvided: 'true', clients: [{ participantId: 'p1' }] }, { clients });
ok(out.alreadyProvided === true && out.clients.length === 1 && out.clients[0].participantId === 'p1' && !out.clients[0].represent, 'ticked: completes with no client answers (rows kept for Modify)');
let threw = null; try { validateAgentAnswers('agent_client_contacts', { clients: [{ participantId: 'p1' }] }, { clients }); } catch (e) { threw = e; }
ok(threw && (threw.fieldErrors || []).some((f) => f.k === 'clients.0.represent'), 'unticked: each client must still be answered');
threw = null; try { validateAgentAnswers('agent_home_warranty', { alreadyProvided: true }, {}); } catch (e) { threw = e; }
ok(!!threw, 'the box does not skip other agent tasks');
const page = readFileSync(new URL('../js/pages/dealagenttask.js', import.meta.url), 'utf8');
const form = page.slice(page.indexOf('function editForm'));
const branch = form.slice(form.indexOf("if (t.code === 'agent_client_contacts')"), form.indexOf("if (t.code === 'agent_transaction_info')"));
ok(branch.indexOf('name="alreadyProvided"') > 0 && branch.indexOf('name="alreadyProvided"') < branch.indexOf('Do you represent'), 'the Already provided box is at the top of the form');
ok(branch.includes('data-ap-rest') && page.includes("if (ap && rest) rest.hidden = ap.checked;"), 'ticking it hides the client questions');
ok(page.includes('delete out.alreadyProvided;'), 'unticking on Modify really clears it');
ok(page.includes("row('Client contact information', 'Already provided')"), 'View Submission says Already provided');
const sql = readFileSync(new URL('../supabase/migrations/20261212140000_mf143_agent_contacts_already_provided.sql', import.meta.url), 'utf8');
ok(sql.includes("if p_code = 'agent_client_contacts' and coalesce(a->>'alreadyProvided', '') in ('true', 'yes') then return; end if;"), 'the database check accepts it the same way');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
