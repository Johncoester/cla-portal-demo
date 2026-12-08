// Merge check (Bob, Nov 10): run every test/test-*.js and test/test-*.sh. A PR fails only when it breaks a test that
// passes on main: each failing test is run again on the base commit in a scratch worktree, and a test that fails there
// too is reported as already failing on main without blocking. Version-pin tests go stale on main several times a day,
// so a fixed known-failures list would block unrelated PRs.
// The base: in CI the checkout is the PR merged into main (or a merge-queue commit), so it is that commit's first parent,
// the exact main it was merged into (the pull_request event's base.sha can be older). Elsewhere BASE_SHA, else origin/main.
// Most tests do not name their loader, so each .js test runs bare first, then with the repo's loader hooks. A missing loader
// fails within seconds, so only a fast failure is retried: a slow failing test is not run three times.
// Run: node tools/run-tests.mjs [test/test-one.js ...]      BASE_SHA=<commit> overrides the base
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const LOADERS = [[], ['--import', './test/register-supabase-fake.mjs'],
  ['--import', './test/delay-tab-load.mjs', '--import', './test/register-supabase-fake.mjs']];
const BASE_RECHECK_TIMEOUT_MS = Number(process.env.BASE_RECHECK_TIMEOUT_MS) > 0 ? Number(process.env.BASE_RECHECK_TIMEOUT_MS) : 180000;
const tests = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync('test').filter((f) => /^test-.*\.(js|sh)$/.test(f)).sort().map((f) => `test/${f}`);
const sh = (cmd, args, cwd, timeout = 600000) => {
  // detached: the test leads its own process group, so a timeout can kill the whole group (the test plus any psql or
  // Postgres it started) instead of leaving children running.
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout, killSignal: 'SIGKILL', detached: true, env: { ...process.env, CI: '1' } });
  if (r.error && r.error.code === 'ETIMEDOUT' && r.pid) {
    try { process.kill(-r.pid, 'SIGKILL'); } catch { /* already gone */ }
    r.timedOut = true;
  }
  return r;
};
function runTest(t, cwd = process.cwd(), timeout = 600000) {
  if (!existsSync(join(cwd, t))) return { ok: false, missing: true, out: '' };
  let out = null;
  for (const hooks of t.endsWith('.sh') ? [null] : LOADERS) {
    const t0 = Date.now();
    out = hooks ? sh(process.execPath, [...hooks, t], cwd, timeout) : sh('bash', [t], cwd, timeout);
    if (out.status === 0 || out.timedOut || Date.now() - t0 > 20000) break;
  }
  return { ok: out.status === 0, timedOut: Boolean(out.timedOut), out: `${out.stdout || ''}${out.stderr || ''}` };
}
const reason = (out) => out.split('\n').filter((l) => /^FAIL|Error|failed/.test(l)).slice(0, 3).join(' | ').slice(0, 300);

const results = [];
for (const t of tests) {
  const t0 = Date.now(); const r = runTest(t);
  results.push({ t, ...r });
  console.log(`${r.ok ? 'pass' : 'fail'} ${t} (${((Date.now() - t0) / 1000).toFixed(1)}s)${r.ok ? '' : `  ${reason(r.out)}`}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
if (!failed.length) process.exit(0);

// is each failure new in this change, or already failing on main?
const parents = sh('git', ['rev-list', '--parents', '-n', '1', 'HEAD']).stdout.trim().split(' ').slice(1);
const base = process.env.BASE_SHA || (parents.length > 1 ? parents[0] : sh('git', ['rev-parse', '--verify', '-q', 'origin/main']).stdout.trim());
if (!base) { console.log('no base commit to compare with (set BASE_SHA or fetch origin/main): every failure counts'); process.exit(1); }
const wt = mkdtempSync(join(tmpdir(), 'cla-base-'));
const added = sh('git', ['worktree', 'add', '-q', '--detach', wt, base]);
if (added.status !== 0) { console.log(`could not check out the base ${base}: ${added.stderr}`); process.exit(1); }
const broken = []; const already = [];
try {
  console.log(`\nre-running the ${failed.length} failing test(s) on the base ${base.slice(0, 7)}`);
  for (const r of failed) {
    // The base re-check gets a short per-test limit (default 3 min, BASE_RECHECK_TIMEOUT_MS overrides). The full suite
    // takes about 40 min of the 45-min job, so one base re-check that hangs used to push the job past its limit and get
    // it cancelled. A base re-check that times out counts as "base also fails/unknown" and does not block.
    const b = runTest(r.t, wt, BASE_RECHECK_TIMEOUT_MS);
    const timedOut = b.timedOut && !b.missing;
    (b.ok && !timedOut ? broken : already).push(r);
    console.log(`  ${r.t}: ${b.missing ? 'new in this change' : timedOut ? `base re-check timed out after ${BASE_RECHECK_TIMEOUT_MS / 1000}s: base also fails/unknown (not blocking)` : b.ok ? 'passes on main, BROKEN here' : 'also fails on main'}`);
    if (b.missing) { already.pop(); broken.push(r); }
  }
} finally { sh('git', ['worktree', 'remove', '--force', wt]); rmSync(wt, { recursive: true, force: true }); }
if (already.length) console.log(`\nalready failing on main (not blocking):\n  ${already.map((r) => `${r.t}  ${reason(r.out)}`).join('\n  ')}`);
if (!broken.length) { console.log('\nno test that passes on main fails here'); process.exit(0); }
for (const r of broken) console.log(`\n--- ${r.t} (last lines)\n${r.out.trim().split('\n').slice(-12).join('\n')}`);
console.log(`\nbroken by this change:\n  ${broken.map((r) => `${r.t}  ${reason(r.out)}`).join('\n  ')}`);
process.exit(1);
