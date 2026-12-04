/* [SUPABASE] ROLE ACCESS (John, Nov 9; migration 20261110010000_role_module_access). Same names / shapes as mock-part-role-access.js.
 * public.role_module_access is readable by CLA staff (one small query, cached for the page load: the nav, workspace cards and canUseCrm /
 * acctCanRead read it). Only public.set_role_access() changes it: active Super admin, never in View as, never Admin / Super admin rows,
 * only eligible (role, module) pairs; every change goes to public.role_module_access_log. The database enforces the same rows on the CRM
 * and Accounting data (private.role_can). Nothing is ever deleted. If the table cannot be read (not migrated yet), the seed applies. */
import { ROLE_ACCESS_ROLES, ROLE_ACCESS_MODULES, ELIGIBLE, setRoleAccess, canManageRoleAccess, checkRoleAccessChange, seedRows } from './role-access.js?v=202611100100';

const fromRow = (r) => ({ role: r.role, module: r.module, allowed: r.allowed === true, updatedAt: r.updated_at || null, updatedBy: r.updated_by || null });
export function roleAccessSupabase({ sb, ok, me, ownerKey = null }) {
  let cached = null;   // the rows, once a staff read returned them (an empty read is not cached: signed out / outside user / not migrated)
  let cachedOwner = '';
  const rows = async () => { const { data, error } = await sb.from('role_module_access').select('role,module,allowed,updated_at,updated_by'); if (error) throw error; return (data || []).map(fromRow); };
  // Reload speed (Dec 3 2026): one read in flight at a time, for this person and View-as state. The sign-in check starts it with the
  // module switches; the module map then reuses that same read instead of asking again after sign-in. A later person, or a View-as
  // change, never waits on or keeps the previous person's rows (the adapter also drops them on sign-out and View-as).
  let flight = null; let flightOwner = '';
  const owner = () => (typeof ownerKey === 'function' ? ownerKey() || '' : '');
  const dropRoleAccessFlight = () => { flight = null; flightOwner = ''; cached = null; cachedOwner = ''; setRoleAccess([]); };
  const load = async (force = false) => {
    const who = owner();
    if (cached && cachedOwner !== who) { cached = null; cachedOwner = ''; }
    if (flight && flightOwner !== who) { flight = null; flightOwner = ''; }
    if (cached && !force) return cached;
    if (flight && !force) return flight;
    const mine = (async () => {
      let list = []; try { list = await rows(); } catch (e) { list = []; }
      if (owner() !== who) return list;   // signed out or another person: do not keep or publish these rows
      if (list.length) { cached = list; cachedOwner = who; } setRoleAccess(list); return list;
    })();
    flight = mine; flightOwner = who;
    mine.finally(() => { if (flight === mine) { flight = null; flightOwner = ''; } }).catch(() => {});
    return mine;
  };
  const superAdmin = async () => { const u = await me(); if (!canManageRoleAccess(u)) throw new Error('Only a Super admin can see or change Role access.'); return u; };
  return {
    loadRoleAccess: load, dropRoleAccessFlight,
    async listRoleAccess() {
      await superAdmin(); const list = await load(true);
      const log = ok(await sb.from('role_module_access_log').select('id,role,module,old_allowed,new_allowed,changed_by,changed_by_name,changed_at').order('changed_at', { ascending: false }).limit(200)) || [];
      const names = {}; for (const l of log.slice().reverse()) names[`${l.role}|${l.module}`] = l.changed_by_name || '';
      const have = list.length ? list : seedRows();
      return { roles: ROLE_ACCESS_ROLES.slice(), modules: ROLE_ACCESS_MODULES.map((m) => ({ ...m, eligible: ELIGIBLE[m.id].slice() })), migrated: list.length > 0,
        rows: have.map((r) => ({ ...r, updatedByName: names[`${r.role}|${r.module}`] || '' })),
        log: log.map((l) => ({ id: l.id, role: l.role, module: l.module, label: (ROLE_ACCESS_MODULES.find((m) => m.id === l.module) || {}).label || l.module, old: l.old_allowed, new: l.new_allowed, at: l.changed_at, byId: l.changed_by, byName: l.changed_by_name || '' })) };
    },
    async setRoleAccess(role, module, allowed) {
      await superAdmin(); checkRoleAccessChange(role, module, allowed);
      const r = ok(await sb.rpc('set_role_access', { p_role: role, p_module: module, p_allowed: allowed }));
      await load(true); return fromRow(Array.isArray(r) ? r[0] || {} : r || {});
    },
  };
}
