/* MF-153 + MF-160 (Matt Landsberg, email Dec 14 2026 3:58 PM ET; confirmed Dec 14 5:10 PM ET).
 * The file's CLA team, read with public.file_cla_team(deal) (supabase/migrations/20261215080000_mf153_file_cla_team.sql): processor,
 * pre-processor, CLA transaction coordinator, CLA sales people and CLA staff who shared a document the viewer can read. Only for someone
 * who can already open the file. Rows: { profileId, firstName, lastName, teamRole, workEmail, workPhone }. Pure helpers, no reads. */
export const TEAM_LABEL = { processor: 'Processor', preprocessor: 'Preprocessor', tc: 'Transaction Coordinator', sales: 'Sales Person', sender: 'CLA Title' };
// the label shown to buyers, sellers and agents on their Overview
export const TEAM_CHIP = { processor: 'Settlement processor', preprocessor: 'Preprocessor', tc: 'Transaction coordinator', sales: 'CLA Sales Rep' };
const ORDER = ['processor', 'preprocessor', 'tc', 'sales'];
const clean = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && r.profileId && Object.prototype.hasOwnProperty.call(TEAM_LABEL, r.teamRole));

// MF-153: the profiles nameDocSenders needs, for an outside viewer who cannot read staff profiles
// MF-153: the ids of the listed documents uploaded by the given people (one call per Documents page, at most 200 ids)
export function docIdsFor(docs, uploaderIds) {
  const want = new Set(uploaderIds || []);
  return (docs || []).filter((d) => d && d.id && want.has(d.uploadedBy)).map((d) => d.id).slice(0, 200);
}

export function claTeamProfiles(rows) {
  return clean(rows).map((r) => ({ id: r.profileId, firstName: r.firstName || '', lastName: r.lastName || '', role: TEAM_LABEL[r.teamRole] }));
}

// MF-160: the people for "Your closing team" (processor and pre-processor first). Sender-only rows are not part of the team.
export function claTeamMembers(rows, { roles = ORDER } = {}) {
  return clean(rows).filter((r) => roles.includes(r.teamRole))
    .sort((a, b) => ORDER.indexOf(a.teamRole) - ORDER.indexOf(b.teamRole))
    .map((r) => ({ profileId: r.profileId, teamRole: r.teamRole, chip: TEAM_CHIP[r.teamRole], name: `${r.firstName || ''} ${r.lastName || ''}`.trim() || TEAM_LABEL[r.teamRole],
      firstName: r.firstName || '', lastName: r.lastName || '', email: r.workEmail || '', phone: r.workPhone || '' }));
}

// MF-160: closing-team rows shaped like file participants, for the ones the file's Contacts did not already list (same login, same role)
const PARTY_ROLE = { processor: 'Processor', preprocessor: 'Preprocessor', tc: 'Transaction Coordinator', sales: 'Sales Person' };
const SAME = { processor: ['Processor'], preprocessor: ['Preprocessor'], tc: ['Transaction Coordinator'], sales: ['Sales Person', 'Sales Team'] };
export function claTeamParties(rows, listed = []) {
  const have = (m) => (listed || []).some((p) => p && SAME[m.teamRole].includes(p.role) && p.contact && (p.contact.profileId === m.profileId || (!p.contact.profileId && m.teamRole === 'preprocessor')));
  return claTeamMembers(rows).filter((m) => !have(m)).map((m) => ({ role: PARTY_ROLE[m.teamRole], contactId: 'cla-team-' + m.teamRole + '-' + m.profileId, claTeam: true,
    contact: { profileId: m.profileId, firstName: m.firstName || m.name, lastName: m.lastName, company: 'CLA Title & Escrow', email: m.email, phone: m.phone, contactHidden: false } }));
}
