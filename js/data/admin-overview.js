/* Admin overview (the Admin / Super admin dashboard). It shows: active / disabled / removed user counts, the team list with members,
 * the eight newest user changes with who made them, the Orders figure and the unassigned-files card.
 * Dashboard reload speed (Dec 4 2026): the page used to read the whole Users directory (seven tables, one after another), the whole Teams list
 * (three more) and a 300-row activity log twice, then keep a few counts and eight rows. This reads what the page shows, all at once:
 * one narrow profiles read (counts and every name), teams, team members, and the eight newest user-change rows. Same data, same access:
 * every read goes through row security, and an Admin check still comes first (the caller). */
import { tidyPersonName } from './place-order.js?v=202612080330';
import { nameOfProfile } from './processor-assign.js?v=202611091600';
import { applyActivityFilters, matchesActivity, withActors } from './activity-filter.js?v=202611162000';

export const OVERVIEW_LOG_ROWS = 8;
export const OVERVIEW_LOG_FILTER = Object.freeze({ type: 'user', actorId: '', from: '', to: '', q: '' });
export const OVERVIEW_LOG_COLUMNS = 'id, created_at, action, detail, actor_id, deal_id';
export const OVERVIEW_PROFILE_COLUMNS = 'id, email, first_name, last_name, role, status';

// The counts the overview prints, from rows that carry a status (the full Users list or the narrow profiles read).
export function statusCounts(users = []) {
  const n = (st) => users.filter((u) => u && u.status === st).length;
  return { active: n('active'), disabled: n('disabled'), removed: n('removed'), total: users.length };
}

// Teams with their members and names. The Teams page (listTeams) and this overview use the same shaping.
export function shapeTeams(teams = [], members = [], profiles = []) {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return teams.map((t) => ({ ...t, members: members.filter((m) => m.teamId === t.id).map((m) => { const p = byId.get(m.profileId) || {}; return { ...m, name: tidyPersonName(p).name, role: p.role || '' }; }) }));
}

// What the overview page draws, from either source: the slim read below, or (mock mode) the full Users, Teams and Activity answers.
export function adminOverviewFrom({ users = [], teams = [], items = [] } = {}) {
  return { counts: statusCounts(users), teams, items: items.slice(0, OVERVIEW_LOG_ROWS) };
}

// One round of reads. `ok` throws a read's error (the adapter's own helper); `camel` is the adapter's row camel-caser (the same one listTeams and listActivity use).
export async function fetchAdminOverview(sb, ok, camel) {
  const [profilesRes, teamsRes, membersRes, logRes] = await Promise.all([
    sb.from('profiles').select(OVERVIEW_PROFILE_COLUMNS),
    sb.from('teams').select('*').order('name'),
    sb.from('team_members').select('*'),
    applyActivityFilters(sb.from('activity_log').select(OVERVIEW_LOG_COLUMNS).is('deal_id', null), OVERVIEW_LOG_FILTER).order('created_at', { ascending: false }).limit(OVERVIEW_LOG_ROWS),
  ]);
  const profiles = camel(ok(profilesRes)) || [];
  const teams = camel(ok(teamsRes)) || [];
  const members = camel(ok(membersRes)) || [];
  const logRows = (camel(ok(logRes)) || []).filter((a) => matchesActivity(a, OVERVIEW_LOG_FILTER));
  const people = new Map(profiles.map((p) => [p.id, { name: nameOfProfile(p), role: p.role || '' }]));
  return adminOverviewFrom({ users: profiles, teams: shapeTeams(teams, members, profiles), items: withActors(logRows, people) });
}
