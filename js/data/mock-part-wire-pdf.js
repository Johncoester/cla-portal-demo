// FF-120 (Francis, Dec 9 2026): the agent's wire instructions PDF, mock adapter. FAKE DATA ONLY. Mirrors the functions and storage policies of
// supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql:
//  d.agentWirePdfs {profileId: {path, fileName, sizeBytes, uploadedAt}}   the agent's own PDF; only that agent reads it
//  d.taskWirePdfs  {taskId: {path, sourcePath, fileName, sizeBytes, attachedAt, profileId}}   the copy on a Commission task; the owner and staff on the file read it
// The file bytes stay in this browser tab's memory only (a demo never keeps bank PDFs in local storage).
import { isOutside } from './constants.js?v=202612080470';
import { checkWirePdfFile, wirePdfPath, WIRE_PDF_OPEN_MSG } from './wire-pdf.js?v=202612092000';

const AGENT_TASK_ROLES = ['Buyer Agent', 'Listing Agent'];
export function wirePdfPart(x) {
  const { load, save, needUser, fail, contactOf, dealsFor, ownerOf, isStaffView, log } = x;
  const bytes = new Map();
  const db = () => { const d = load(); d.agentWirePdfs = d.agentWirePdfs || {}; d.taskWirePdfs = d.taskWirePdfs || {}; return d; };
  const isAgent = (u) => { if (!u || !isOutside(u.role) || u.status !== 'active') return false; const c = contactOf(u.id); return !!(db().agentProfiles || {})[u.id] || !!(c && c.contactType === 'realtor'); };
  const viewingAs = (u) => !!(u && u.viewAs);
  const taskOf = (id) => (db().tasks || []).find((t) => t.id === id) || null;
  const canOpenDeal = (u, dealId) => (dealsFor(u) || []).some((z) => z.id === dealId);
  const commissionTask = (t) => !!t && t.templateCode === 'commissions' && AGENT_TASK_ROLES.includes(t.assignedRole);
  const ownsTask = (u, t) => commissionTask(t) && t.status !== 'cancelled' && canOpenDeal(u, t.dealId) && (t.ownerId === u.id || ownerOf(t) === u.id);
  const view = (r, extra = {}) => (r ? { path: r.path, fileName: r.fileName, sizeBytes: r.sizeBytes, uploadedAt: r.uploadedAt || r.attachedAt, ...extra } : null);
  return {
    async getMyWirePdf() { const u = needUser(); if (!isAgent(u)) return null; const r = db().agentWirePdfs[u.id]; if (!r) return null;
      return viewingAs(u) ? { fileName: r.fileName, sizeBytes: r.sizeBytes, uploadedAt: r.uploadedAt, path: '', viewAs: true } : view(r); },
    async saveMyWirePdf(file) { const u = needUser(); if (viewingAs(u)) fail('View as is read-only.'); if (!isAgent(u)) fail('Not available');
      const c = checkWirePdfFile(file); const path = wirePdfPath(u.id, 'profile'); bytes.set(path, file);
      const d = db(); const prev = d.agentWirePdfs[u.id]; d.agentWirePdfs[u.id] = { path, fileName: c.name, sizeBytes: c.size, uploadedAt: new Date().toISOString() }; save();
      if (prev && prev.path !== path) bytes.delete(prev.path);
      return this.getMyWirePdf(); },
    async clearMyWirePdf() { const u = needUser(); if (viewingAs(u)) fail('View as is read-only.'); const d = db(); const prev = d.agentWirePdfs[u.id]; delete d.agentWirePdfs[u.id]; save(); if (prev) bytes.delete(prev.path); },
    async readWirePdfUrl(path) { const u = needUser(); const d = db();
      const mine = String(path || '').startsWith(u.id + '/') && isAgent(u) && !viewingAs(u);
      const onTask = Object.entries(d.taskWirePdfs).find(([, r]) => r.path === path);
      const staffOk = onTask && isStaffView(u) && canOpenDeal(u, (taskOf(onTask[0]) || {}).dealId);
      if (!mine && !staffOk) fail(WIRE_PDF_OPEN_MSG);
      const b = bytes.get(path);
      if (b && typeof URL !== 'undefined' && URL.createObjectURL && typeof Blob !== 'undefined' && b instanceof Blob) return URL.createObjectURL(b);
      return 'about:blank#wire-instructions-pdf-demo'; },
    async getTaskWirePdf(taskId) { const u = needUser(); const t = taskOf(taskId); if (!commissionTask(t) || !canOpenDeal(u, t.dealId)) return null;
      const owner = isAgent(u) && ownsTask(u, t); const staff = isStaffView(u); if (!owner && !staff) return null;
      const d = db(); const w = d.taskWirePdfs[taskId]; const r = owner ? d.agentWirePdfs[u.id] : null; const va = viewingAs(u);
      return { task: w ? { ...view(w), path: va ? '' : w.path, ...(owner && !va ? { sourcePath: w.sourcePath } : {}) } : null, mine: r ? { ...view(r), ...(va ? { path: '', viewAs: true } : {}) } : null }; },
    async syncTaskWirePdf(taskId, action, mine) { const u = needUser(); if (viewingAs(u)) fail('View as is read-only.');
      const t = taskOf(taskId); if (!isAgent(u) || !ownsTask(u, t)) fail('Not available');
      const d = db();
      if (action === 'detach') { if (d.taskWirePdfs[taskId]) { delete d.taskWirePdfs[taskId]; log(t.dealId, u.id, 'task.wire_pdf', 'task', t.id, 'Wire instructions PDF removed from the task'); save(); } return null; }
      if (action !== 'attach') return undefined;
      const r = d.agentWirePdfs[u.id]; if (!r || !mine || mine.path !== r.path) fail('You have no wire instructions PDF saved on your profile.');
      const path = wirePdfPath(u.id, 'task', taskId); if (bytes.has(r.path)) bytes.set(path, bytes.get(r.path));
      d.taskWirePdfs[taskId] = { path, sourcePath: r.path, fileName: r.fileName, sizeBytes: r.sizeBytes, attachedAt: new Date().toISOString(), profileId: u.id };
      log(t.dealId, u.id, 'task.wire_pdf', 'task', t.id, 'Wire instructions PDF attached'); save();
      return { fileName: r.fileName, sourcePath: r.path }; },
  };
}
