/* FF-135 (tracker row 693). Francis Santos, Dec 18 2026 (Gmail 1a28a389e0135abc; confirmed 1a28a7562f93a4d0):
 * Processor-sent file emails and in-portal message replies show in the top-right Notifications bell for the Buyer, Seller,
 * Buyer Agent and Listing Agent, and clicking the notification opens that conversation in Messages.
 * Runs the real migration on a disposable local Postgres (never TEST or production) with fake people and files, and checks
 * the portal code that opens and clears those notifications. No playwright. */
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gmailThreadId } from '../js/data/gmail-in-messages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
let fail = 0;
// notifHref lives in js/app.js (the shell); read it from the source so this test needs no browser.
const notifHref = new Function(appSrc.slice(appSrc.indexOf('function notifHref(link)'), appSrc.indexOf('function fillNotifList(dd, list)')) + '; return notifHref;')();
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const DEAL = '40000000-0000-0000-0000-000000000001';
const TH = '50000000-0000-0000-0000-000000000001';
ok(notifHref('#/deals/' + DEAL + '/messages/' + TH) === '#/deals/' + DEAL + '/inbox/' + TH, 'an older message notification link (/messages/) opens the conversation in Messages (/inbox/)');
ok(notifHref('#/deals/' + DEAL + '/inbox/' + TH) === '#/deals/' + DEAL + '/inbox/' + TH, 'a new message notification link is unchanged');
ok(notifHref('#/deals/' + DEAL + '/tasks/' + TH) === '#/deals/' + DEAL + '/tasks/' + TH, 'a task notification link is unchanged');
ok(notifHref('') === '#/dashboard' && notifHref(null) === '#/dashboard', 'a notification with no link still opens the dashboard');
const app = readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
ok(app.includes('href="' + '$' + '{notifHref(n.link)}" data-nid'), 'the bell list uses the rewritten link');
const msgs = readFileSync(path.join(ROOT, 'js/pages/dealmsgs.js'), 'utf8');
ok(/api\.markEmailThreadNotificationsRead\(deal\.id, t\.id\)/.test(msgs), 'opening an email conversation in Messages clears its bell notifications');
const gmail = readFileSync(path.join(ROOT, 'js/data/supabase-gmail.js'), 'utf8');
const mk = gmail.slice(gmail.indexOf('async markEmailThreadNotificationsRead(dealId, threadId)'), gmail.indexOf('// Kept for older callers'));
ok(mk.includes(".eq('profile_id', id)") && mk.includes(".eq('link', '#/deals/' + dealId + '/inbox/' + threadId)"), 'clearing matches this person\'s rows by exact link (no LIKE wildcard on % escapes)');

const bins = ['/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/17/bin'];
const BIN = process.env.PG_BIN || bins.find((b) => { try { readFileSync(path.join(b, 'initdb')); return true; } catch (e) { return false; } });
const DATA = mkdtempSync(path.join(tmpdir(), 'cla-ff135-'));
const PORT = String(56000 + Math.floor(Math.random() * 4000));
const env = { ...process.env, PGHOST: DATA, PGPORT: PORT, PGUSER: 'postgres', PGDATABASE: 'postgres' };
const run = (cmd, args, input) => spawnSync(cmd, args, { env, encoding: 'utf8', input });
const psqlIn = (sql) => { const r = run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1'], sql); if (r.status !== 0) throw new Error(r.stderr); };
const val = (sql) => { const r = run('psql', ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], sql); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim().split('\n').filter((l) => l !== 'SET').pop() || ''; };
const as = (uid, sql) => { const r = run('psql', ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], "set app.uid = '" + uid + "'; " + sql); return r.status === 0 ? (r.stdout.trim().split('\n').filter((l) => l !== 'SET').pop() || '') : 'ERR:' + ((r.stderr.match(/ERROR:\s+(.*)/) || [])[1] || ''); };
const file = (f) => { const r = run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', path.join(ROOT, f)]); if (r.status !== 0) throw new Error(f + ': ' + r.stderr); };
const MIG = 'supabase/migrations/20261218160000_ff135_file_email_bell_notifications.sql';
const RB = 'supabase/rollbacks/20261218160000_ff135_file_email_bell_notifications.sql';
const id = (p, n) => p + '-0000-0000-0000-' + String(n).padStart(12, '0');
const PRO = id('10000000', 1), PRE = id('10000000', 2), PRO2 = id('10000000', 3);
const BUY = id('20000000', 1), SEL = id('20000000', 2), BAG = id('20000000', 3), LAG = id('20000000', 4);
const TC = id('20000000', 5), OUT = id('20000000', 6), OFF = id('20000000', 7), DEMO = id('20000000', 8), OTHERBUY = id('20000000', 9);
const D1 = id('40000000', 1), D2 = id('40000000', 2);
const BOX = 'processor01@example.test';
let started = false;
try {
  if (!BIN) throw new Error('no local Postgres binaries found');
  let r = run(path.join(BIN, 'initdb'), ['-D', path.join(DATA, 'db'), '--username=postgres', '--auth=trust', '--no-instructions']);
  if (r.status !== 0) throw new Error('initdb: ' + r.stderr);
  r = run(path.join(BIN, 'pg_ctl'), ['-D', path.join(DATA, 'db'), '-o', '-p ' + PORT + ' -k ' + DATA + " -c listen_addresses=''", '-l', path.join(DATA, 'server.log'), '-w', 'start']);
  if (r.status !== 0) throw new Error('pg_ctl: ' + r.stderr);
  started = true;
  psqlIn(`
    create schema private; create schema extensions; create schema auth;
    create role authenticated nologin; create role anon nologin;
    grant usage on schema public, private, extensions, auth to authenticated, anon;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table public.profiles (id uuid primary key, email text not null default '', first_name text not null default '', last_name text not null default '', role text not null, status text not null default 'active', is_admin boolean not null default false, is_demo boolean not null default false);
    create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, first_name text, last_name text, email text);
    create table public.deals (id uuid primary key, file_number text not null default '', processor_id uuid, preprocessor_user_id uuid, is_demo boolean not null default false);
    create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
    create table public.agent_tc_links (agent_contact_id uuid, tc_contact_id uuid);
    create table public.threads (id uuid primary key default gen_random_uuid(), deal_id uuid not null, subject text not null default 'New conversation', created_by uuid not null, created_at timestamptz not null default now());
    create table public.thread_participants (thread_id uuid not null, profile_id uuid not null, last_read_at timestamptz, primary key (thread_id, profile_id));
    create table public.messages (id uuid primary key default gen_random_uuid(), thread_id uuid not null, author_id uuid not null, body text not null, created_at timestamptz not null default now());
    create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid not null, kind text not null, deal_id uuid, title text not null, link text not null default '', created_at timestamptz not null default now(), read_at timestamptz);
    create table public.deal_emails (id uuid primary key default gen_random_uuid(), deal_id uuid not null, mailbox_profile_id uuid, mailbox_email text not null, direction text not null, gmail_message_id text not null, gmail_thread_id text not null, from_email text not null default '', from_name text not null default '', to_emails text[] not null default '{}', cc_emails text[] not null default '{}', bcc_emails text[] not null default '{}', subject text not null default '', sent_at timestamptz not null default now(), sent_by uuid);
    alter table public.notifications enable row level security;
    create policy notifications_select on public.notifications for select to authenticated using (profile_id = auth.uid());
    grant select on public.notifications to authenticated;
  `);
  const helpers = readFileSync(path.join(ROOT, 'test/sql/mf-111/test-helpers.sql'), 'utf8');
  const pick = (name) => { const i = helpers.indexOf('CREATE OR REPLACE FUNCTION private.' + name + '('); if (i < 0) throw new Error('missing ' + name); const j = helpers.indexOf('$function$;', i); return helpers.slice(i, j + '$function$;'.length); };
  psqlIn(["create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;", pick('linked_agent_roles'), pick('outside_roles'), pick('notify'), pick('trg_message'),
    'create trigger messages_notify after insert on public.messages for each row execute function private.trg_message();'].join('\n'));
  psqlIn(`
    insert into public.profiles (id, email, first_name, last_name, role) values
      ('${PRO}', '${BOX}', 'Test', 'Processor01', 'Processor'), ('${PRE}', 'pre@example.test', 'Pru', 'Pre', 'Preprocessor'), ('${PRO2}', 'p2@example.test', 'Pia', 'Processor', 'Processor'),
      ('${BUY}', 'buyer@example.test', 'Ben', 'Buyer', 'Outside user'), ('${SEL}', 'clatestportal+sellerdiane@example.test', 'Diane', 'Seller', 'Outside user'),
      ('${BAG}', 'bagent@example.test', 'Bea', 'BuyerAgent', 'Outside user'), ('${LAG}', 'sellerdiane-agent@example.test', 'eXp', 'Realty', 'Outside user'),
      ('${TC}', 'tc@example.test', 'Tara', 'TC', 'Outside user'), ('${OUT}', 'outsider@example.test', 'Ola', 'Outsider', 'Outside user'),
      ('${OFF}', 'off@example.test', 'Oscar', 'Off', 'Outside user'), ('${OTHERBUY}', 'otherbuyer@example.test', 'Otis', 'Other', 'Outside user');
    insert into public.profiles (id, email, first_name, last_name, role, is_demo) values ('${DEMO}', 'demo@example.test', 'Dee', 'Demo', 'Outside user', true);
    update public.profiles set status = 'disabled' where id = '${OFF}';
    insert into public.contacts (profile_id, email) select id, email from public.profiles where role = 'Outside user';
    insert into public.deals (id, file_number, processor_id, preprocessor_user_id) values ('${D1}', 'VA-26-97492', '${PRO}', '${PRE}'), ('${D2}', 'VA-26-97493', '${PRO}', null);
    insert into public.deal_participants (deal_id, contact_id, role)
      select '${D1}', c.id, x.role from (values ('${BUY}','Client-Buyer'),('${SEL}','Client-Seller'),('${BAG}','Buyer Agent'),('${LAG}','Listing Agent'),('${TC}','Listing Agent TC'),('${OFF}','Client-Seller'),('${DEMO}','Client-Buyer')) x(pid, role)
      join public.contacts c on c.profile_id = x.pid::uuid;
    insert into public.deal_participants (deal_id, contact_id, role) select '${D2}', c.id, 'Client-Buyer' from public.contacts c where c.profile_id = '${OTHERBUY}';
  `);
  const unread = (who) => Number(val("select count(*) from public.notifications where profile_id = '" + who + "' and read_at is null"));
  const links = (who) => val("select coalesce(string_agg(link, ' '), '') from public.notifications where profile_id = '" + who + "' and read_at is null");
  let seq = 0;
  const email = ({ deal = D1, dir = 'out', thread = 'gt-1', from = BOX, to = [], cc = [], bcc = [], subject = 'Introduction for VA 26-97492', sentBy = PRO } = {}) => {
    seq++;
    const arr = (a) => "'{" + a.map((x) => '"' + x + '"').join(',') + "}'";
    psqlIn("insert into public.deal_emails (deal_id, mailbox_profile_id, mailbox_email, direction, gmail_message_id, gmail_thread_id, from_email, to_emails, cc_emails, bcc_emails, subject, sent_by) values ('"
      + deal + "', '" + PRO + "', '" + BOX + "', '" + dir + "', 'gm-" + seq + "', '" + thread + "', '" + from + "', " + arr(to) + ", " + arr(cc) + ", " + arr(bcc) + ", '" + subject + "', " + (sentBy ? "'" + sentBy + "'" : 'null') + ")");
  };
  const mailLink = (thread) => '#/deals/' + D1 + '/inbox/' + gmailThreadId({ mailboxEmail: BOX, gmailThreadId: thread });

  email({ to: ['buyer@example.test', 'clatestportal+sellerdiane@example.test'], thread: 'gt-before' });
  ok(unread(BUY) === 0 && unread(SEL) === 0, 'before FF-135: a Processor email leaves the buyer and seller bell at 0 (the reported bug)');
  const before = val("select md5(prosrc) from pg_proc where oid = 'private.trg_message()'::regprocedure");
  file(MIG);
  ok(val("select count(*) from pg_trigger where tgname = 'ff135_deal_email_bell'") === '1', 'migration adds the file-email bell trigger');
  file(MIG);
  ok(val("select count(*) from pg_trigger where tgname = 'ff135_deal_email_bell'") === '1', 'migration is safe to run twice');
  for (const s of ['processor01@example.test|18f3abc', 'a b|c%d+e#f?g&h=i/j', "tilde~star*quote'(p)!x.y-z_0", 'ünï|日本'])
    ok(val("select private.ff135_uri_encode('" + s.replace(/'/g, "''") + "')") === encodeURIComponent(s), 'email conversation id encoding matches encodeURIComponent for ' + s);

  email({ to: ['buyer@example.test', 'clatestportal+sellerdiane@example.test'], thread: 'gt-intro' });
  ok(unread(BUY) === 1, 'Processor email to the buyer: buyer bell shows 1');
  ok(unread(SEL) === 1, 'Processor email to the seller: seller bell shows 1');
  ok(links(BUY) === mailLink('gt-intro'), 'buyer notification opens that email conversation in Messages: ' + links(BUY));
  ok(val("select title from public.notifications where profile_id = '" + BUY + "' and link = '" + mailLink('gt-intro') + "'") === 'New email: Introduction for VA 26-97492', 'notification title names the email subject');
  ok(unread(PRO) === 0, 'the Processor who sent it gets no self-notification');
  ok(unread(BAG) === 0 && unread(LAG) === 0, 'agents who were not on the email get nothing (they cannot read it)');
  email({ to: ['buyer@example.test'], thread: 'gt-intro', subject: 'Following up' });
  ok(unread(BUY) === 1, 'a second email in the same conversation while the first is unread adds no duplicate');
  psqlIn("update public.notifications set read_at = now() where profile_id = '" + BUY + "'");
  email({ to: ['buyer@example.test'], thread: 'gt-intro', subject: 'One more' });
  ok(unread(BUY) === 1, 'after the buyer read it, a new email in that conversation notifies again');

  email({ to: ['lender@example.test'], cc: ['  BAgent@Example.Test '], bcc: ['sellerdiane-agent@example.test'], thread: 'gt-agents' });
  ok(links(BAG) === mailLink('gt-agents'), 'buyer agent on Cc gets a bell notification for that email conversation');
  ok(links(LAG) === mailLink('gt-agents'), 'listing agent on Bcc gets a bell notification for that email conversation');
  ok(unread(SEL) === 1, 'seller not on that email gets nothing new');
  email({ to: ['tc@example.test'], thread: 'gt-tc' });
  ok(links(TC) === mailLink('gt-tc'), 'listing agent TC on the email gets a bell notification');

  email({ to: ['outsider@example.test', 'otherbuyer@example.test', 'off@example.test', 'demo@example.test', 'pre@example.test', 'p2@example.test'], thread: 'gt-leak' });
  ok(unread(OUT) === 0, 'an outside login not on the file gets nothing');
  ok(unread(OTHERBUY) === 0, 'a buyer on another file gets nothing');
  ok(unread(OFF) === 0, 'a disabled login gets nothing');
  ok(unread(DEMO) === 0, 'a demo login gets nothing on a real file');
  ok(unread(PRE) === 0 && unread(PRO2) === 0, 'CLA staff on the email get no new outside-party notification');

  const lagBefore = unread(LAG);
  email({ dir: 'in', from: 'buyer@example.test', to: [BOX], cc: ['sellerdiane-agent@example.test'], thread: 'gt-reply', sentBy: null });
  ok(unread(LAG) === lagBefore + 1 && links(LAG).includes(mailLink('gt-reply')), 'incoming email cc listing agent: listing agent notified');
  ok(!links(BUY).includes(mailLink('gt-reply')), 'incoming email: the buyer who wrote it gets no self-notification');
  ok(unread(PRO) === 0, 'incoming email: the Processor gets no outside-party notification from this trigger (staff alerts unchanged)');

  const T1 = id('50000000', 1);
  psqlIn("insert into public.threads (id, deal_id, subject, created_by) values ('" + T1 + "', '" + D1 + "', 'Question about closing', '" + BUY + "'); insert into public.thread_participants (thread_id, profile_id) values ('" + T1 + "', '" + BUY + "'), ('" + T1 + "', '" + PRO + "'), ('" + T1 + "', '" + PRE + "');");
  const selBefore = unread(SEL);
  ok(!String(as(PRO, "insert into public.messages (thread_id, author_id, body) values ('" + T1 + "', '" + PRO + "', 'Hello Ben')")).startsWith('ERR'), 'Processor reply saved');
  ok(links(BUY).includes('#/deals/' + D1 + '/inbox/' + T1), 'Processor reply in an in-portal conversation: buyer bell notification links to that conversation in Messages');
  ok(unread(SEL) === selBefore, 'seller not in that conversation gets no notification');
  ok(!links(PRO).includes('#/deals/' + D1 + '/inbox/' + T1), 'Processor reply: no self-notification');
  ok(links(PRE).includes('#/deals/' + D1 + '/inbox/' + T1), 'Preprocessor on the conversation is notified as before');

  const T2 = id('50000000', 2);
  psqlIn("insert into public.threads (id, deal_id, subject, created_by) values ('" + T2 + "', '" + D1 + "', 'Seller question', '" + SEL + "'); insert into public.thread_participants (thread_id, profile_id) values ('" + T2 + "', '" + SEL + "'), ('" + T2 + "', '" + LAG + "'), ('" + T2 + "', '" + PRO + "');");
  as(SEL, "insert into public.messages (thread_id, author_id, body) values ('" + T2 + "', '" + SEL + "', 'Hi')");
  ok(links(PRO).includes('#/deals/' + D1 + '/inbox/' + T2) && links(LAG).includes('#/deals/' + D1 + '/inbox/' + T2), 'seller reply: Processor and listing agent on the conversation are notified, linked to Messages');
  ok(!links(SEL).includes('#/deals/' + D1 + '/inbox/' + T2), 'seller reply: no self-notification');
  const T3 = id('50000000', 3);
  psqlIn("insert into public.threads (id, deal_id, subject, created_by) values ('" + T3 + "', '" + D1 + "', 'Agent question', '" + BAG + "'); insert into public.thread_participants (thread_id, profile_id) values ('" + T3 + "', '" + BAG + "'), ('" + T3 + "', '" + PRO + "');");
  as(PRO, "insert into public.messages (thread_id, author_id, body) values ('" + T3 + "', '" + PRO + "', 'Hi Bea')");
  ok(links(BAG).includes('#/deals/' + D1 + '/inbox/' + T3), 'Processor reply to the buyer agent: buyer agent notified, linked to Messages');

  const seen = as(BUY, 'set role authenticated; select count(*) from public.notifications where profile_id <> ' + "'" + BUY + "'");
  ok(seen === '0', 'a buyer cannot read other people\'s bell notifications (got ' + seen + ')');

  const t0 = Date.now();
  psqlIn("insert into public.deal_emails (deal_id, mailbox_profile_id, mailbox_email, direction, gmail_message_id, gmail_thread_id, from_email, to_emails, subject, sent_by) select '" + D1 + "', '" + PRO + "', '" + BOX + "', 'out', 'perf-' || g, 'perf-' || g, '" + BOX + "', array['buyer@example.test','clatestportal+sellerdiane@example.test','bagent@example.test','sellerdiane-agent@example.test'], 'Perf ' || g, '" + PRO + "' from generate_series(1, 200) g");
  console.log('note: 200 file emails to 4 recipients wrote their bell notifications in ' + (Date.now() - t0) + ' ms (includes psql start)');
  ok(Number(val("select count(*) from public.notifications where link like '%perf-%'")) === 800, 'each of 200 emails notified its 4 recipients once');

  file(RB);
  ok(val("select count(*) from pg_trigger where tgname = 'ff135_deal_email_bell'") === '0', 'rollback removes the file-email bell trigger');
  ok(val("select md5(prosrc) from pg_proc where oid = 'private.trg_message()'::regprocedure") === before, 'rollback restores the previous message notification function exactly');
  file(MIG);
  ok(val("select count(*) from pg_trigger where tgname = 'ff135_deal_email_bell'") === '1', 'migration applies again after rollback');
} catch (e) {
  fail++; console.log('FAIL', e && e.message ? e.message : e);
} finally {
  if (started && BIN) run(path.join(BIN, 'pg_ctl'), ['-D', path.join(DATA, 'db'), '-m', 'immediate', '-w', 'stop']);
  rmSync(DATA, { recursive: true, force: true });
}
console.log(fail ? fail + ' failed' : 'FF-135 passed');
if (fail) process.exit(1);
