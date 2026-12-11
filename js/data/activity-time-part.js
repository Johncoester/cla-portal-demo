/* MF-135 (Matt, Dec 9 2026): staff activity time, both adapters. Supabase: public.record_staff_activity / public.staff_activity_report
 * (supabase/migrations/20261211100000_mf135_staff_activity_time.sql). Mock: the same rule over d.staffActivity (fake data only). */
import { tracksActivity, canSeeActivityTime, activitySummary, ACTIVITY_ROLES } from './activity-time.js?v=202612111100';

const row = (r) => ({ profileId: r.profile_id, firstName: r.first_name || '', lastName: r.last_name || '', email: r.email || '', role: r.role || '',
  todayMin: Number(r.today_min) || 0, weekMin: Number(r.week_min) || 0, monthMin: Number(r.month_min) || 0, lastAt: r.last_at || null, activeNow: !!r.active_now });
export function activityTimeSupabase({ sb, ok }) {
  return {
    async recordStaffActivity() { return ok(await sb.rpc('record_staff_activity')) === true; },
    async staffActivityReport() { return (ok(await sb.rpc('staff_activity_report', { p_tz: 'America/New_York' })) || []).map(row); },
  };
}
export function activityTimeMock({ load, save, needUser, fail }) {
  const MIN = 60 * 1000;
  const minuteNow = () => Math.floor(Date.now() / MIN) * MIN;
  return {
    async recordStaffActivity() { const u = needUser(); if (!tracksActivity({ ...u, isDemo: false })) return false;
      const d = load(); d.staffActivity = d.staffActivity || {}; const list = d.staffActivity[u.id] = d.staffActivity[u.id] || [];
      const m = minuteNow(); if (!list.includes(m)) { list.push(m); if (list.length > 50000) list.splice(0, list.length - 50000); save(d); } return true; },
    async staffActivityReport() { const u = needUser(); if (!canSeeActivityTime(u)) fail('Only an Admin or Super admin can see staff activity time.');
      const d = load(); const acts = d.staffActivity || {}; const now = Date.now();
      return (d.profiles || []).filter((p) => ACTIVITY_ROLES.includes(p.role) && (p.status || 'active') === 'active')
        .map((p) => ({ profileId: p.id, firstName: p.firstName || '', lastName: p.lastName || '', email: p.email || '', role: p.role, ...activitySummary(acts[p.id] || [], now) }))
        .sort((a, b) => (b.activeNow - a.activeNow) || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)); },
  };
}
