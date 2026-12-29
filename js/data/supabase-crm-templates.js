/* [SUPABASE] CRM EMAIL TEMPLATES for supabase-crm.js (Nov 3, migration 27). Same names / shapes as mock-part-crm-templates.js.
 * NOT run against a hosted project (best effort; the mock adapter is the tested one). NOTHING IS SENT: sendCrmTestEmail always refuses.
 * Template files need the private CRM storage bucket, which is not set up yet (as for record attachments), so uploads refuse here. */
import { MODULE_CODES, MODULE_CHOICE, moduleLabel, GMAIL_NOTE, mergeFieldsFor, renderTemplate, sanitizeHtml, cleanBlocks, cssColor, personalFolderId, isPersonalFolder, cleanFolderName, folderCounts } from './crm-templates.js?v=202612171215';
import { canUseCrm, crmReadOnly } from './crm.js?v=202612171215';
import { localDate } from './constants.js?v=202612080470';
import { EMAIL_IMAGE_BUCKET, SIGNATURE_LIMIT, TEMPLATE_LIMIT, UPLOAD_OFF, UPLOAD_FAILED, readEmailImage, uploadErrorMessage, fitHtml, fitBlocks } from './crm-email-images.js?v=202612291500';

export function crmTemplatesSupabase({ sb, ok, camel, me, on, one, self }) {
  const who = async () => { on(); const u = await me(); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.'); return u; };
  const staffName = async (id) => { if (!id) return ''; const s = await self.listCrmAssignees().catch(() => []); const p = s.find((z) => z.id === id); return p ? p.name : ''; };
  const folderIdOf = (t) => (t.personal_owner ? personalFolderId(t.personal_owner) : t.folder_id);
  async function out(u, t, folders, favs) {
    const f = await (async () => { const links = ok(await sb.from('crm_email_template_files').select('*').eq('template_id', t.id)) || [];
      const files = links.length ? ok(await sb.from('crm_attachments').select('id, name, size, mime_type').in('id', links.map((l) => l.attachment_id))) || [] : [];
      return links.map((l) => { const x = files.find((z) => z.id === l.attachment_id) || {}; return { id: l.attachment_id, name: x.name || '', size: x.size || 0, mimeType: x.mime_type || '', attachedAt: l.attached_at, detached: !!l.detached_at, detachedAt: l.detached_at }; }); })();
    const fid = folderIdOf(t);
    return { id: t.id, name: t.name, module: t.module, moduleLabel: moduleLabel(t.module), folderId: fid, folderName: isPersonalFolder(fid) ? (u.id === t.personal_owner ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : 'Personal') : (folders.find((z) => z.id === fid) || {}).name || '',
      personal: isPersonalFolder(fid), subject: t.subject, kind: t.kind, body: t.body, blocks: t.blocks || [], pageBg: t.page_bg || '', status: t.status, retired: !!t.retired_at, retiredAt: t.retired_at,
      createdBy: t.created_by, createdAt: t.created_at, modifiedBy: t.modified_by, modifiedAt: t.modified_at, createdByName: await staffName(t.created_by), modifiedByName: await staffName(t.modified_by),
      favorite: favs.includes(t.id), canEdit: !crmReadOnly(u) && (u.isAdmin || t.created_by === u.id), attachments: f.filter((a) => !a.detached), detachedAttachments: f.filter((a) => a.detached), stats: { opened: null, bounced: null, clicked: null } };
  }
  const folders = async () => ok(await sb.from('crm_email_folders').select('*').order('name')) || [];
  const favIds = async (u) => (ok(await sb.from('crm_email_favorites').select('template_id, on').eq('user_id', u.id)) || []).filter((r) => r.on).map((r) => r.template_id);
  const row = async (id) => { const t = ok(await sb.from('crm_email_templates').select('*').eq('id', id).maybeSingle()); if (!t) throw new Error('Template not found.'); return t; };
  const where = (u, folderId) => { const id = folderId || personalFolderId(u.id); if (isPersonalFolder(id)) { if (id !== personalFolderId(u.id)) throw new Error('You can only save into shared folders or your own folder.'); return { folder_id: null, personal_owner: u.id }; } return { folder_id: id, personal_owner: null }; };
  const bulkIds = (ids) => { const list = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || '').trim()).filter(Boolean))]; if (!list.length) throw new Error('Select at least one template.'); return list; };
  // One read of the ids that did not change, so a partial failure can name the template. Not one call per row.
  async function bulkMisses(unique, done) {
    const got = new Set((done || []).map((r) => r.id));
    const missed = unique.filter((id) => !got.has(id));
    if (!missed.length) return [];
    const rows = ok(await sb.from('crm_email_templates').select('id, name, created_by').in('id', missed)) || [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return missed.map((id) => { const row = byId.get(id);
      if (!row) return { id, name: 'A template', reason: 'That template is not on your list. Refresh and try again.' };
      return { id, name: row.name || 'A template', reason: 'Only the person who made this template (or an Admin) can change it.' }; });
  }
  function bulkStop(err, verb) {
    const msg = String(err && err.message || err || '');
    if (/never deleted|foreign key|row-level security|permission denied|23503|42501/i.test(msg)) {
      throw new Error(verb === 'moved' ? 'These templates were not moved. Pick a folder from the list, or change only templates you are allowed to edit. Then try again.' : 'These templates were not deleted. You can delete only templates you are allowed to edit. Refresh the list and try again.');
    }
    throw err instanceof Error ? err : new Error(msg || (verb === 'moved' ? 'These templates were not moved.' : 'These templates were not deleted.'));
  }
  // A file link is allowed only when the attachment row belongs to that template. Clone inserts a new attachment row
  // that points at the same stored file (storage_path). No new file is uploaded and no storage policy is added.
  // The database refuses to delete a template or a file row, so a half-copied file list cannot be rolled back.
  // Name the files that did not copy and leave the new template in place. The page shows that message.
  async function copyTemplateFiles(fromId, toId) {
    let links = []; let files = [];
    try {
      links = ok(await sb.from('crm_email_template_files').select('attachment_id, detached_at').eq('template_id', fromId)) || [];
      const live = links.filter((l) => l && !l.detached_at && l.attachment_id);
      if (!live.length) return;
      files = ok(await sb.from('crm_attachments').select('id, name, mime_type, size, storage_path').in('id', live.map((l) => l.attachment_id))) || [];
      const seen = new Set(); const missed = [];
      for (const f of files) {
        seen.add(f.id); const label = f.name || 'a file';
        try {
          const id = globalThis.crypto.randomUUID();
          ok(await sb.from('crm_attachments').insert({ id, entity: 'template', entity_id: toId, name: f.name, mime_type: f.mime_type || 'application/octet-stream', size: Number(f.size) || 0, storage_path: f.storage_path || '' }));
          ok(await sb.from('crm_email_template_files').insert({ template_id: toId, attachment_id: id }));
        } catch (err) { missed.push(label); }
      }
      live.forEach((l) => { if (!seen.has(l.attachment_id)) missed.push('a file'); });
      if (missed.length) { const err = new Error(`The template was copied, but these files were not: ${missed.join(', ')}. Open the copy and attach them again.`); err.templateId = toId; throw err; }
    } catch (err) {
      if (err && err.templateId) throw err;
      const e = new Error('The template was copied, but its files were not copied. Open the copy and attach them again.');
      e.templateId = toId; throw e;
    }
  }
  // Each upload gets a new random name in the signed-in user's folder. Files are never replaced or removed here,
  // because a cloned template or a saved email may still show the same image.
  async function storeImage(u, file) {
    if (u.demoViewActive || (u.authId && u.authId !== u.id)) throw new Error('View as is read-only. Go back to your account to make changes.');
    const { bytes, type, ext } = await readEmailImage(file);
    if (!sb.storage || typeof sb.storage.from !== 'function') throw new Error(UPLOAD_OFF);
    if (!globalThis.crypto || !globalThis.crypto.randomUUID) throw new Error('This browser cannot upload images. Try another browser.');
    const path = `${u.id}/${globalThis.crypto.randomUUID()}.${ext}`;
    const bucket = sb.storage.from(EMAIL_IMAGE_BUCKET);
    // Only an https address in this bucket on the project this client is connected to.
    const got = bucket.getPublicUrl(path); const url = got && got.data && got.data.publicUrl;
    let home = ''; try { const c = new URL(sb.supabaseUrl); if (c.protocol === 'https:') home = c.origin; } catch (e) { home = ''; }
    if (!home || url !== `${home}/storage/v1/object/public/${EMAIL_IMAGE_BUCKET}/${path}`) throw new Error(UPLOAD_FAILED);
    let up; try { up = await bucket.upload(path, bytes, { contentType: type, upsert: false, cacheControl: '31536000' }); } catch (e) { throw new Error(uploadErrorMessage(e, bytes.length)); }
    if (!up || up.error) throw new Error(uploadErrorMessage(up && up.error, bytes.length));
    return url;
  }
  const fitted = async (u, o) => {
    const up = (file) => storeImage(u, file);
    if (o.body !== undefined) o.body = await fitHtml(o.body, TEMPLATE_LIMIT, up, 'template');
    if (o.blocks !== undefined) o.blocks = await fitBlocks(o.blocks, up);
    return o;
  };
  const tIn = (v) => { const o = {}; if (v.name !== undefined) o.name = String(v.name).trim(); if (v.subject !== undefined) o.subject = String(v.subject).replace(/[\r\n]+/g, ' ').trim();
    if (v.body !== undefined) o.body = sanitizeHtml(v.body); if (v.blocks !== undefined) o.blocks = cleanBlocks(v.blocks); if (v.pageBg !== undefined) o.page_bg = cssColor(v.pageBg); if (v.status !== undefined) o.status = v.status; return o; };
  const record = async (m, id) => (m === 'lead' ? self.getCrmLead(id) : m === 'contact' ? self.getCrmContact(id) : m === 'account' ? self.getCrmAccount(id) : m === 'deal' ? self.getCrmDeal(id) : (await self.listCrmOpportunities()).find((o) => o.id === id) || Promise.reject(new Error('Opportunity not found.')));
  const sig = async (u) => ((ok(await sb.from('crm_user_signatures').select('html').eq('user_id', u.id).maybeSingle()) || {}).html || '');
  async function merged(u, t, recordId) { const row0 = recordId ? await record(t.module, recordId) : null; const cfg = await self.getCrmSettings();
    const r = renderTemplate(t, row0, cfg, { firstName: u.firstName, lastName: u.lastName, email: u.email, phone: u.phone, role: u.role }, await sig(u));
    return { ...r, to: row0 ? row0.email || '' : '', recordName: row0 ? row0.name || '' : '', attachments: t.attachments || [], template: { id: t.id, name: t.name, module: t.module, moduleLabel: moduleLabel(t.module) }, sendNote: GMAIL_NOTE }; }
  const api = {
    async listCrmEmailFolders() { const u = await who(); const fs = await folders();
      const slim = ok(await sb.from('crm_email_templates').select('folder_id, personal_owner, retired_at')) || [];
      const counts = folderCounts(slim, fs.map((f) => f.id), personalFolderId(u.id));
      return { canCreate: !!u.isAdmin, folders: [...fs.map((f) => ({ id: f.id, name: f.name, kind: 'shared', count: counts.shared[f.id] || 0 })), { id: personalFolderId(u.id), name: `${u.firstName || ''} ${u.lastName || ''}`.trim(), kind: 'personal', count: counts.personal }] }; },
    async createCrmEmailFolder(name) { await who(); return camel(await one(sb.from('crm_email_folders').insert({ name: cleanFolderName(name) }))); },
    async renameCrmEmailFolder(id, name) { await who(); return camel(await one(sb.from('crm_email_folders').update({ name: cleanFolderName(name) }).eq('id', id))); },
    async listCrmEmailTemplates() { const u = await who();
      const [fs, fv, people, rows, links] = await Promise.all([folders(), favIds(u), self.listCrmAssignees().catch(() => []),
        ok(await sb.from('crm_email_templates').select('id, name, module, folder_id, personal_owner, subject, kind, status, retired_at, created_by, created_at, modified_by, modified_at')) || [],
        ok(await sb.from('crm_email_template_files').select('template_id, attachment_id, attached_at, detached_at')) || []]);
      const nameOf = (id) => { const p = (people || []).find((z) => z.id === id); return p ? p.name : ''; };
      const byTpl = new Map();
      links.forEach((l) => { const list = byTpl.get(l.template_id) || []; list.push(l); byTpl.set(l.template_id, list); });
      return rows.map((t) => { const fid = folderIdOf(t); const atts = (byTpl.get(t.id) || []).map((l) => ({ id: l.attachment_id, name: '', size: 0, mimeType: '', attachedAt: l.attached_at, detached: !!l.detached_at, detachedAt: l.detached_at }));
        return { id: t.id, name: t.name, module: t.module, moduleLabel: moduleLabel(t.module), folderId: fid, folderName: isPersonalFolder(fid) ? (u.id === t.personal_owner ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : 'Personal') : (fs.find((z) => z.id === fid) || {}).name || '',
          personal: isPersonalFolder(fid), subject: t.subject, kind: t.kind, body: '', blocks: [], pageBg: '', status: t.status, retired: !!t.retired_at, retiredAt: t.retired_at,
          createdBy: t.created_by, createdAt: t.created_at, modifiedBy: t.modified_by, modifiedAt: t.modified_at, createdByName: nameOf(t.created_by), modifiedByName: nameOf(t.modified_by),
          favorite: fv.includes(t.id), canEdit: !crmReadOnly(u) && (u.isAdmin || t.created_by === u.id), attachments: atts.filter((a) => !a.detached), detachedAttachments: atts.filter((a) => a.detached), stats: { opened: null, bounced: null, clicked: null } }; }); },
    async getCrmEmailTemplate(id) { const u = await who(); return out(u, await row(id), await folders(), await favIds(u)); },
    async createCrmEmailTemplate(v = {}) { const u = await who(); if (!MODULE_CODES.includes(v.module)) throw new Error(MODULE_CHOICE);
      const place = where(u, v.folderId); const t = await one(sb.from('crm_email_templates').insert({ module: v.module, kind: v.kind === 'builder' ? 'builder' : 'html', ...(await fitted(u, tIn(v))), ...place })); return out(u, t, await folders(), []); },
    async updateCrmEmailTemplate(id, v = {}) { const u = await who(); const o = tIn(v); if (v.folderId !== undefined) Object.assign(o, where(u, v.folderId)); await fitted(u, o);
      return out(u, await one(sb.from('crm_email_templates').update(o).eq('id', id)), await folders(), await favIds(u)); },
    async duplicateCrmEmailTemplate(id, { name, folderId, module } = {}) { const u = await who();
      if (crmReadOnly(u)) throw new Error('The Processor has read-only access to the CRM.');
      if (name != null && !String(name).trim()) throw new Error('Template Name is required.');
      const mod = module == null || String(module).trim() === '' ? '' : String(module);
      if (mod && !MODULE_CODES.includes(mod)) throw new Error(MODULE_CHOICE);
      const s = await row(id);
      const use = mod || s.module;
      if (!MODULE_CODES.includes(use)) throw new Error(MODULE_CHOICE);
      const wanted = folderId !== undefined ? folderId : (s.personal_owner ? personalFolderId(s.personal_owner) : s.folder_id);
      let place; try { place = where(u, wanted); } catch (err) { if (folderId !== undefined) throw err; place = where(u, personalFolderId(u.id)); }
      const t = await one(sb.from('crm_email_templates').insert({ name: (name == null || !String(name).trim() ? `Copy of ${s.name}` : String(name).trim()).slice(0, 120), module: use, kind: s.kind, subject: s.subject, body: s.body, blocks: s.blocks, page_bg: s.page_bg, status: s.status, copied_from: s.id, created_by: u.id, ...place }));
      try { await copyTemplateFiles(s.id, t.id); }
      catch (err) { if (err && !err.templateId) err.templateId = t.id; throw err; }
      return out(u, t, await folders(), []); },
    async retireCrmEmailTemplate(id, retired = true) { const u = await who(); return out(u, await one(sb.from('crm_email_templates').update({ retired_at: retired ? new Date().toISOString() : null }).eq('id', id)), await folders(), await favIds(u)); },
    // One update for every selected id. The database keeps a row the person cannot edit. Those are named afterwards.
    async moveCrmEmailTemplates(ids, folderId) {
      const u = await who(); if (crmReadOnly(u)) throw new Error('The Processor has read-only access to the CRM.');
      const unique = bulkIds(ids); const place = where(u, folderId); let moved = [];
      try { moved = ok(await sb.from('crm_email_templates').update(place).in('id', unique).select('id, name')) || []; }
      catch (err) { bulkStop(err, 'moved'); }
      return { moved: moved.map((r) => ({ id: r.id, name: r.name })), failed: await bulkMisses(unique, moved) };
    },
    // One delete for every selected id. File links and favorites go with the template. The stored file row stays.
    async deleteCrmEmailTemplates(ids) {
      const u = await who(); if (crmReadOnly(u)) throw new Error('The Processor has read-only access to the CRM.');
      const unique = bulkIds(ids); let gone = [];
      try { gone = ok(await sb.from('crm_email_templates').delete().in('id', unique).select('id, name')) || []; }
      catch (err) { bulkStop(err, 'deleted'); }
      return { deleted: gone.map((r) => ({ id: r.id, name: r.name })), failed: await bulkMisses(unique, gone) };
    },
    async setCrmTemplateFavorite(id, on2 = true) { const u = await who(); ok(await sb.from('crm_email_favorites').upsert({ user_id: u.id, template_id: id, on: !!on2 })); return { favorite: !!on2 }; },
    async addCrmTemplateAttachment() { on(); throw new Error('CRM attachments are not set up on this portal yet.'); },
    async detachCrmTemplateAttachment(id, fileId, detached = true) { const u = await who(); ok(await sb.from('crm_email_template_files').update({ detached_at: detached ? new Date().toISOString() : null }).eq('template_id', id).eq('attachment_id', fileId));
      return out(u, await row(id), await folders(), await favIds(u)); },
    async getCrmEmailSettings() { const u = await who(); const primary = String(u.email || '').toLowerCase(); return { primary, aliases: [], from: primary ? [primary] : [], sendNote: GMAIL_NOTE }; },
    async saveCrmEmailAliases() { await who(); throw new Error('From aliases are not stored on this portal yet. Your email signature can still be saved.'); },
    async getCrmSignature() { const u = await who(); const s = ok(await sb.from('crm_user_signatures').select('*').eq('user_id', u.id).maybeSingle()) || {}; return { html: s.html || '', modifiedAt: s.modified_at || null }; },
    async uploadCrmEmailImage(file) { const u = await who(); return storeImage(u, file); },
    async saveCrmSignature(h) { const u = await who(); const body = await fitHtml(sanitizeHtml(h || ''), SIGNATURE_LIMIT, (file) => storeImage(u, file), 'signature'); const r = await one(sb.from('crm_user_signatures').upsert({ user_id: u.id, html: body })); return { html: r.html, modifiedAt: r.modified_at }; },
    async crmMergeFields(module) { await who(); return mergeFieldsFor(module, await self.getCrmSettings()); },
    async previewCrmEmail({ templateId = '', draft = null, recordId = '' } = {}) { const u = await who();
      const t = templateId ? await this.getCrmEmailTemplate(templateId) : { ...draft, body: sanitizeHtml(draft.body || ''), blocks: cleanBlocks(draft.blocks || []), attachments: [] }; return merged(u, t, recordId); },
    async listCrmTemplatesFor(entity) { const all = await this.listCrmEmailTemplates(); return all.filter((t) => t.module === entity && !t.retired && t.status === 'active').sort((a, b) => a.name.localeCompare(b.name)); },
    async composeCrmEmail(templateId, entity, recordId) { const u = await who(); const t = await this.getCrmEmailTemplate(templateId);
      if (t.retired) throw new Error('This template is retired.'); if (t.status !== 'active') throw new Error('This template is a draft; save it (Save Now) before using it.');
      if (entity && entity !== t.module) throw new Error(`This template is for ${moduleLabel(t.module)}.`); return merged(u, t, recordId); },
    async logCrmEmailDraft(templateId, entity, recordId) { const m = await this.composeCrmEmail(templateId, entity, recordId);
      return self.logCrmActivity({ entity, entityId: recordId, kind: 'email', subject: `Email drafted (not sent): ${m.subject}`.slice(0, 200), body: `From template "${m.template.name}". Nothing was sent.\n\n${m.text}`.slice(0, 4000), occurredOn: localDate() }); },
    async sendCrmTestEmail() { on(); throw new Error(GMAIL_NOTE); },
  };
  return api;
}
