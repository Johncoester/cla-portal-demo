// MF-147 (Matt Landsberg, "Portal Feedback Dec 11", Agent User item 9; John approved Dec 12 2026):
// agents no longer get "Confirm Home Warranty Information"; the buyer/seller task home_warranty stays.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGENT_TASKS, RETIRED_AGENT_TASKS, agentTaskDef } from '../js/data/agent-portal.js';

assert.ok(!AGENT_TASKS.some((t) => t.code === 'agent_home_warranty'), 'new files must not get the agent home warranty task');
assert.ok(RETIRED_AGENT_TASKS.some((t) => t.code === 'agent_home_warranty'));
assert.equal(agentTaskDef('agent_home_warranty').title, 'Confirm Home Warranty Information', 'a done copy still has its title');
assert.deepEqual(AGENT_TASKS.map((t) => t.code), ['agent_client_contacts', 'agent_schedule_settlement']);

const sql = readFileSync(new URL('../supabase/migrations/20261212151000_mf147_retire_agent_home_warranty.sql', import.meta.url), 'utf8');
assert.ok(!/values[\s\S]*'agent_home_warranty', 'Confirm/.test(sql), 'database list no longer has it');
assert.ok(!/'agent_transaction_info', 'Confirm/.test(sql), 'MF-145 stays retired');
assert.match(sql, /update public\.tasks set status = 'cancelled'\s+where template_code = 'agent_home_warranty' and status in/);
assert.ok(!/template_code = 'home_warranty'/.test(sql), 'the buyer/seller home warranty task is not touched');
console.log('MF-147 retire agent home warranty: ok');
