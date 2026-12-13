// MF-145 (Matt Landsberg, "Portal Feedback Dec 11", Agent User item 7; John approved Dec 12 2026):
// agents no longer get "Confirm Your Transaction Information"; open copies are cancelled; old done answers still read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGENT_TASKS, RETIRED_AGENT_TASKS, agentTaskDef } from '../js/data/agent-portal.js';

assert.ok(!AGENT_TASKS.some((t) => t.code === 'agent_transaction_info'), 'new files must not get the transaction info task');
assert.ok(AGENT_TASKS.some((t) => t.code === 'agent_home_warranty'), 'agent home warranty stays (MF-147 is separate)');
assert.ok(AGENT_TASKS.some((t) => t.code === 'agent_client_contacts'), 'client contacts stays');
assert.deepEqual(RETIRED_AGENT_TASKS.map((t) => t.code), ['agent_transaction_info']);
assert.equal(agentTaskDef('agent_transaction_info').title, 'Confirm Your Transaction Information', 'a done copy still has its title');

const src = readFileSync(new URL('../js/data/agent-portal.js', import.meta.url), 'utf8');
assert.match(src, /retired\.includes\(t\.templateCode\) && \['todo', 'in_progress', 'blocked'\]\.includes\(t\.status\)\) t\.status = 'cancelled'/, 'open mock copies are cancelled like the database');

const sql = readFileSync(new URL('../supabase/migrations/20261212150000_mf145_retire_agent_transaction_info.sql', import.meta.url), 'utf8');
assert.ok(!/values[\s\S]*'agent_transaction_info', 'Confirm/.test(sql), 'database list no longer has it');
assert.match(sql, /update public\.tasks set status = 'cancelled'\s+where template_code = 'agent_transaction_info' and status in \('todo', 'in_progress', 'blocked'\)/);
assert.match(sql, /'agent_home_warranty'/);
console.log('MF-145 retire transaction info: ok');
