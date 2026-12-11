-- MF-135 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; tracker row 623): an admin activity timer for
-- processor-type roles only. Activity = clicks, typing, moving between pages, or coming back to the portal tab (focus). A gap over
-- 10 minutes between two activities counts as inactive. Admins see each person's active time today, this week and this month, and who is
-- active now.
-- What this adds:
--   public.staff_activity_minutes  one row per person per minute in which they did something (profile, minute). Nothing about WHAT they
--             did is kept. RLS on with no policies: nobody reads or writes it directly; only the two functions below.
--   public.record_staff_activity()  called by the browser at most once a minute while there is activity. Records only the signed-in
--             person (auth.uid(), never a Super admin "view as" target) and only an active Processor or Preprocessor. Anyone else: no row,
--             returns false. A second call in the same minute adds nothing.
--   public.staff_activity_report(p_tz)  Admins / Super admins only (private.is_admin()). One row per active Processor / Preprocessor:
--             minutes active today, this week (from Monday) and this month in p_tz (default America/New_York), last activity, and
--             active_now (last activity within 10 minutes). Each recorded minute counts the time to the next one when that gap is
--             10 minutes or less, else one minute (same rule as js/data/activity-time.js activeMinutes).
-- Size: at most one row per person per minute (about 500 a working day per processor). Reads use the primary key (profile, minute).
-- Rule 27: new table, RLS and two SECURITY DEFINER functions. Review before merge. TEST only. Never production.
-- Apply once on TEST. A second run is refused. Undo: supabase/rollbacks/20261211100000_mf135_staff_activity_time.sql
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regprocedure('private.is_admin()') is null or to_regprocedure('private.effective_uid()') is null or to_regclass('public.profiles') is null then
    raise exception 'drift: private.is_admin, private.effective_uid and public.profiles must exist'; end if;
  if to_regclass('public.staff_activity_minutes') is not null then
    raise exception 'already applied: 20261211100000_mf135_staff_activity_time.sql'; end if;
end $chk$;

create table public.staff_activity_minutes (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null,
  primary key (profile_id, at),
  constraint staff_activity_minutes_whole_minute check (at = date_trunc('minute', at))
);
alter table public.staff_activity_minutes enable row level security;
revoke all on table public.staff_activity_minutes from public, anon, authenticated;
comment on table public.staff_activity_minutes is 'MF-135: one row per Processor / Preprocessor per active minute. Read only through public.staff_activity_report (admins).';

create function public.record_staff_activity() returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare v_uid uuid := auth.uid(); n int;
begin
  if v_uid is null or private.effective_uid() is distinct from v_uid then return false; end if;   -- signed out, or a Super admin viewing as someone
  insert into public.staff_activity_minutes (profile_id, at)
  select p.id, date_trunc('minute', pg_catalog.now()) from public.profiles p
   where p.id = v_uid and p.status = 'active' and p.role in ('Processor', 'Preprocessor')
  on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0 or exists (select 1 from public.profiles p where p.id = v_uid and p.status = 'active' and p.role in ('Processor', 'Preprocessor'));
end $fn$;
revoke all on function public.record_staff_activity() from public, anon;
grant execute on function public.record_staff_activity() to authenticated;

create function public.staff_activity_report(p_tz text default 'America/New_York') returns table (
  profile_id uuid, first_name text, last_name text, email text, role text,
  today_min integer, week_min integer, month_min integer, last_at timestamptz, active_now boolean)
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare tz text := coalesce(nullif(p_tz, ''), 'America/New_York'); d0 timestamptz; w0 timestamptz; m0 timestamptz; lo timestamptz;
begin
  if not private.is_admin() then raise exception 'Only an Admin or Super admin can see staff activity time.' using errcode = '42501'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then raise exception 'Unknown time zone.' using errcode = '22023'; end if;
  d0 := (date_trunc('day', pg_catalog.now() at time zone tz)) at time zone tz;
  w0 := (date_trunc('week', pg_catalog.now() at time zone tz)) at time zone tz;
  m0 := (date_trunc('month', pg_catalog.now() at time zone tz)) at time zone tz;
  lo := least(w0, m0);
  return query
  with staff as (
    select p.id, p.first_name, p.last_name, p.email, p.role from public.profiles p
     where p.status = 'active' and p.role in ('Processor', 'Preprocessor')),
  stamps as (
    select a.profile_id, a.at, lead(a.at) over (partition by a.profile_id order by a.at) as nxt
      from public.staff_activity_minutes a join staff s on s.id = a.profile_id
     where a.at >= lo),
  worth as (
    select x.profile_id, x.at,
           case when x.nxt is not null and x.nxt - x.at <= interval '10 minutes' then extract(epoch from x.nxt - x.at) / 60 else 1 end as mins
      from stamps x),
  sums as (
    select w.profile_id,
           round(sum(w.mins) filter (where w.at >= d0))::int as t, round(sum(w.mins) filter (where w.at >= w0))::int as wk,
           round(sum(w.mins) filter (where w.at >= m0))::int as mo
      from worth w group by w.profile_id)
  select s.id, s.first_name, s.last_name, s.email, s.role, coalesce(u.t, 0), coalesce(u.wk, 0), coalesce(u.mo, 0), l.last_at,
         coalesce(l.last_at >= pg_catalog.now() - interval '10 minutes', false)
    from staff s left join sums u on u.profile_id = s.id
    left join lateral (select max(a.at) as last_at from public.staff_activity_minutes a where a.profile_id = s.id) l on true   -- primary key: one index probe each
   order by coalesce(l.last_at >= pg_catalog.now() - interval '10 minutes', false) desc, s.first_name, s.last_name;
end $fn$;
revoke all on function public.staff_activity_report(text) from public, anon;
grant execute on function public.staff_activity_report(text) to authenticated;

commit;
