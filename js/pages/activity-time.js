// Admin > Activity Time (MF-135, Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146). Processors and Preprocessors only:
// time active today, this week and this month, and who is active now. Activity = clicks, typing, moving between pages, or coming back to
// the portal tab. A gap over 10 minutes counts as inactive. One read (public.staff_activity_report); times are Eastern.
import { html, fmtDateTime, pill } from '../ui.js?v=202611161500';
import { canSeeActivityTime, fmtMinutes } from '../data/activity-time.js?v=202612111500';

export async function render({ api, user }) {
  if (!canSeeActivityTime(user) || !api.staffActivityReport) throw new Error('That page does not exist.');
  let rows = []; let failed = false;
  try { rows = await api.staffActivityReport(); } catch (e) { failed = true; }
  const nowCount = rows.filter((r) => r.activeNow).length;
  const tr = (r) => { const name = `${r.firstName} ${r.lastName}`.trim() || r.email;
    return html`<tr data-activity-row="${r.profileId}" data-active-now="${r.activeNow ? '1' : '0'}"><td><strong>${name}</strong><br><span class="muted small" data-activity-role>${r.role}</span></td>
      <td>${r.activeNow ? pill('Active', 'ok') : html`<span class="muted">No</span>`}${r.lastAt ? html`<br><span class="muted small" data-last-at>Last ${fmtDateTime(r.lastAt)}</span>` : ''}</td>
      <td data-today>${fmtMinutes(r.todayMin)}</td><td data-week>${fmtMinutes(r.weekMin)}</td><td data-month>${fmtMinutes(r.monthMin)}</td></tr>`; };
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Activity Time</h2> <button type="button" class="right" data-activity-refresh>Refresh</button></div>
    <p class="notice info">Processors and Preprocessors only. Active time counts clicks, typing, moving between pages and coming back to the portal. A gap of more than 10 minutes counts as inactive. Week starts Monday; times are Eastern.</p>
    ${failed ? html`<p class="notice warn" data-activity-error role="alert">Activity time didn't load. Reload the page; if it still doesn't load, try again in a few minutes.</p>`
      : rows.length ? html`<p data-activity-now><strong>${nowCount}</strong> of ${rows.length} active now.</p>
        <div class="tbl-wrap"><table class="tbl striped" data-activity-time><thead><tr><th>Staff member</th><th>Active now</th><th>Today</th><th>Week</th><th>Month</th></tr></thead><tbody>${rows.map(tr)}</tbody></table></div>`
      : html`<p class="muted" data-activity-empty>No active Processors or Preprocessors.</p>`}`;
  return { title: 'Activity Time', crumbs: [['Activity Time']], body,
    mount(root, { refresh }) { const b = root.querySelector('[data-activity-refresh]'); if (b) b.addEventListener('click', () => refresh()); } };
}
