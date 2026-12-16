/* [SUPABASE] CRM methods for supabase-adapter.js (John, Nov 2; Zoho-style update with migration 24; CRM Settings + custom fields with migration 25). Same names / shapes as mock-part-crm.js.
 * NOT run against a hosted project (best effort; the mock adapter is the tested one). Two switches must both be on: the browser flag
 * (features.js, CLA_PORTAL_CONFIG.features.crm, OFF in supabase mode) and the database switch (private.features 'crm', migration 22).
 * With the browser flag off every method refuses before calling the database. Meetings never send invitations; nothing is emailed. */
import { CRM_OFF } from './features.js?v=202611070139';
import { assertUploadSize, mapUploadError } from './upload-limit.js?v=202611312900';
import { canUseCrm, crmReadOnly, orderTotals, normTags, crmStageLabel, LINK_KEYS, taskOpen, meetingOpen, localStamp, entityLabel, TASK_CLOSED, companyKey } from './crm.js?v=202612161400';
import { localDate, runsOrders as runsOrdersCI, MAX_UPLOAD_BYTES, ALLOWED_UPLOAD_EXT } from './constants.js?v=202612080470';
import { uploadBytes, uploadFileName, storageKeyName } from './upload-bytes.js?v=202612151120';
import { ensureSettings, activeFields, cleanCustomValue, cleanLabel, gatherCustom } from './crm-config.js?v=202612161400';
import { crmTemplatesSupabase } from './supabase-crm-templates.js?v=202612161400';
import { crmCallsSupabase } from './supabase-crm-calls.js?v=202612161400';
import { withDealName, cleanUiModule, cleanUiPrefs } from './crm-columns.js?v=202612161400';
import { dealStageOf } from './crm-analytics.js?v=202612161400';
import { applyOrderFields } from './crm-deal-order-fields.js?v=202612021300';
import { normalizeDealParties } from './crm-templates.js?v=202612161400';
import { crmJanineSupabase } from './supabase-crm-janine.js?v=202612161400';
import { crmSurfaceSupabase } from './supabase-crm-surface.js?v=202612161400';
import { contactTypeSaveError } from './contact-insert.js?v=202612080470';
import { propertyAddressOf } from './nov5-rules.js?v=202612161400';

export function crmSupabase({ sb, ok, camel, me, flags }) {
  const on = () => { if (!flags.crm) throw new Error(CRM_OFF); };
  const raiseType = (e) => { const mapped = contactTypeSaveError(e); if (mapped) throw mapped; throw e; };
  const rpc = async (n, args) => { on(); try { return ok(await sb.rpc(n, args || {})); } catch (e) { raiseType(e); } };
  const nameOf = (people, id) => (people.find((o) => o.id === id) || {}).name || '';
  let ownersCache = null; let ownersFlight = null;
  const owners = () => {
    if (ownersCache) return Promise.resolve(ownersCache);
    if (!ownersFlight) ownersFlight = (async () => {
      try {
        const rows = (ok(await sb.rpc('crm_owners')) || []).map((o) => ({ id: o.id, name: o.name, role: o.role }));
        ownersCache = rows; return rows;
      } catch (e) { ownersFlight = null; throw e; }
    })();
    return ownersFlight;
  };
  // The picker is only people who can own a record. A record kept from before the tick still shows that person's name.
  const named = async (people, ids) => {
    const have = new Set((people || []).map((p) => p.id));
    const missing = [...new Set((ids || []).filter((id) => id && !have.has(id)))];
    if (!missing.length) return people || [];
    try {
      const extra = (ok(await sb.rpc('crm_owner_labels', { p_ids: missing })) || []).map((o) => ({ id: o.id, name: o.name, role: o.role || '' }));
      return (people || []).concat(extra);
    } catch { return people || []; }
  };
  // One staff read, even when the deal page asks for names from several lists at once.
  let staffCache = null; let staffFlight = null;
  const staff = () => {
    if (staffCache) return Promise.resolve(staffCache);
    if (!staffFlight) staffFlight = (async () => {
      try {
        const rows = (ok(await sb.rpc('crm_assignees')) || []).map((o) => ({ id: o.id, name: o.name, role: o.role }));
        staffCache = rows; return rows;
      } catch (e) { staffFlight = null; throw e; }
    })();
    return staffFlight;
  };
  // A save should not wait on the staff-name list. A warm cache is used. A cold cache is started and the signed-in person's name is used for this row.
  let signedInPerson = null;
  const rememberPerson = (u) => {
    if (u && u.id) signedInPerson = { id: u.id, name: u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim(), role: u.role || '' };
    return u;
  };
  // A save must not wait on a cold sign-in check. The person is already known from opening the page.
  // A warm cache is used. A cold lookup that does not answer immediately is left running, and the row still comes back.
  const namedSave = async (row) => {
    if (staffCache) return actOut(row, staffCache);
    staff().catch(() => {});
    let person = signedInPerson;
    if (!person) {
      const raced = await Promise.race([
        me().then((u) => ({ u })).catch(() => ({ u: null })),
        new Promise((resolve) => setTimeout(() => resolve({ slow: true }), 0)),
      ]);
      if (raced && raced.u) person = rememberPerson(raced.u) && signedInPerson;
    }
    return actOut(row, person && person.id ? [person] : []);
  };
  const blank = (v) => (v === '' || v === undefined ? null : v);
  const num = (v) => (v == null || String(v).trim() === '' ? null : String(v).replace(/[$,\s%]/g, ''));
  const linksIn = (v) => { const l = {}; LINK_KEYS.forEach((k) => { const x = v.links && v.links[k] !== undefined ? v.links[k] : v['links.' + k]; if (x != null && String(x).trim()) l[k] = String(x).trim(); }); return l; };
  const hasLinks = (v) => !!v.links || LINK_KEYS.some((k) => v['links.' + k] !== undefined);
  // person (Zoho) fields: screen names -> lead columns (the client RPCs take the screen names directly)
  const PERSON = [['roleInCompany', 'role_in_company'], ['title', 'title'], ['mobile', 'mobile'], ['assistant', 'assistant'], ['asstPhone', 'asst_phone'], ['licenseNo', 'license_no'],
    ['zillowUrl', 'zillow_url'], ['street', 'crm_street'], ['city', 'crm_city'], ['state', 'crm_state'], ['zip', 'crm_zip'], ['county', 'crm_county']];
  const personOut = (r) => ({ roleInCompany: r.role_in_company || '', title: r.title || '', mobile: r.mobile || '', assistant: r.assistant || '', asstPhone: r.asst_phone || '',
    agentSplit: r.agent_split == null ? null : Number(r.agent_split), licenseNo: r.license_no || '', salesVolumeLastYear: r.sales_volume_last_year == null ? null : Number(r.sales_volume_last_year),
    dealsClosedLastYear: r.deals_closed_last_year, zillowUrl: r.zillow_url || '', street: r.crm_street || '', city: r.crm_city || '', state: r.crm_state || '', zip: r.crm_zip || '', county: r.crm_county || '', links: r.links || {} });
  const leadRow = (l, os) => ({ ...camel(l), ...personOut(l), name: `${l.first_name} ${l.last_name}`.trim(), ownerName: nameOf(os, l.owner_id), converted: !!l.converted_at, archived: !!l.archived_at,
    leadSource: l.source, relationshipStatus: l.status, description: l.notes, accountId: l.account_id || null, accountName: l.account_id ? l.company : '', companyText: l.account_id ? '' : l.company });
  const contactRow = (c) => ({ ...c, stageLabel: crmStageLabel(c.stage) });
  const linkOf = (e, id) => (e === 'opportunity' ? '#/crm/pipeline' : e === 'deal' ? `#/crm/deals/${id}` : `#/crm/${e === 'lead' ? 'leads' : e === 'contact' ? 'contacts' : 'accounts'}/${id}`);
  // Home My Tasks (Janine, Feedback 29). Contact Name is the record the task was created under: lead, client, company, or deal.
  // The activity row stores that id, not the name, and entity_id is not a foreign key, so the activities read cannot embed it.
  // One primary-key read per table this list actually uses. A lead-only list is one extra read. Never one read per task.
  const personName = (r) => `${r.first_name || ''} ${r.last_name || ''}`.trim();
  const PARTY_READ = {
    lead: { table: 'crm_leads', cols: 'id, first_name, last_name', name: personName },
    contact: { table: 'contacts', cols: 'id, first_name, last_name', name: personName },
    account: { table: 'crm_accounts', cols: 'id, name', name: (r) => String(r.name || '').trim() },
    deal: { table: 'deals', cols: 'id, street, city, state, zip', name: (r) => propertyAddressOf(r) },
  };
  const taskRecordLink = (e, id) => (e === 'deal' ? `#/crm/deals/${id}` : (e === 'lead' || e === 'contact' || e === 'account') ? linkOf(e, id) : '');
  const taskPartyNames = async (raw) => {
    const want = new Map();
    (raw || []).forEach((a) => { if (!PARTY_READ[a.entity] || !a.entity_id) return; if (!want.has(a.entity)) want.set(a.entity, new Set()); want.get(a.entity).add(a.entity_id); });
    const names = new Map();
    await Promise.all([...want.entries()].map(async ([entity, ids]) => {
      const spec = PARTY_READ[entity];
      try {
        const found = ok(await sb.from(spec.table).select(spec.cols).in('id', [...ids])) || [];
        found.forEach((r) => { const name = spec.name(r); if (r.id && name) names.set(entity + ':' + r.id, name); });
      } catch { /* a missed name leaves the cell blank; the task list still opens */ }
    }));
    return names;
  };
  const taskWithParty = (t, names) => { const name = names.get(t.entity + ':' + t.entityId) || ''; if (!name) return t; const link = taskRecordLink(t.entity, t.entityId); if (!link) return t; return { ...t, relatedTo: name, relatedLink: link, contactName: name, contactLink: link }; };
  const actOut = (a, ppl) => { const now = localStamp(); const r = camel(a);
    return { ...r, ownerName: nameOf(ppl, r.ownerId), createdByName: nameOf(ppl, r.createdBy), modifiedByName: nameOf(ppl, r.modifiedBy), hostName: nameOf(ppl, r.hostId),
      startsAt: r.startsAt ? String(r.startsAt).slice(0, r.allDay ? 10 : 16) : null, endsAt: r.endsAt ? String(r.endsAt).slice(0, r.allDay ? 10 : 16) : null,
      reminderAt: r.reminderAt ? String(r.reminderAt).slice(0, 16) : null, parentLabel: entityLabel(r.entity), parentLink: linkOf(r.entity, r.entityId),
      open: r.kind === 'task' ? taskOpen(r) : r.kind === 'meeting' ? meetingOpen({ ...r, startsAt: String(r.startsAt || '').slice(0, 16), endsAt: String(r.endsAt || '').slice(0, 16) }, now) : false,
      overdue: r.kind === 'task' && taskOpen(r) && !!r.dueDate && r.dueDate < localDate(), reminderDue: r.kind === 'task' && taskOpen(r) && !!r.reminder && !!r.reminderAt && String(r.reminderAt).slice(0, 16) <= now,
      participants: (r.participants || []).map((p) => { const [type, id] = p.split(':'); return { key: p, type, id, name: type === 'user' ? nameOf(ppl, id) : '', label: type === 'user' ? 'User' : entityLabel(type), link: type === 'user' ? '' : linkOf(type, id) }; }) }; };
  const acts = async (pairs) => { const rows = []; for (const [e, id] of pairs) rows.push(...(ok(await sb.from('crm_activities').select('*').eq('entity', e).eq('entity_id', id)) || []));
    const ppl = await staff(); return rows.map((a) => actOut(a, ppl)).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))); };
  // One read of crm_attachments per parent record (a client also reads the lead it came from).
  // Rows with note_id stay on that note. They are not asked for again, one note at a time.
  // Until note_id exists, the same read is tried once without it and the paperclip stays off.
  const missingNoteColumn = (err) => { const msg = String(err && err.message || err || ''); return /note_id/i.test(msg) && /column|schema cache|does not exist|could not find/i.test(msg); };
  const attachmentPack = async (pairs) => {
    const rows = []; let ready = true;
    const withNote = 'id, entity, entity_id, note_id, name, mime_type, size, uploaded_by, created_at';
    const plain = 'id, entity, entity_id, name, mime_type, size, uploaded_by, created_at';
    for (const [e, id] of pairs) {
      let data;
      try { data = ok(await sb.from('crm_attachments').select(ready ? withNote : plain).eq('entity', e).eq('entity_id', id)) || []; }
      catch (err) {
        if (!(ready && missingNoteColumn(err))) throw err;
        ready = false;
        data = ok(await sb.from('crm_attachments').select(plain).eq('entity', e).eq('entity_id', id)) || [];
      }
      rows.push(...(Array.isArray(data) ? data : []));
    }
    const ppl = await staff();
    const shaped = camel(rows).map((f) => ({ ...f, uploadedByName: nameOf(ppl, f.uploadedBy) }));
    const noteFiles = shaped.filter((f) => f.noteId).map((f) => ({ id: f.id, noteId: f.noteId, name: f.name, mimeType: f.mimeType, size: f.size, uploadedByName: f.uploadedByName, createdAt: f.createdAt }));
    return { attachments: shaped.filter((f) => !f.noteId), noteFiles, noteFilesReady: ready };
  };
  const NOTE_FILE_OFF = 'Attaching a file to a note is not available yet.';
  const noteFileByte = async (blob, mime) => {
    if (typeof blob === 'string') return `data:${mime || 'application/octet-stream'};base64,${btoa(blob)}`;
    if (!blob || typeof blob.arrayBuffer !== 'function') throw new Error('That file could not be opened. Try again.');
    const buf = new Uint8Array(await blob.arrayBuffer()); let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return `data:${mime || 'application/octet-stream'};base64,${btoa(bin)}`;
  };
  const invited = async (e, id) => { const ppl = await staff(); return (await rpc('crm_invited_meetings', { p_entity: e, p_id: id })).map((a) => actOut(a, ppl)); };
  const leadIn = (v) => { const o = {}; [['firstName', 'first_name'], ['lastName', 'last_name'], ['company', 'company'], ['email', 'email'], ['phone', 'phone'], ...PERSON]
    .forEach(([k, c]) => { if (v[k] != null) o[c] = String(v[k]).trim(); }); if (v.email != null) o.email = String(v.email).trim().toLowerCase(); if (o.crm_state) o.crm_state = o.crm_state.toUpperCase();
    const src = v.leadSource !== undefined ? v.leadSource : v.source; if (src != null) o.source = src; const st = v.relationshipStatus !== undefined ? v.relationshipStatus : v.status; if (st != null) o.status = st;
    const d = v.description !== undefined ? v.description : v.notes; if (d != null) o.notes = d;
    if (v.agentSplit !== undefined) o.agent_split = num(v.agentSplit); if (v.salesVolumeLastYear !== undefined) o.sales_volume_last_year = num(v.salesVolumeLastYear);
    if (v.dealsClosedLastYear !== undefined) o.deals_closed_last_year = num(v.dealsClosedLastYear); if (hasLinks(v)) o.links = linksIn(v);
    if (v.contactType !== undefined) o.contact_type = blank(v.contactType); if (v.ownerId !== undefined) o.owner_id = blank(v.ownerId);
    if (v.accountId !== undefined) { o.account_id = blank(v.accountId); delete o.company; }   // Janine, Nov 3: Company lookup (migration 37 sets the name)
    if (v.zillowUrl !== undefined && hasLinks(v) && !o.links.zillowProfile && o.zillow_url) o.links.zillowProfile = o.zillow_url; return o; };
  const contactIn = (v) => { const p = {}; Object.entries(v).forEach(([k, x]) => { if (!k.startsWith('links.')) p[k] = x; }); if (hasLinks(v)) p.links = linksIn(v); if (p.tags !== undefined) p.tags = normTags(p.tags); return p; };
  const accIn = (v) => { const o = {}; ['name', 'kind', 'phone', 'website', 'city', 'state', 'notes'].forEach((k) => { if (v[k] != null) o[k] = String(v[k]).trim(); }); if (v.ownerId !== undefined) o.owner_id = blank(v.ownerId); return o; };
  const oppIn = (v) => { const o = {}; if (v.name != null) o.name = String(v.name).trim(); if (v.stage != null) o.stage = v.stage; if (v.notes != null) o.notes = v.notes;
    [['contactId', 'contact_id'], ['accountId', 'account_id'], ['ownerId', 'owner_id'], ['expectedClose', 'expected_close']].forEach(([k, c]) => { if (v[k] !== undefined) o[c] = blank(v[k]); });
    if (v.estVolume !== undefined) o.est_volume = blank(String(v.estVolume).replace(/[$,]/g, '')); return o; };
  const yes = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
  const taskIn = (v, create) => { const o = {}; if (v.subject != null) o.subject = String(v.subject).trim(); if (v.dueDate !== undefined) o.due_date = blank(v.dueDate);
    if (v.status != null) o.status = v.status; if (v.priority != null) o.priority = v.priority; const d = v.description !== undefined ? v.description : v.body; if (d != null) o.body = d;
    if (v.ownerId !== undefined) o.owner_id = blank(v.ownerId);
    if (create || v.reminder !== undefined) { o.reminder = yes(v.reminder); o.reminder_at = o.reminder ? blank(v.reminderAt) : null; }
    if (create || v.repeat !== undefined || v.repeatEvery !== undefined) { const r = v.repeat !== undefined ? yes(v.repeat) : !!v.repeatEvery; o.repeat_every = r ? v.repeatEvery || 'weekly' : ''; o.repeat_until = r ? blank(v.repeatUntil) : null; }
    return o; };
  const meetingIn = (v, create) => { const o = {}; const t = v.title !== undefined ? v.title : v.subject; if (t != null) o.subject = String(t).trim(); if (v.location != null) o.location = v.location;
    if (create || v.allDay !== undefined) o.all_day = yes(v.allDay); if (v.from !== undefined) o.starts_at = blank(v.from); if (v.to !== undefined) o.ends_at = blank(v.to);
    if (v.meetingType != null) o.meeting_type = v.meetingType; if (v.hostId !== undefined) o.host_id = blank(v.hostId); const d = v.description !== undefined ? v.description : v.body; if (d != null) o.body = d;
    if (v.participants !== undefined) o.participants = (Array.isArray(v.participants) ? v.participants : String(v.participants || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
    return o; };
  const one = async (q) => { try { return ok(await q.select('*').single()); } catch (e) { raiseType(e); } };
  // TEST CRM tables have no last-activity column. List filters still offer Last Activity Time, filled from crm_activities.
  const withActivity = async (rows, entity) => {
    const ids = (rows || []).map((r) => r && r.id).filter(Boolean);
    const best = new Map();
    const failed = new Set();
    const chunks = [];
    for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
    // A long list is many requests. Twelve at a time, so those CORS preflights run together instead of in waves of six.
    const ACTIVITY_AT_ONCE = 12;
    for (let i = 0; i < chunks.length; i += ACTIVITY_AT_ONCE) {
      await Promise.all(chunks.slice(i, i + ACTIVITY_AT_ONCE).map(async (chunk) => {
        try {
          // Chunks stay under 8 KB. The newest stamp's created_by is Last Activity By.
          const acts = ok(await sb.from('crm_activities').select('entity_id,occurred_on,created_at,created_by').eq('entity', entity).in('entity_id', chunk)) || [];
          acts.forEach((a) => { const stamp = a.occurred_on || a.created_at || ''; const prev = best.get(a.entity_id); if (!prev || String(stamp) > String(prev.stamp)) best.set(a.entity_id, { stamp, by: a.created_by || null }); });
        } catch { chunk.forEach((id) => failed.add(id)); }
      }));
    }
    return (rows || []).map((r) => {
      if (failed.has(r.id)) return { ...r, lastActivityAt: null, lastActivityBy: null };
      const hit = best.get(r.id);
      return { ...r, lastActivityAt: (hit && hit.stamp) || r.lastActivityAt || null, lastActivityBy: (hit && hit.by) || r.lastActivityBy || null };
    });
  };
  // One read for the whole list. A missing function (the database file is not applied yet) leaves the six fields blank.
  // The first failure is remembered for this visit so later lists do not ask again.
  let orderFieldsOff = false;
  const orderFieldRows = async () => {
    if (orderFieldsOff) return [];
    try {
      let raw = await rpc('crm_deal_order_fields');
      if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = []; } }
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      if (e && e.message === CRM_OFF) throw e;
      orderFieldsOff = true;
      return [];
    }
  };
  const withOrderFields = (rows, extra) => {
    const by = new Map((extra || []).filter((r) => r && r.id).map((r) => [r.id, r]));
    return (rows || []).map((r) => applyOrderFields(r, by.get(r.id)));
  };
  // ---------- CRM Settings (migration 25) ----------
  let settingsCache = null;
  const settingsRaw = async () => { if (!settingsCache) settingsCache = ensureSettings(await rpc('crm_settings')); return settingsCache; };
  const dropSettings = () => { settingsCache = null; };
  // custom values from a form ({custom: {...}} and / or 'cf.<id>' keys), cleaned like the mock; the database checks them again
  const customIn = async (entity, v) => { const given = gatherCustom(v); if (!Object.keys(given).length) return null;
    const out = {}; activeFields(await settingsRaw(), entity).forEach((f) => { if (Object.prototype.hasOwnProperty.call(given, f.id)) out[f.id] = cleanCustomValue(f, given[f.id]); }); return out; };
  const withCustom = async (entity, o, v) => { const c = await customIn(entity, v); if (c) o.custom = c; return o; };
  const noCf = (v) => { const o = {}; Object.entries(v).forEach(([k, x]) => { if (!k.startsWith('cf.')) o[k] = x; }); return o; };
  const opts = async (key) => ok(await sb.from('crm_picklist_options').select('*').eq('list_key', key).order('position')) || [];   // a list key or 'cf:<field id>'
  const optOut = (o) => ({ value: o.value, label: o.label, retired: !!o.retired });
  // Lead or client name for one task. Primary key only. A failure leaves the name blank; the task still opens.
  const taskPersonName = async (entity, id) => {
    if ((entity !== 'lead' && entity !== 'contact') || !id) return '';
    const table = entity === 'lead' ? 'crm_leads' : 'contacts';
    try {
      const row = ok(await sb.from(table).select('first_name,last_name').eq('id', id).maybeSingle());
      return row ? `${row.first_name || ''} ${row.last_name || ''}`.trim() : '';
    } catch { return ''; }
  };
  const withTaskPerson = async (task) => {
    if (!task || task.parentName || task.contactName || (task.entity !== 'lead' && task.entity !== 'contact')) return task;
    const name = await taskPersonName(task.entity, task.entityId);
    if (!name) return task;
    return { ...task, parentName: name, contactName: name, contactLink: task.parentLink || '' };
  };
  const swap = async (table, rows, i, j, match) => { if (i < 0 || j < 0 || j >= rows.length) return;
    const a = rows[i].position; let b = rows[j].position; if (a === b) b += 1;
    ok(await match(sb.from(table).update({ position: b }), rows[i])); ok(await match(sb.from(table).update({ position: a }), rows[j])); };
  const fieldRow = (f) => ({ id: f.id, entity: f.entity, label: f.label, type: f.type, required: f.required, section: f.section, position: f.position, showInList: f.show_in_list, archivedAt: f.archived_at });
  const api = {
    async getCrmSettings() { return settingsRaw(); },
    async addCrmOption(key, label) { on(); dropSettings(); const l = cleanLabel(label, 'The option'); const list = await opts(key);
      const same = list.find((o) => o.label.toLowerCase() === l.toLowerCase());
      if (same) { if (!same.retired) throw new Error(`"${same.label}" is already in the list.`); return optOut(await one(sb.from('crm_picklist_options').update({ retired: false }).eq('list_key', key).eq('value', same.value))); }
      let value = l; let n = 2; while (list.some((o) => o.value === value)) value = `${l} #${n++}`;
      return optOut(await one(sb.from('crm_picklist_options').insert({ list_key: key, value, label: l }))); },
    async renameCrmOption(key, value, label) { on(); dropSettings(); return optOut(await one(sb.from('crm_picklist_options').update({ label: cleanLabel(label, 'The option') }).eq('list_key', key).eq('value', value))); },
    async retireCrmOption(key, value, retired = true) { on(); dropSettings(); return optOut(await one(sb.from('crm_picklist_options').update({ retired: !!retired }).eq('list_key', key).eq('value', value))); },
    async moveCrmOption(key, value, to) { on(); dropSettings(); const list = await opts(key); const i = list.findIndex((o) => o.value === value);
      await swap('crm_picklist_options', list, i, to === 'up' ? i - 1 : i + 1, (q, r) => q.eq('list_key', key).eq('value', r.value)); return (await opts(key)).map(optOut); },
    async createCrmField(v = {}) { dropSettings(); const options = Array.isArray(v.options) ? v.options : String(v.options || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      const id = await rpc('crm_create_field', { p: { entity: v.entity, label: v.label, type: v.type, required: v.required === true || v.required === 'on' || v.required === '1', section: v.section || '',
        showInList: v.showInList === undefined ? true : v.showInList === true || v.showInList === 'on' || v.showInList === '1', options } });
      return fieldRow(ok(await sb.from('crm_custom_fields').select('*').eq('id', id).single())); },
    async updateCrmField(id, v = {}) { on(); dropSettings(); const o = {}; if (v.label !== undefined) o.label = cleanLabel(v.label, 'The field'); if (v.required !== undefined) o.required = v.required === true || v.required === 'on' || v.required === '1';
      if (v.section !== undefined) o.section = v.section; if (v.showInList !== undefined) o.show_in_list = v.showInList === true || v.showInList === 'on' || v.showInList === '1';
      if (v.type !== undefined) o.type = v.type; return fieldRow(await one(sb.from('crm_custom_fields').update(o).eq('id', id))); },
    async archiveCrmField(id, archived = true) { on(); dropSettings(); return fieldRow(await one(sb.from('crm_custom_fields').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id))); },
    async moveCrmField(id, to) { on(); dropSettings(); const f = ok(await sb.from('crm_custom_fields').select('*').eq('id', id).single());
      const list = ok(await sb.from('crm_custom_fields').select('*').eq('entity', f.entity).is('archived_at', null).order('position')) || []; const i = list.findIndex((z) => z.id === id);
      await swap('crm_custom_fields', list, i, to === 'up' ? i - 1 : i + 1, (q, r) => q.eq('id', r.id)); return fieldRow(f); },
    async setCrmBuiltinField(scope, key, v = {}) { on(); dropSettings(); const o = {}; if (v.hidden !== undefined) o.hidden = !!v.hidden && v.hidden !== '0'; if (v.required !== undefined) o.required = !!v.required && v.required !== '0';
      const r = await one(sb.from('crm_field_settings').update(o).eq('scope', scope).eq('key', key)); return { hidden: r.hidden, required: r.required }; },
    async crmMe() { on(); const u = rememberPerson(await me()); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.');
      return { email: u.email || '', canEdit: !crmReadOnly(u), canConfigure: !!u.isAdmin, role: u.role, isAdmin: !!u.isAdmin, id: u.id, name: u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim(), scope: u.isAdmin || runsOrdersCI(u) ? 'all' : u.role === 'Sales Team' ? 'team' : 'own' }; },
    async listCrmOwners() { on(); return owners(); },
    async listCrmAssignees() { on(); return staff(); },
    async listCrmUsers() { on(); return staff(); },   // participants: the CLA staff the caller can pick (other users can be added by an Admin later)
    async listCrmLeads() { on(); const rows = ok(await sb.from('crm_leads').select('*')) || [];
      const [os, stamped] = await Promise.all([owners().then((p) => named(p, rows.map((l) => l.owner_id))), withActivity(rows, 'lead')]);
      return stamped.map((l) => leadRow(l, os)); },
    async getCrmLead(id) { on();
      // Files, notes, and invited meetings need only the id, so they leave with the lead row.
      // The owner name still waits for that row. A missing lead, or an earlier failure, ignores a read that already started.
      const swallow = (p) => { if (p && typeof p.catch === 'function') p.catch(() => {}); };
      const leadP = sb.from('crm_leads').select('*').eq('id', id).maybeSingle();
      const packedP = attachmentPack([['lead', id]]);
      const actsP = acts([['lead', id]]);
      const invitedP = invited('lead', id);
      swallow(packedP); swallow(actsP); swallow(invitedP);
      const l = ok(await leadP); if (!l) throw new Error('Lead not found.');
      const os = await named(await owners(), [l.owner_id]);
      const packed = await packedP;
      const activities = await actsP;
      const invitedMeetings = await invitedP;
      return { ...leadRow(l, os), activities, invitedMeetings, attachments: packed.attachments, noteFiles: packed.noteFiles, noteFilesReady: packed.noteFilesReady }; },
    async createCrmLead(v) { on(); const row = await one(sb.from('crm_leads').insert(await withCustom('lead', leadIn(v), v))); return leadRow(row, await named(await owners(), [row.owner_id])); },
    async updateCrmLead(id, v) { on(); const row = await one(sb.from('crm_leads').update(await withCustom('lead', leadIn(v), v)).eq('id', id)); return leadRow(row, await named(await owners(), [row.owner_id])); },
    async convertCrmLead(id, opts = {}) { return camel(await rpc('crm_convert_lead', { p_lead: id, p: opts })); },
    // Rows come back as soon as the list read finishes. Last Activity is a later read.
    // listCrmContacts still waits for that read, so a view, a saved export, or any other caller
    // gets the same stamps it did before. The Clients page paints from `rows` and fills the column from `stamped`.
    openCrmContactList() {
      const rows = rpc('crm_contact_list').then((raw) => (Array.isArray(raw) ? raw : []).map(contactRow));
      const stamped = rows.then((list) => withActivity(list, 'contact'));
      return { rows, stamped };
    },
    // One page of clients, plus the total. Last Activity is still a later read of just this page.
    // Sort, filters, search, and a view's criteria go in the filter. The whole list is not loaded.
    openCrmContactPage(input = {}) {
      const limit = Math.min(500, Math.max(1, Number(input.limit) || 100));
      const offset = Math.max(0, Number(input.offset) || 0);
      const filter = { ...(input.filter || {}), sort: input.sort || 'name', dir: input.dir || 'asc' };
      const pack = rpc('crm_contact_page', { p_limit: limit, p_offset: offset, p_filter: filter }).then((raw) => {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!obj || Array.isArray(obj) || !Array.isArray(obj.rows)) throw new Error('could not find the function crm_contact_page');
        const rows = obj.rows.map(contactRow);
        return { rows, total: Number(obj.total) || 0, limit: Number(obj.limit) || limit, offset: Number(obj.offset) || offset };
      });
      const stamped = pack.then((p) => withActivity(p.rows, 'contact')).catch(() => []);
      return { rows: pack.then((p) => p.rows).catch(() => []), total: pack.then((p) => p.total).catch(() => 0), pack, stamped, paged: true };
    },
    // The plain page read does not start Last Activity. The list screen uses openCrmContactPage when it wants that column.
    async crmContactPage(input = {}) {
      const limit = Math.min(input && input.filter && input.filter.idsOnly ? 5000 : 500, Math.max(1, Number(input.limit) || 100));
      const offset = Math.max(0, Number(input.offset) || 0);
      const filter = { ...(input.filter || {}), sort: input.sort || 'name', dir: input.dir || 'asc' };
      const raw = await rpc('crm_contact_page', { p_limit: limit, p_offset: offset, p_filter: filter });
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!obj || Array.isArray(obj) || !Array.isArray(obj.rows)) throw new Error('could not find the function crm_contact_page');
      const rows = obj.rows.map((r) => (filter.idsOnly ? { id: r.id } : contactRow(r)));
      return { rows, total: Number(obj.total) || 0, limit: Number(obj.limit) || limit, offset: Number(obj.offset) || offset };
    },
    async crmContactFacets() { return rpc('crm_contact_facets'); },
    async listCrmContacts() { return (await this.openCrmContactList()).stamped; },
    async getCrmContactNav(id) { return rpc('crm_contact_nav', { p_id: id }); },
    async getCrmContact(id) { const c = contactRow(await rpc('crm_contact_detail', { p_id: id })); const pairs = [['contact', id]]; if (c.fromLeadId) pairs.push(['lead', c.fromLeadId]);
      const account = c.accountId ? (await rpc('crm_account_list')).find((a) => a.id === c.accountId) || null : null;
      const opportunities = camel(ok(await sb.from('crm_opportunities').select('*').eq('contact_id', id)) || []);
      const packed = await attachmentPack(pairs);
      return { ...c, account: account && camel(account), totals: orderTotals(c.orders), activities: await acts(pairs), opportunities, invitedMeetings: await invited('contact', id), attachments: packed.attachments, noteFiles: packed.noteFiles, noteFilesReady: packed.noteFilesReady }; },
    async createCrmContact(v) { const id = await rpc('crm_create_contact', { p: await withCustom('contact', contactIn(noCf(v)), v) }); return contactRow(await rpc('crm_contact_detail', { p_id: id })); },
    async updateCrmContact(id, v) { await rpc('crm_update_contact', { p_id: id, p: await withCustom('contact', contactIn(noCf(v)), v) }); return contactRow(await rpc('crm_contact_detail', { p_id: id })); },
    // FF-030: public.company_lookup. Active rows, prefix on the normalized name, cap 25. Owner privacy is off: every CRM caller sees every active name.
    // Exact auto-link for an outside user (and for a processor or CRM user). Id only. No company fields. Does not require the CRM flag.
    async matchCrmCompany(name) {
      const id = ok(await sb.rpc('company_match_active', { p_name: String(name == null ? '' : name) }));
      return id || null;
    },
    async lookupCompanies(q, limit = 20) {
      on();
      const n = Number(limit);
      const cap = Number.isFinite(n) ? Math.min(25, Math.max(1, Math.trunc(n))) : 20;
      const rows = await rpc('company_lookup', { p_q: String(q == null ? '' : q), p_limit: cap }) || [];
      return (Array.isArray(rows) ? rows : []).map((r) => ({
        id: r.id, name: r.name || '', kind: r.kind || '', city: r.city || '', state: r.state || '', phone: r.phone || '',
      }));
    },
    async findCrmCompanyDuplicate({ name = '', exceptId = null } = {}) {
      const key = companyKey(name);
      if (!key) return null;
      const hit = (await this.lookupCompanies(name, 25)).find((r) => r.id !== exceptId && companyKey(r.name) === key);
      if (!hit) return null;
      return { id: hit.id, name: hit.name, state: hit.state || '', archived: false, canOpen: true, link: `#/crm/accounts/${hit.id}` };
    },
    async listCrmAccounts() { return withActivity(camel(await rpc('crm_account_list')), 'account'); },
    async getCrmAccount(id) { on();
      // The detail, files, notes, and pipeline need only the id, so they leave with the company list.
      // The list is still how this company is found. If it is missing, or an earlier read fails, a later read is ignored.
      const swallow = (p) => { if (p && typeof p.catch === 'function') p.catch(() => {}); };
      const listP = rpc('crm_account_list');
      const detailP = rpc('crm_account_detail', { p_id: id });
      const packedP = attachmentPack([['account', id]]);
      const actsP = acts([['account', id]]);
      const oppP = Promise.resolve(sb.from('crm_opportunities').select('*').eq('account_id', id));
      swallow(detailP); swallow(packedP); swallow(actsP); swallow(oppP);
      const a = camel((await listP).find((x) => x.id === id)); if (!a) throw new Error('Company not found.');
      const d = await detailP;
      const packed = await packedP;
      const activities = await actsP;
      const oppRows = ok(await oppP) || [];
      return { ...a, contactList: d.contactList.map(contactRow), orders: d.orders, totals: orderTotals(d.orders), activities, invitedMeetings: [], attachments: packed.attachments, noteFiles: packed.noteFiles, noteFilesReady: packed.noteFilesReady,
        opportunities: camel(oppRows) }; },
    async createCrmAccount(v) { on(); return camel(await one(sb.from('crm_accounts').insert(await withCustom('account', accIn(v), v)))); },
    async updateCrmAccount(id, v) { on(); return camel(await one(sb.from('crm_accounts').update(await withCustom('account', accIn(v), v)).eq('id', id))); },
    async listCrmOpportunities() { on(); const raw = ok(await sb.from('crm_opportunities').select('*, contact:contacts(first_name, last_name), account:crm_accounts(name)')) || [];
      const [os, stamped] = await Promise.all([owners().then((p) => named(p, raw.map((o) => o.owner_id))), withActivity(raw, 'opportunity')]);
      return stamped.map((o) => { const row = camel(o); return { ...row, ownerName: nameOf(os, row.ownerId), contactName: row.contact ? `${row.contact.firstName} ${row.contact.lastName}`.trim() : '', accountName: row.account ? row.account.name : '', archived: !!row.archivedAt }; }); },
    async createCrmOpportunity(v) { on(); return camel(await one(sb.from('crm_opportunities').insert(await withCustom('opportunity', oppIn(v), v)))); },
    async updateCrmOpportunity(id, v) { on(); return camel(await one(sb.from('crm_opportunities').update(await withCustom('opportunity', oppIn(v), v)).eq('id', id))); },
    async moveCrmOpportunity(id, stage) { on(); return camel(await one(sb.from('crm_opportunities').update({ stage }).eq('id', id))); },
    async archiveCrmRecord(entity, id, archived = true) { return { ok: true, archived: await rpc('crm_archive', { p_entity: entity, p_id: id, p_archived: archived }) }; },
    async listCrmActivities(entity, id) { on(); return acts([[entity, id]]); },
    // call / email / note logs (a task goes to createCrmTask; meetings use createCrmMeeting)
    async logCrmActivity(v) { on(); if (v.kind === 'task') return this.createCrmTask(v); if (v.kind === 'meeting') throw new Error('Use + Meeting to add a meeting.');
      return actOut(await one(sb.from('crm_activities').insert({ entity: v.entity, entity_id: v.entityId, kind: v.kind, subject: v.subject, body: v.body || '', status: 'done', occurred_on: blank(v.occurredOn) })), await staff()); },
    async addCrmNote(entity, entityId, text) { on(); const t = String(text || '').trim(); if (!t) throw new Error('Write a note first.');
      const row = await one(sb.from('crm_activities').insert({ entity, entity_id: entityId, kind: 'note', subject: t.slice(0, 200), body: t.length > 200 ? t : '', status: 'done' }));
      return namedSave(row); },
    // Janine, Nov 16 (Feedback 27 item 1): fix or add to a note. The author, or an admin. No delete. The database already records modified_at on update.
    async updateCrmNote(id, text) {
      on(); const u = await me(); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.'); if (crmReadOnly(u)) throw new Error('The Processor has read-only access to the CRM.');
      const raw = String(text == null ? '' : text); const t = raw.trim();
      if (!t) throw new Error('Write the note first.');
      if (t.length > 4000) throw new Error('A note can be up to 4,000 characters. Shorten it and save again.');
      const row = ok(await sb.from('crm_activities').select('id, kind, system, created_by, subject, body, created_at, modified_at').eq('id', id).maybeSingle());
      if (!row || row.kind !== 'note') throw new Error('Note not found.');
      if (row.system) throw new Error('This note was added by the CRM and cannot be changed.');
      if (!u.isAdmin && row.created_by !== u.id) throw new Error('Only the person who wrote this note, or an admin, can change it.');
      const stored = (row.body && String(row.body).trim()) ? String(row.body) : String(row.subject || '');
      if (t === stored.trim()) return actOut(row, await staff());
      const subject = t.slice(0, 200); const body = t.length > 200 ? t : '';
      let q = sb.from('crm_activities').update({ subject, body }).eq('id', id).eq('kind', 'note');
      if (!u.isAdmin) q = q.eq('created_by', u.id);
      let saved; try { saved = await one(q); } catch (e) {
        const msg = e && e.message ? String(e.message) : '';
        if (/row-level security|permission denied|42501/i.test(msg)) throw new Error('That note was not saved. You can change a note you wrote. An admin can change it too.');
        if (/cannot be changed|cannot move|in the future/i.test(msg)) throw new Error(msg);
        throw new Error('That note was not saved. Try again.');
      }
      return actOut(saved, await staff());
    },
    async createCrmTask(v) { on();
      const row = await one(sb.from('crm_activities').insert({ entity: v.entity, entity_id: v.entityId, kind: 'task', ...taskIn(v, true) }));
      return namedSave(row); },
    // Home My Tasks (Janine, Feedback 29 item 4): pass ownerId to keep the read on crm_activities_owner_idx.
    // The same select as before, with owner_id in the query. Names are a separate batched read, not a row filter.
    // A page (limit) is the first screen of a long list. Dashboards pass limit 0 and still read every visible task.
    async listCrmTasks(opts) { on(); const ownerId = opts && opts.ownerId ? String(opts.ownerId) : '';
      const limit = opts && Number.isFinite(Number(opts.limit)) ? Math.max(0, Math.trunc(Number(opts.limit))) : 0;
      const offset = opts && Number.isFinite(Number(opts.offset)) ? Math.max(0, Math.trunc(Number(opts.offset))) : 0;
      const staffP = staff();
      const taskQuery = () => { let q = sb.from('crm_activities').select('*').eq('kind', 'task'); if (ownerId) q = q.eq('owner_id', ownerId); return q; };
      const canPage = limit > 0 && typeof taskQuery().neq === 'function' && typeof taskQuery().order === 'function' && typeof taskQuery().range === 'function';
      let raw;
      let more = false;
      if (canPage) {
        // Both reads start together. The completed read still runs when this page is already full of open
        // tasks, so Show more stays on when completed tasks are waiting. It asks for one row past a full
        // page. A later page that has already moved into the completed tasks asks for that slice on its own.
        const openEnd = offset + limit;
        const byDue = (q) => q.order('due_date', { ascending: true }).order('id', { ascending: true });
        const openP = byDue(taskQuery().neq('status', 'Completed')).range(0, openEnd);
        const closedP = byDue(taskQuery().eq('status', 'Completed')).range(0, limit);
        const [openRows, closedHead] = (await Promise.all([openP, closedP])).map((r) => ok(r) || []);
        if (openRows.length > openEnd) {
          raw = openRows.slice(offset, offset + limit);
          more = true;
        } else {
          const fromOpen = openRows.slice(offset);
          const closedNeed = limit - fromOpen.length;
          const closedStart = Math.max(0, offset - openRows.length);
          const probeAt = closedStart + closedNeed;
          const headCovers = probeAt < closedHead.length || closedHead.length <= limit;
          const closedRows = headCovers ? closedHead : (ok(await byDue(taskQuery().eq('status', 'Completed')).range(closedStart, probeAt)) || []);
          raw = fromOpen.concat(headCovers ? closedRows.slice(closedStart, probeAt) : closedRows.slice(0, closedNeed));
          more = closedRows.length > (headCovers ? probeAt : closedNeed);
        }
      } else {
        let q = taskQuery();
        if (limit > 0 && typeof q.order === 'function' && typeof q.range === 'function') q = q.order('due_date', { ascending: true }).order('id', { ascending: true }).range(offset, offset + limit - 1);
        raw = ok(await q) || [];
        more = limit > 0 && raw.length === limit;
      }
      const ppl = await staffP;
      const names = await taskPartyNames(raw); const tasks = raw.map((a) => taskWithParty(actOut(a, ppl), names));
      if (more) tasks.more = true;
      return tasks; },
    // Today's Leads on Home. One narrow read. Not every lead, and not a last-activity read.
    async listCrmHomeLeads() { on();
      const start = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
      const rows = ok(await sb.from('crm_leads').select('id, first_name, last_name, company, email, source, created_at, archived_at, owner_id').gte('created_at', start).order('created_at', { ascending: false })) || [];
      return rows.map((l) => leadRow(l, [])); },
    // Amount by Stage on Home. One narrow read. Not every opportunity column, and not a last-activity read.
    async listCrmHomeStages() { on();
      const raw = ok(await sb.from('crm_opportunities').select('stage, est_volume, archived_at').is('archived_at', null)) || [];
      return raw.map((o) => ({ stage: o.stage || '', estVolume: o.est_volume == null ? 0 : Number(o.est_volume), archived: false })); },
    // Task detail (Janine, Feedback 29 item 6). The activity row has the record id, not the person's name.
    // One read by that id, and only when the name is not already on the task. The Home list uses the batched read above.
    async getCrmTask(id) { on(); const a = ok(await sb.from('crm_activities').select('*').eq('id', id).eq('kind', 'task').maybeSingle()); if (!a) throw new Error('Task not found.'); return withTaskPerson(actOut(a, await staff())); },
    async updateCrmTask(id, v) { on(); const before = ok(await sb.from('crm_activities').select('status').eq('id', id).maybeSingle());
      const r = actOut(await one(sb.from('crm_activities').update(taskIn(v, false)).eq('id', id)), await staff());
      let nextTaskId = null; if (before && before.status !== TASK_CLOSED && r.status === TASK_CLOSED) nextTaskId = ((ok(await sb.from('crm_activities').select('id').eq('repeat_of', id)) || [])[0] || {}).id || null;
      return { ...r, nextTaskId }; },
    async closeCrmTask(id) { return camel(await rpc('crm_close_task', { p_id: id })); },
    async updateCrmActivity(id, v) {
      on(); const patch = v || {}; const row = ok(await sb.from('crm_activities').select('kind').eq('id', id).maybeSingle());
      if (row && row.kind === 'note') { const text = patch.body != null ? patch.body : patch.text != null ? patch.text : patch.subject; if (text == null) throw new Error('Write the note first.'); return this.updateCrmNote(id, text); }
      return this.updateCrmTask(id, v);
    },
    async createCrmMeeting(v) { on(); const o = meetingIn(v, true); if (yes(v.addClient) && (v.entity === 'lead' || v.entity === 'contact')) o.participants = [...new Set([...(o.participants || []), `${v.entity}:${v.entityId}`])];
      return actOut(await one(sb.from('crm_activities').insert({ entity: v.entity, entity_id: v.entityId, kind: 'meeting', status: 'done', ...o })), await staff()); },
    async getCrmMeeting(id) { on(); const a = ok(await sb.from('crm_activities').select('*').eq('id', id).eq('kind', 'meeting').maybeSingle()); if (!a) throw new Error('Meeting not found.'); return actOut(a, await staff()); },
    async updateCrmMeeting(id, v) { on(); return actOut(await one(sb.from('crm_activities').update(meetingIn(v, false)).eq('id', id)), await staff()); },
    async listCrmFollowUps({ ownerId = '', status = 'open', limit = null, offset = 0, cursor = null } = {}) {
      const args = { p_owner: ownerId && ownerId !== 'all' ? ownerId : null, p_status: status, p_all: ownerId === 'all' };
      let ask = 0;
      if (ownerId === 'all') {
        ask = limit == null ? 50 : limit;
        args.p_limit = ask > 0 ? ask + 1 : ask;
        args.p_offset = cursor && cursor.id ? 0 : (offset || 0);
        if (cursor && cursor.id) {
          const due = cursor.dueDate != null && cursor.dueDate !== '' ? cursor.dueDate : (cursor.due != null && cursor.due !== '' ? cursor.due : null);
          args.p_cursor = { overdue: cursor.overdue === true, due, id: cursor.id };
        }
      }
      const rows = camel(await rpc('crm_follow_ups', args));
      const out = rows.map((a) => ({ ...a, parentLink: linkOf(a.entity, a.entityId) }));
      if (ownerId === 'all' && ask > 0 && out.length > ask) { out.length = ask; out.more = true; }
      return out; },
    // Janine, Nov 16 (Feedback 27 item 2): a file on one note. Bytes go to the crm bucket under notes/.
    // The record Attachments list is a different read (note_id empty) and is still not uploaded here.
    async addCrmNoteFile(noteId, file = {}) {
      on(); const u = await me(); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.'); if (crmReadOnly(u)) throw new Error('The Processor has read-only access to the CRM.');
      const note = ok(await sb.from('crm_activities').select('id, kind, system, entity, entity_id, created_by').eq('id', noteId).maybeSingle());
      if (!note || note.kind !== 'note') throw new Error('Note not found.');
      if (note.system) throw new Error('This note was added by the CRM and cannot be changed.');
      if (!['lead', 'contact', 'account', 'deal'].includes(note.entity)) throw new Error('Attach a file to a note on a lead, client, company, or deal.');
      if (!u.isAdmin && note.created_by !== u.id) throw new Error('Only the person who wrote this note, or an admin, can change it.');
      const name = uploadFileName(file.name, file.mimeType); const dot = name.lastIndexOf('.'); const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
      if (!ALLOWED_UPLOAD_EXT.includes(ext)) throw new Error(`${ext ? '.' + ext + ' files are' : 'Files without an extension are'} not allowed. Allowed: ${ALLOWED_UPLOAD_EXT.join(', ')}.`);
      const size = Number(file.size) || 0; assertUploadSize(size, MAX_UPLOAD_BYTES);
      const id = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : ''; if (!id) throw new Error('This browser cannot attach a file. Try another browser.');
      if (!sb.storage || typeof sb.storage.from !== 'function') throw new Error(NOTE_FILE_OFF);
      let blob; try { blob = await uploadBytes(file); } catch (e) { throw new Error(e && e.message ? e.message : 'The selected file could not be read. Choose it again.'); }
      const path = `notes/${note.entity}/${note.entity_id}/${note.id}/${id}/${storageKeyName(name)}`;   // MF-149: safe storage key
      const up = await sb.storage.from('crm').upload(path, blob, { contentType: file.mimeType || 'application/octet-stream', upsert: false });
      if (up && up.error) { const msg = String(up.error.message || ''); if (/bucket not found|schema cache|note_id/i.test(msg)) throw new Error(NOTE_FILE_OFF); throw new Error(mapUploadError(up.error, MAX_UPLOAD_BYTES)); }
      const row = { id, entity: note.entity, entity_id: note.entity_id, note_id: note.id, name, mime_type: file.mimeType || 'application/octet-stream', size, storage_path: path, uploaded_by: u.id };
      const ins = await sb.from('crm_attachments').insert(row);
      if (ins && ins.error) { const msg = String(ins.error.message || ''); if (missingNoteColumn(ins.error) || /note_id|schema cache/i.test(msg)) throw new Error(NOTE_FILE_OFF); if (/Only the person who wrote|cannot be changed|has to be attached|not stored with the note|not allowed/i.test(msg)) throw new Error(msg); throw new Error('That file was not attached. Try again.'); }
      return { id, noteId: note.id, name, mimeType: row.mime_type, size };
    },
    async getCrmNoteFile(id) {
      on(); let row; try { row = ok(await sb.from('crm_attachments').select('id, name, mime_type, storage_path, note_id').eq('id', id).maybeSingle()); }
      catch (err) { if (missingNoteColumn(err)) throw new Error(NOTE_FILE_OFF); throw new Error('That file could not be opened. Try again.'); }
      if (!row || !row.note_id) throw new Error('That file is not on this note.');
      if (!sb.storage || typeof sb.storage.from !== 'function') throw new Error(NOTE_FILE_OFF);
      const dl = await sb.storage.from('crm').download(row.storage_path);
      if (!dl || dl.error || !dl.data) throw new Error('That file could not be opened. Try again.');
      return { name: row.name, mimeType: row.mime_type, dataUrl: await noteFileByte(dl.data, row.mime_type) };
    },
    // Record attachments still need the crm bucket wired for files that are not on a note.
    async addCrmAttachment() { on(); throw new Error('CRM attachments are not set up on this portal yet.'); },
    async getCrmAttachmentContent() { on(); throw new Error('CRM attachments are not set up on this portal yet.'); },
    async crmReport({ from = '', to = '' } = {}) { return rpc('crm_report', { p_from: from || null, p_to: to || null }); },
    // John, Nov 3 (migration 32): CRM Deals list with filters. public.crm_deals() applies the scope (a Sales Person gets only their own deals) on the server.
    // JN-CRM-FIELDS-1: one more read for every row (public.crm_deal_order_fields). Not one read per deal.
    // Until that database file is applied, the six fields stay blank. The list still opens. The error is not shown.
    // The deal rows (and the order fields on them) come back before the activity stamps.
    // listCrmDeals still waits for the stamps, so a view or any other caller sees the same rows as before.
    openCrmDealList(f = {}) {
      const filters = f || {};
      const rows = Promise.all([
        rpc('crm_deals', { p_status: filters.status || null, p_owner: filters.ownerId || null, p_client: filters.clientId || null, p_source: filters.source || null }),
        orderFieldRows(),
      ]).then(([raw, extra]) => withOrderFields((raw || []).map((r) => withDealName({ ...r, stage: dealStageOf(r.stage || r.status), _link: `#/crm/deals/${r.id}`, _portalLink: `#/deals/${r.id}`, _clientLink: '' })), extra));
      const stamped = rows.then((list) => withActivity(list, 'deal'));
      return { rows, stamped };
    },
    // One page of deals, same filters and the same row as the full list. Order fields for
    // just these rows are a second read, so the names can paint before that read finishes.
    openCrmDealPage(f = {}, page = {}) {
      const filters = f || {};
      const extra = page || {};
      const body = {
        status: filters.status || null, ownerId: filters.ownerId || null, clientId: filters.clientId || null, source: filters.source || null,
        q: extra.q || '', dates: extra.dates || [], sort: extra.sort || 'closingDate', dir: extra.dir || 'desc',
        limit: Math.min(500, Math.max(1, Number(extra.limit) || 100)), offset: Math.max(0, Number(extra.offset) || 0),
        criteria: extra.criteria || [], logic: extra.logic || 'and',
      };
      const pack = rpc('crm_deal_page', { p_filter: body }).then((raw) => {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!obj || Array.isArray(obj) || !Array.isArray(obj.rows)) throw new Error('could not find the function crm_deal_page');
        const rows = obj.rows.map((r) => withDealName({ ...r, stage: dealStageOf(r.stage || r.status), _link: `#/crm/deals/${r.id}`, _portalLink: `#/deals/${r.id}`, _clientLink: '' }));
        return { rows, total: Number(obj.total) || 0 };
      });
      const fields = pack.then((p) => this.crmDealOrderFields(p.rows.map((r) => r.id)).catch(() => [])).catch(() => []);
      const stamped = pack.then((p) => withActivity(p.rows, 'deal')).catch(() => []);
      return { rows: pack.then((p) => p.rows).catch(() => []), total: pack.then((p) => p.total).catch(() => 0), pack, fields, stamped, paged: true };
    },
    // The plain page read does not start order fields or Last Activity. The list uses openCrmDealPage for those.
    async crmDealPage(f = {}, page = {}) {
      const filters = f || {};
      const extra = page || {};
      const body = {
        status: filters.status || null, ownerId: filters.ownerId || null, clientId: filters.clientId || null, source: filters.source || null,
        q: extra.q || '', dates: extra.dates || [], sort: extra.sort || 'closingDate', dir: extra.dir || 'desc',
        limit: Math.min(extra.idsOnly ? 5000 : 500, Math.max(1, Number(extra.limit) || 100)), offset: Math.max(0, Number(extra.offset) || 0),
        criteria: extra.criteria || [], logic: extra.logic || 'and', idsOnly: !!extra.idsOnly,
      };
      const raw = await rpc('crm_deal_page', { p_filter: body });
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!obj || Array.isArray(obj) || !Array.isArray(obj.rows)) throw new Error('could not find the function crm_deal_page');
      const rows = obj.rows.map((r) => (extra.idsOnly ? { id: r.id } : withDealName({ ...r, stage: dealStageOf(r.stage || r.status), _link: `#/crm/deals/${r.id}`, _portalLink: `#/deals/${r.id}`, _clientLink: '' })));
      return { rows, total: Number(obj.total) || 0 };
    },
    async crmDealClientSearch(q) {
      const raw = await rpc('crm_deal_client_search', { p_q: String(q == null ? '' : q) });
      const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(list) ? list : [];
    },
    async crmDealOrderFields(ids) {
      const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
      if (!list.length) return [];
      const raw = await rpc('crm_deal_order_fields', { p_ids: list });
      const rows = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(rows) ? rows : [];
    },
    async listCrmDeals(f = {}) { return (await this.openCrmDealList(f)).stamped; },
    async listCrmDealFilters() { return rpc('crm_deal_filters'); },
    // One deal, not the whole list. The list still uses crm_deals. Until the one-deal
    // functions are on the database, opening a deal falls back to that list.
    async getCrmDeal(id) {
      on(); const want = String(id || '').trim(); if (!want) throw new Error('Deal not found.');
      const fnMissing = (e) => /PGRST202|42883|could not find the function|schema cache/i.test(String(e && e.message || e || ''));
      const asObj = (raw) => { if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return null; } } return raw && raw.id ? raw : null; };
      let row = null; let oneDeal = false;
      try { row = asObj(await rpc('crm_deal_one', { p_id: want })); oneDeal = true; }
      catch (e) { if (e && e.message === CRM_OFF) throw e; if (!fnMissing(e)) throw e; }
      if (!oneDeal) {
        let raw = await rpc('crm_deals', { p_status: 'All', p_owner: null, p_client: null, p_source: null });
        if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = []; } }
        row = (Array.isArray(raw) ? raw : []).find((r) => r && r.id === want) || null;
      }
      if (!row) throw new Error('Deal not found.');
      const pairs = [['deal', want]];
      const loadPeople = async () => {
        try {
          const contacts = await rpc('deal_contacts', { p_deal: want }) || [];
          return (Array.isArray(contacts) ? contacts : []).filter((r) => r && !r.removed).map((r) => ({
            role: r.role || '', name: `${r.first_name || ''} ${r.last_name || ''}`.trim(), email: r.contact_hidden ? '' : (r.email || ''),
            phone: r.contact_hidden ? '' : (r.phone == null ? '' : String(r.phone)), company: r.company == null ? '' : String(r.company),
            link: r.contact_id ? `#/crm/contacts/${r.contact_id}` : '' }));
        } catch { return []; }
      };
      const loadExtra = async () => {
        if (oneDeal) {
          try { return asObj(await rpc('crm_deal_order_field', { p_id: want })); }
          catch (e) { if (e && e.message === CRM_OFF) throw e; if (!fnMissing(e)) throw e; }
        }
        return (await orderFieldRows()).find((r) => r && r.id === want) || null;
      };
      const [extra, people0, emails, packed, invitedMeetings, activities, u] = await Promise.all([
        loadExtra(), loadPeople(), this.listCrmEmails('deal', want), attachmentPack(pairs),
        (async () => { try { return await invited('deal', want); } catch { return []; } })(), acts(pairs), me(),
      ]);
      let people = people0;
      if (!people.length) {
        if (row.clientName) people.push({ role: 'Client', name: row.clientName, email: '', phone: '', company: '', link: '' });
        if (row.contactName) people.push({ role: 'Agent', name: row.contactName, email: '', phone: '', company: '', link: '' });
      }
      const parties = normalizeDealParties(people);
      return withDealName(applyOrderFields({ ...row, stage: dealStageOf(row.stage || row.status), _link: `#/crm/deals/${row.id}`, _portalLink: `#/deals/${row.id}`, people, parties, lenderEmail: row.lenderEmail || row.lender_email || '', lenderPhone: row.lenderPhone || row.lender_phone || '', emails: Array.isArray(emails) ? emails : [], notes: row.notes || '', canEdit: !crmReadOnly(u),
        activities, invitedMeetings, attachments: packed.attachments, noteFiles: packed.noteFiles, noteFilesReady: packed.noteFilesReady }, extra));
    },
    async listCrmEmails(entity, id) {
      on(); const e = String(entity || ''); const rid = String(id || '');
      if (!['lead', 'contact', 'account', 'deal', 'opportunity'].includes(e) || !rid) return [];
      try {
        const rows = ok(await sb.from('crm_emails').select('id, from_email, to_emails, cc_emails, bcc_emails, subject, body_html, status, scheduled_at, created_at').eq('entity', e).eq('entity_id', rid).order('created_at', { ascending: false })) || [];
        return rows.map((r) => { const row = camel(r); const status = row.status || 'drafted'; const list = (v) => (Array.isArray(v) ? v : []);
          return { id: row.id, subject: row.subject || '', to: list(row.toEmails), cc: list(row.ccEmails), bcc: list(row.bccEmails), from: row.fromEmail || '',
            status, statusLabel: status === 'scheduled' ? 'Scheduled (not sent)' : 'Drafted (not sent)', scheduledAt: row.scheduledAt || null, createdAt: row.createdAt || null,
            createdByName: '', attachments: [], html: row.bodyHtml || '', notice: 'Not sent: Gmail is not connected yet. The email was saved on this record only.' }; });
      } catch { return []; }
    },
    async noteCrmRecent() { on(); return { ok: true }; },
    async crmRelatedEmails(entity, id) {
      on(); const e = String(entity || '');
      if (e === 'lead') { const rows = await this.listCrmLeads(); const r = rows.find((z) => z.id === id); return r && r.email ? [{ name: r.name, email: r.email, contactId: '' }] : []; }
      if (e === 'contact') { const rows = await this.listCrmContacts(); const r = rows.find((z) => z.id === id); return r && r.email ? [{ name: r.name, email: r.email, contactId: r.id }] : []; }
      if (e === 'account') { const rows = await this.listCrmContacts(); return rows.filter((r) => r.accountId === id && r.email).map((r) => ({ name: r.name, email: r.email, contactId: r.id })); }
      if (e === 'opportunity') { const rows = await this.listCrmOpportunities(); const r = rows.find((z) => z.id === id); if (!r || !r.contactId) return []; const people = await this.listCrmContacts(); const c = people.find((z) => z.id === r.contactId); return c && c.email ? [{ name: c.name, email: c.email, contactId: c.id }] : []; }
      if (e === 'deal') { const rows = ok(await sb.rpc('deal_contacts', { p_deal: id })) || []; return rows.filter((r) => r.email && !r.contact_hidden).map((r) => ({ name: `${r.first_name || ''} ${r.last_name || ''}`.trim(), email: r.email, contactId: r.contact_id || '' })); }
      return [];
    },
    async saveCrmEmail(input = {}) {
      on(); const u = await me(); const entity = String(input.entity || '');
      if (!['lead', 'contact', 'account', 'deal'].includes(entity)) throw new Error('Email drafts are stored for a lead, client, company, or deal. An opportunity draft is stored on its client.');
      const addresses = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
      const to = addresses(input.to);
      if (!to.length) throw new Error('Add at least one To address.');
      const cc = addresses(input.cc); const bcc = addresses(input.bcc);
      const subject = String(input.subject || '').replace(/[\r\n]/g, ' ').trim();
      if (!subject) throw new Error('Subject is required.');
      const row = ok(await sb.from('crm_emails').insert({ entity, entity_id: input.entityId, from_email: String(u.email || '').toLowerCase(), to_emails: to, cc_emails: cc, bcc_emails: bcc, subject: subject.slice(0, 250), body_html: String(input.html || '').slice(0, 200000), status: 'drafted', scheduled_at: null, created_by: u.id }).select('id, status').single());
      return { id: row.id, status: 'drafted', emailed: false };
    },
    // Janine, Nov 10: Manage columns follows the login (public.user_ui_prefs). One row per person per list.
    async getUserUiPrefs(module) {
      on(); const u = await me(); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.');
      const mod = cleanUiModule(module);
      const row = ok(await sb.from('user_ui_prefs').select('module, prefs, updated_at').eq('user_id', u.id).eq('module', mod).maybeSingle());
      if (!row) return null;
      return { module: row.module || mod, prefs: row.prefs || {}, updatedAt: row.updated_at || null };
    },
    async crmListPage({ module, filter, page, pageSize } = {}) { return await rpc('crm_list_page', { p_module: module, p_filter: filter || {}, p_page: page || 1, p_size: pageSize || 100 }); },
    async crmMatchPlan({ module, filter, action } = {}) { return await rpc('crm_match_plan', { p_module: module, p_filter: filter || {}, p_action: action || 'update' }); },
    async crmMassUpdate({ module, filter, ids, field, value } = {}) {
      const args = { p_module: module, p_filter: filter || {}, p_field: field, p_value: value };
      if (Array.isArray(ids)) args.p_ids = ids;
      return await rpc('crm_mass_update', args);
    },
    async crmMassEmail({ module, filter, ids, subject, html, dryRun } = {}) {
      const args = { p_module: module, p_filter: filter || {}, p_subject: subject || '', p_html: html || '', p_dry_run: !!dryRun };
      if (Array.isArray(ids)) args.p_ids = ids;
      return await rpc('crm_mass_email', args);
    },
    async saveUserUiPrefs(module, prefs) {
      on(); const u = await me(); if (!canUseCrm(u)) throw new Error('The CRM is for CLA staff only.');
      const mod = cleanUiModule(module); const clean = cleanUiPrefs(prefs);
      const existing = ok(await sb.from('user_ui_prefs').select('prefs').eq('user_id', u.id).eq('module', mod).maybeSingle());
      const prev = existing && existing.prefs && typeof existing.prefs === 'object' ? existing.prefs : {};
      const next = { ...prev };
      if (clean.order) next.order = clean.order;
      if (clean.pageSize) next.pageSize = clean.pageSize;
      const row = await one(sb.from('user_ui_prefs').upsert({ user_id: u.id, module: mod, prefs: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id,module' }));
      return { module: mod, prefs: row.prefs || next, updatedAt: row.updated_at || null };
    },
  };
  // Nov 3 (migration 27): email templates. Nothing is ever sent.
  Object.assign(api, crmTemplatesSupabase({ sb, ok, camel, me, on, one, self: api }));
  // Nov 3 (migration 33): calls (Zoho video 11) + Admin-only list CSV downloads. Nothing is ever sent.
  Object.assign(api, crmCallsSupabase({ sb, ok, camel, on, one, actOut, staff }));
  Object.assign(api, crmJanineSupabase({ sb, ok, camel, on, rpc, me, self: api }));   // Janine, Nov 3 (migration 37)
  Object.assign(api, crmSurfaceSupabase({ sb, ok, camel, me, on, self: api }));
  return api;
}
