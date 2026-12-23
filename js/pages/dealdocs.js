// Documents tab with folders. Upload, open/download, file into folders, edit description/visibility, rename (MF-077). There is NO delete: documents are kept permanently.
import { html, raw, toText, $, $$, guard, formData, modal, closeModal, options, fmtDateTime, fmtSize, pill, toast, plainError } from '../ui.js?v=202611161500';
import { sameUploadId } from '../data/supabase-nov5.js?v=202612171215';
import { composeModal } from './compose.js?v=202612221910';
import { runsOrders, viewOnly, MAX_UPLOAD_BYTES, ALLOWED_UPLOAD_EXT, isClient, isRefi, visibilityChoices, visibilityLabel, clientShareVisibility, CLIENT_SHARE_NOTE, BUYER_SHARE_NOTE, DOC_TYPES, docTypeChoices, isWireDocName, STAFF_ACCOUNT_ROLES } from '../data/constants.js?v=202612080470';
import { formatUploadMax } from '../data/upload-limit.js?v=202611312900';
import { MISC_DOC_TYPE, orderedDocTypes, docTypeLabel, resolveDocType, docTypeEditorState, docTypeAfterFileClear, choiceFromTypeSelect, uploadTypeResult } from '../data/document-type.js?v=202611315100';
import { AUDIENCE_CONTROL, AUDIENCE_NOTE, audienceParties, audienceChoices, checkedForVisibility, visibilityFromChecked, audienceSync } from '../data/document-audience.js?v=202611100945';
import { nextAvailableDocumentName, cleanDocumentName, uploadDocumentBatch } from '../data/document-batch.js?v=202612080470';
import { addToQueue, removeFromQueue, queueKey, uploadFailureText } from '../data/document-queue.js?v=202611090935';
import { downloadNamed } from '../data/file-open.js?v=202611091030';
import { DOC_SORT_DIR, docMatches, sortDocs } from '../data/doc-list.js?v=202611161800';
import { enableFileDrop } from './file-drop.js?v=202612221910';   // MF-173: drag and drop files to upload
import { requestSignatureModal, signaturesTable, mountSignatures, signedFolderModal } from './esign-ui.js?v=202612221910';
import { isPdf as isPdfDoc } from '../data/esign.js?v=202612091200';
// Search text and sort stay put while you move between All files, Received and Sent on the same order (Matt, Nov 11).
let keptView = { dealId: '', q: '', sort: 'date', dir: 'desc' };   // FF-071 #21: newest first by default
// MF-077: warn when a rename adds or removes a wire name, or "payoff" / "cash to close"
// (those names lift or add the buyer-agent block). The caller confirms; the save is not blocked.
const PAYOFF_CTC_RE = /payoff|cash[\s-]*to[\s-]*close/i;
const RENAME_CONTROL_RE = /[\u0000-\u001f\u007f]/;
const RENAME_EXT_MSG = 'Use one of the allowed file types (' + ALLOWED_UPLOAD_EXT.join(', ') + '), or keep the current file extension.';
export function uploadExtOk(name) {
  const s = String(name == null ? '' : name);
  const i = s.lastIndexOf('.');
  if (i < 1) return false;
  return ALLOWED_UPLOAD_EXT.includes(s.slice(i + 1).toLowerCase());
}
export function applyKeptExtension(name, originalName = '') {
  const n = String(name == null ? '' : name).trim();
  if (uploadExtOk(n)) return n;
  if (!n.includes('.') && uploadExtOk(originalName)) return n + String(originalName).slice(String(originalName).lastIndexOf('.'));
  return n;
}
export function renameNameError(name, originalName = '') {
  const n = String(name == null ? '' : name).trim();
  if (!n) return 'Enter a document name.';
  if (RENAME_CONTROL_RE.test(n)) return 'Document names cannot include control characters.';
  if (n.length > 200) return 'That name is too long. Use 200 characters or fewer.';
  const kept = applyKeptExtension(n, originalName);
  if (kept.length > 200) return 'That name is too long. Use 200 characters or fewer.';
  if (!uploadExtOk(kept)) return RENAME_EXT_MSG;
  return '';
}
export function wireRenameWarning(oldName, newName) {
  const parts = [];
  const was = isWireDocName(oldName);
  const next = isWireDocName(newName);
  if (was !== next) {
    parts.push(next
      ? 'This name includes the word "wire", so the file will be treated as wire instructions (buyer clients and CLA Title only).'
      : 'This name no longer includes the word "wire", so the file will no longer be treated as wire instructions.');
  }
  const wasPay = PAYOFF_CTC_RE.test(String(oldName || ''));
  const nextPay = PAYOFF_CTC_RE.test(String(newName || ''));
  if (wasPay !== nextPay) {
    parts.push(nextPay
      ? 'This name includes "payoff" or "cash to close", so Buyer Agents will not be able to open this file.'
      : 'This name no longer includes "payoff" or "cash to close", so Buyer Agents will be able to open this file.');
  }
  if (!parts.length) return '';
  return parts.join(' ') + ' Continue with this name?';
}
export function canRenameDocument(user) {
  return !!user && !user.accountRole && (STAFF_ACCOUNT_ROLES.includes(user.role) || !!user.isAdmin);
}

const icon = (n) => (/\.pdf$/i.test(n) ? 'pdf_icon.png' : /\.docx?$/i.test(n) ? 'word_icon.png' : /\.(xlsx?|csv)$/i.test(n) ? 'excel_icon.png' : 'image_icon.png');
export function docListRow(d, folders = []) {
  const folderId = d.folderId || '';
  const known = (folders || []).find((f) => f.id && f.id === folderId);
  const size = d.size != null ? d.size : (d.sizeBytes != null ? Number(d.sizeBytes) : 0);
  const hasContent = d.hasContent != null ? !!d.hasContent : !!(d.storagePath || d.dataUrl || d.hasFile);
  return { ...d, size, hasContent, folderName: d.folderName || (known && known.name) || '' };
}
export function downloadHref(content) {
  if (!content) return '';
  if (content.dataUrl) return content.dataUrl;
  if (content.blob && typeof URL !== 'undefined' && URL.createObjectURL) return URL.createObjectURL(content.blob);
  return '';
}
// Documents speed (Dec 3 2026, PORTAL-DOCS-PAGE-1): the file tabs read about 100 documents at a time and draw rows in small slices,
// so no single browser task draws hundreds of rows. Search or a sort other than newest first loads the rest first (it needs every row).
export const DOC_PAGE = 100;
export const DOC_FIRST_DRAW = 20;   // rows drawn with the page itself; the rest of the page is added right after, a slice at a time
const DOC_ALL_PAGE = 1000;          // the API's largest page, used when search or sort needs every row
export const docSliceDone = (startedAt, now, budget = 30) => now - startedAt >= budget;
const nextTask = () => new Promise((r) => setTimeout(r, 0));
const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(f); });
// Tab speed (Dec 3 2026): readDeal is the same read as getDeal, shared with the other tabs of this file for a short while (dropped by any save).
async function fileParties(api, dealId) {
  const read = api.readDeal || api.getDeal;
  if (!read) return [];
  try { const full = await read.call(api, dealId); return (full && full.participants) || []; } catch (e) { return []; }
}

// FF-125 follow-up: ids of the signed / completed copies saved for this file's signature requests.
const signedCopyIdsOf = (sigs) => [...new Set((Array.isArray(sigs) ? sigs : []).filter((r) => r && r.status === 'signed' && r.signedDocumentId).map((r) => r.signedDocumentId))];
// true when a is not older than b in the server's order (newest first, id ascending breaks ties)
const notAfter = (a, b) => { const ta = Date.parse(a.createdAt || '') || 0; const tb = Date.parse(b.createdAt || '') || 0; return ta !== tb ? ta > tb : String(a.id).localeCompare(String(b.id)) <= 0; };

export async function render({ api, user, deal, refresh }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  // FF-104a: Folders is a fourth tab for CLA staff. Buyers, sellers, agents and other outside roles do not get it.
  const seeFolders = !!user && !user.accountRole && user.role !== 'Outside user' && user.role !== 'Employee';
  const asked = q.get('t');
  const tab = asked === 'folders' && seeFolders ? 'folders' : (['received', 'sent', 'all'].includes(asked) ? asked : 'all');
  const folder = q.has('f') ? q.get('f') : null;
  // FF-107: on Folders, ?f= opens that folder (f=unfiled for Unfiled). The list still loads every file so counts stay right.
  const folderOpen = tab === 'folders' && folder !== null;
  const openId = folderOpen ? ((folder === 'unfiled' || folder === '') ? '' : folder) : null;
  const listFolder = tab === 'folders' ? null : folder;   // the three file tabs still honor ?f=; Folders needs every file so one can be moved
  // Tab speed: the file's people (for "Who can see it") are read together with the lists, not after them.
  const partiesP = (deal.participants && deal.participants.length) ? Promise.resolve(deal.participants) : fileParties(api, deal.id);
  // Documents speed: All files / Received / Sent read one page with the total; the Folders tab still reads every file (it can move any of them).
  const paged = tab !== 'folders' && typeof api.listDocumentsPage === 'function';
  const pageFrom = tab === 'sent' ? 'sent' : (tab === 'received' ? 'received' : 'all');
  const pageArgs = { ...(listFolder === null ? {} : { folderId: folder }), from: pageFrom, userId: user.id, limit: DOC_PAGE, senders: true };
  let pageInfo = null;
  // FF-125 follow-up (Francis Santos, Dec 22 2026 12:39 PM ET): a signed / completed copy counts as Received for everyone, even for the
  // staff member who asked for the signature (the copy is saved as uploaded by them). On hosted Received / Sent the copies are read by id,
  // started as soon as the signature requests arrive, alongside the page read (All files and mock mode read nothing extra).
  const splitTab = paged && (tab === 'sent' || tab === 'received');
  const docsP = paged
    ? api.listDocumentsPage(deal.id, { ...pageArgs, offset: 0 }).then((pg) => { pageInfo = pg || { rows: [] }; return pageInfo.rows || []; })
    : api.listDocuments(deal.id, listFolder === null ? { senders: true } : { folderId: folder, senders: true });   // MF-045: with who shared each one
  // Documents speed: the folder numbers (count queries) are only shown on the Folders tab.
  const foldersP = (tab === 'folders' || typeof api.listDealFolderNames !== 'function') ? api.listDealFolders(deal.id) : api.listDealFolderNames(deal.id);
  const sigsP = api.listSignatureRequests(deal.id);
  const entsP = api.listEntityDocRequests(deal.id).catch(() => []);
  const copiesP = splitTab && typeof api.listDocumentsByIds === 'function'
    ? sigsP.then((list) => { const ids = signedCopyIdsOf(list); return ids.length ? api.listDocumentsByIds(deal.id, ids, { senders: true }).catch(() => []) : []; }, () => [])
    : Promise.resolve([]);
  const [rawDocs, folders, sigs, ents, rawCopies] = await Promise.all([docsP, foldersP, sigsP, entsP, copiesP]);
  let docs = rawDocs.map((d) => docListRow(d, folders));   // hosted rows: size_bytes, storage path, folder name
  const manage = runsOrders(user) || user.role === 'Transaction Coordinator'; const realFolders = folders.filter((f) => !f.virtual);
  // FF-125 (Francis Santos, Dec 15 2026, confirmed Dec 18 2026): staff who manage folders can save a received signed document into a folder.
  const canFileSigned = manage && !viewOnly(user);
  const signedReqOf = new Map(canFileSigned ? sigs.filter((r) => r.status === 'signed' && r.signedDocumentId).map((r) => [r.signedDocumentId, r.id]) : []);
  const canRename = canRenameDocument(user);
  const href = (t, f) => `#/deals/${deal.id}/documents?t=${t}${f === null ? '' : '&f=' + encodeURIComponent(f)}`;
  const portalDocs = docs.filter((d) => !d.sample);
  // FF-125 follow-up: the signed / completed copy of a signature request (signature_requests.signed_document_id) is Received, not Sent,
  // for everyone. The document that was sent for signature stays where it was. uploaded_by is not changed.
  const signedCopyIds = new Set(signedCopyIdsOf(sigs));
  const isSignedCopy = (d) => signedCopyIds.has(d.id);
  const sentBy = (d) => d.uploadedBy === user.id && !isSignedCopy(d);
  const inFolder = (d) => listFolder === null || (listFolder === '' || listFolder === 'unfiled' ? !d.folderId : d.folderId === listFolder);
  // Hosted Received / Sent: copies uploaded by this person are not in the server's Received pages (and are in its Sent pages).
  const mineCopies = splitTab ? (rawCopies || []).map((d) => docListRow(d, folders)).filter((d) => !d.sample && isSignedCopy(d) && d.uploadedBy === user.id && inFolder(d)) : [];
  if (mineCopies.length) { const known = new Set(docs.map((d) => d.id)); docs = docs.concat(mineCopies.filter((d) => !known.has(d.id))); }
  const shownOf = (list) => list.filter((d) => {
    if (d.sample) return false;
    if (folderOpen) return openId ? d.folderId === openId : !d.folderId;
    if (tab === 'folders') return false;
    return tab === 'all' || (tab === 'sent') === sentBy(d);
  });
  // Server rows read so far for this tab (without the copies added by id), kept in the server's newest-first order.
  let serverRows = rawDocs.map((d) => docListRow(d, folders));
  const serverTotalKnown = paged && pageInfo && typeof pageInfo.total === 'number' && (pageInfo.from === pageFrom || pageFrom === 'all');
  // Received: a copy of mine joins the list once the server rows read so far reach its place in the order (or every server row is read).
  const buildShown = (serverTotal, read) => {
    if (!(splitTab && tab === 'received' && mineCopies.length)) return shownOf(serverRows);
    const base = shownOf(serverRows);
    const more = read < serverTotal;
    const last = serverRows.length ? serverRows[serverRows.length - 1] : null;
    const known = new Set(base.map((d) => d.id));
    const add = mineCopies.filter((d) => !known.has(d.id) && (!more || (last && notAfter(d, last))));
    return add.length ? sortDocs(base.concat(add), 'date', 'desc') : base;
  };
  // How many match this tab in all (the server's count); unknown = what was read.
  let serverTotal = serverTotalKnown ? pageInfo.total : null;
  let readCount = paged ? (pageInfo && pageInfo.rows ? pageInfo.rows.length : 0) : docs.length;
  const displayTotal = (st, read) => {
    if (st === null) return null;
    if (!splitTab || !mineCopies.length) return st;
    return tab === 'sent' ? Math.max(0, st - mineCopies.length) : st + mineCopies.filter((d) => !serverRows.some((x) => x.id === d.id)).length;
  };
  let shown = buildShown(serverTotal === null ? readCount : serverTotal, readCount);
  let total = serverTotal !== null ? displayTotal(serverTotal, readCount) : shown.length;
  let serverAll = serverTotal !== null ? serverTotal : readCount;
  const staffView = !user.accountRole && user.role !== 'Outside user'; const types = orderedDocTypes(staffView ? DOC_TYPES : docTypeChoices(user.role));   // Miscellaneous/Other first; sellers keep the seller list
  // Matt, Nov 3: entity documents requested from a buyer / seller acting as an entity (shown to the person, the processor, the coordinator and Admin)
  const entBlock = ents.length ? html`<div class="box-title"><h2><span class="h-ico"></span>Requested entity documents</h2></div>
    <table class="tbl striped" id="entity-docs"><thead><tr><th>Buyer / seller</th><th>Entity</th><th>Authorized signer</th><th>Requested documents</th></tr></thead><tbody>${ents.map((e) => html`<tr data-entity-task="${e.taskId}">
      <td>${e.ownerName || e.role}<br><span class="muted small">${e.role === 'Client-Seller' ? 'Seller' : 'Buyer'} &middot; <a href="#/deals/${deal.id}/tasks/${e.taskId}">${e.taskTitle}</a></span></td>
      <td>${e.entityName || html`<span class="muted">name not given yet</span>`}<br><span class="muted small">${[e.entityType, e.entityState && `formed in ${e.entityState}`].filter(Boolean).join(' \u00b7 ')}</span></td>
      <td>${e.signerName}${e.signerTitle ? html`<br><span class="muted small">${e.signerTitle}</span>` : ''}</td>
      <td><ul class="plain">${e.documents.map((x) => html`<li data-entity-doc="${x.key}" data-attached="${x.attached ? 'yes' : 'no'}">${x.label}: ${x.attached ? html`${pill('attached', 'ok')} <a href="#" data-open="${x.docId}" class="doc-link">${x.docName}</a>` : pill(x.optional ? 'none attached (only if there are amendments)' : 'not yet attached', x.optional ? '' : 'warn')}</li>`)}</ul></td></tr>`)}</tbody></table>` : '';
  // SHARE WITH BUYER (John, Nov 4): CLA staff open another party's upload (e.g. the listing agent's) to the buyer; the buyer never sees who uploaded it
  const clientView = !!user.accountRole && isClient(user.role); const canShareClient = manage && staffView && !viewOnly(user);
  const canUpload = !viewOnly(user); const visOpts = visibilityChoices(user.role, user.isAdmin); const VL = (v) => visibilityLabel(v, user.role);   // user.role = the role on THIS file (deal.js scopes it)
  const partyRows = await partiesP;
  const parties = audienceParties(partyRows, { refinance: isRefi(deal) });
  const choices = audienceChoices({ parties, allowed: visOpts, role: user.role, control: AUDIENCE_CONTROL });
  let typeFieldSeq = 0;
  // The select is not inside the label. On a phone, a select inside a label drops the choice (Miscellaneous/Other looks unselected and the upload is refused).
  const typeFields = (stored, typeRequired = false) => { const st = docTypeEditorState(stored, types); const id = 'doc-type-' + (++typeFieldSeq); const freeId = id + '-free'; return html`<div class="span2 doc-type-field"><label for="${id}">Document type${typeRequired ? raw(' <span class="req" aria-hidden="true">*</span>') : ''}</label><select id="${id}" name="docType" data-doc-type><option value="">Choose&hellip;</option>${options(types, st.choice, docTypeLabel)}</select></div>
      <label class="span2" for="${freeId}" data-doc-free ${st.choice === MISC_DOC_TYPE ? '' : raw('hidden')}>Type it here<input id="${freeId}" name="docTypeFree" maxlength="80" value="${st.free}" placeholder="What kind of document is this?" autocomplete="off"></label>`; };
  const audienceFields = (visibility) => { const on = new Set(checkedForVisibility(visibility, choices)); return html`<fieldset class="span2" data-audience data-audience-control="${AUDIENCE_CONTROL}"><legend>Who can see it</legend><div class="checks">${choices.map((c) => html`<label class="check"><input type="${AUDIENCE_CONTROL}" name="audience" value="${c.id}" data-side="${c.side}" ${c.exclusive ? raw('data-cla-only') : ''} ${on.has(c.id) ? raw('checked') : ''}> ${c.label}</label>`)}</div>${isClient(user.role) ? '' : html`<p class="muted small" data-audience-note>${AUDIENCE_NOTE}</p>`}</fieldset>`; };
  const mountType = (form) => { const sel = $('[data-doc-type]', form); const free = $('[data-doc-free]', form); if (!sel || !free) return; const sync = () => { free.hidden = sel.value !== MISC_DOC_TYPE; }; sel.addEventListener('change', sync); sync(); };
  const mountAudience = (form) => { const boxes = () => $$('input[name=audience]', form); boxes().forEach((el) => el.addEventListener('change', () => { const now = boxes().filter((i) => i.checked).map((i) => i.value); const next = new Set(audienceSync(now, el.value, choices, AUDIENCE_CONTROL)); boxes().forEach((i) => { i.checked = next.has(i.value); }); })); };
  const freeTextOf = (form) => { const el = $('[name="docTypeFree"]', form); return el ? el.value : ''; };
  const chosenType = (form) => resolveDocType(choiceFromTypeSelect($('[data-doc-type]', form)), freeTextOf(form));
  const chosenVisibility = (form) => visibilityFromChecked($$('input[name=audience]:checked', form).map((i) => i.value), choices, visOpts);
  if (keptView.dealId !== deal.id) keptView = { dealId: deal.id, q: '', sort: 'date', dir: 'desc' };
  const view = keptView;
  const docTabs = [['all', 'All files'], ['received', 'Received'], ['sent', 'Sent']];
  if (seeFolders) docTabs.push(['folders', 'Folders']);
  const canChangeFolders = manage && !viewOnly(user);
  const orderedFolders = [...realFolders].sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  const unfiled = folders.find((f) => f.virtual) || { id: '', name: 'Unfiled', count: 0, virtual: true };
  // Counts match the files this page can move. Sample rows stay in the store and are not listed.
  const fileCount = (id) => portalDocs.filter((d) => (id ? d.folderId === id : !d.folderId)).length;
  // Documents speed: on the hosted portal the folder numbers are the server's counts (right past the 1,000-row read limit).
  const serverCounts = typeof api.readDocumentCount === 'function' && folders.every((f) => typeof f.count === 'number');
  const folderRows = [...orderedFolders, unfiled].map((f) => ({ ...f, count: serverCounts ? f.count : fileCount(f.virtual ? '' : f.id) }));
  const openFolderRow = folderOpen
    ? (openId === '' ? unfiled : (orderedFolders.find((f) => f.id === openId) || null))
    : null;
  const moveChoices = portalDocs.map((d) => ({ id: d.id, label: `${d.name} (${d.folderName || 'Unfiled'})` }));
  const openMoveChoices = folderOpen
    ? portalDocs.filter((d) => (openId ? d.folderId === openId : !d.folderId)).map((d) => ({ id: d.id, label: d.name }))
    : [];
  const openMoveDest = orderedFolders.filter((f) => f.id !== openId);
  const openMoveForm = canChangeFolders ? (openMoveChoices.length ? html`<form id="movefile" class="form-grid" data-folder-move novalidate>
      <label class="span2">Document<select name="docId"><option value="">Choose a document</option>${options(openMoveChoices, '', (d) => d.label, (d) => d.id)}</select></label>
      <label class="span2">Move into<select name="folderId">${openId !== '' ? html`<option value="">Unfiled</option>` : ''}${options(openMoveDest, '', (f) => f.name, (f) => f.id)}</select></label>
      <p class="span2 err-text" data-move-err role="alert"></p>
      <div class="span2"><button class="m-btn" type="submit">Move</button></div>
    </form>` : html`<p class="muted" data-move-empty>No documents in this folder yet. Upload a file, then you can move it to another folder.</p>`) : '';
  const folderPane = html`<div data-doc-folders>
    <div class="box-title"><h2><span class="h-ico"></span>Document folders</h2>${canChangeFolders ? html`<button class="m-btn right" type="button" id="addfolder">Add folder</button>` : ''}</div>
    <p class="muted small">Folders on this order. The number is how many files are in each folder.</p>
    <div class="side-scroll"><table class="tbl striped" id="foldertable"><thead><tr><th>Folder</th><th>Files</th></tr></thead><tbody>
      ${folderRows.map((f) => html`<tr data-folder-row="${f.virtual ? 'unfiled' : f.id}"><td data-folder-name><a class="doc-link" href="${href('folders', f.virtual ? 'unfiled' : f.id)}" data-open-folder="${f.virtual ? 'unfiled' : f.id}">${f.name}</a></td><td data-folder-count="${f.virtual ? 'unfiled' : f.id}">${Number(f.count) || 0}</td></tr>`)}
    </tbody></table></div>
    ${canChangeFolders ? (moveChoices.length ? html`<form id="movefile" class="form-grid" novalidate>
      <label class="span2">Document<select name="docId"><option value="">Choose a document</option>${options(moveChoices, '', (d) => d.label, (d) => d.id)}</select></label>
      <label class="span2">Move into<select name="folderId"><option value="">Unfiled</option>${options(orderedFolders, '', (f) => f.name, (f) => f.id)}</select></label>
      <p class="span2 err-text" data-move-err role="alert"></p>
      <div class="span2"><button class="m-btn" type="submit">Move</button></div>
    </form>` : html`<p class="muted" data-move-empty>No documents on this order yet. Upload a file from All files, then come back here to put it in a folder.</p>`) : ''}
  </div>`;
  const sortHead = (k, label) => html`<th data-sort="${k}"><button type="button" class="th-sort" title="Sort by ${label}">${label} <span class="sort-arrows" aria-hidden="true"><span class="up">&#9650;</span><span class="dn">&#9660;</span></span></button></th>`;
  const rowHtml = (d) => html`<tr data-doc-item="${d.id}"><td class="center"><img class="fileico" src="assets/img/${icon(d.name)}" alt=""></td>
    <td data-doc-row="${d.id}"${d.wireInstructions ? raw(' data-wire-doc') : ''}><a href="#" data-open="${d.id}" class="doc-link">${d.name}</a>${d.wireInstructions ? html` ${pill('wire instructions - buyer only', 'warn')}` : ''}<br><span class="muted small">${d.docType ? html`<span data-doctype>${d.docType}</span> &middot; ` : ''}${fmtSize(d.size)}${d.hasContent ? '' : ' \u00b7 sample file'}</span></td>
    <td>${d.folderName || html`<span class="muted">Unfiled</span>`}</td><td>${fmtDateTime(d.createdAt)}</td><td data-doc-from>${d.uploadedByName || html`<span class="muted">Not recorded</span>`}${d.uploadedByRole ? html`<br><span class="muted small" data-doc-from-role>${d.uploadedByRole}</span>` : ''}</td><td>${d.description}</td><td>${clientView && d.sharedWithMe ? pill('Shared with you by CLA Title', 'info') : pill(VL(d.visibility), d.visibility === 'all' ? '' : 'info')}${!clientView && d.sharedWithClient ? html`<br><span data-shared-client="${d.id}">${pill('shared with the buyer', 'ok')}</span><br><span class="muted small">by ${d.sharedWithClientByName} ${fmtDateTime(d.sharedWithClientAt)}</span>` : ''}${!clientView && d.sharedWithSeller ? html`<br><span data-shared-seller="${d.id}">${pill('shared with the seller', 'ok')}</span><br><span class="muted small">by ${d.sharedWithSellerByName} ${fmtDateTime(d.sharedWithSellerAt)}</span>` : ''}</td>
    <td class="nowrap">${runsOrders(user) || d.uploadedBy === user.id || manage || canRename ? html`<button class="ghost" data-meta="${d.id}">Details</button>` : ''}${manage && isPdfDoc(d) ? html` <button class="ghost" data-sign="${d.id}">Send for signature</button>` : ''}${canFileSigned && tab !== 'sent' && signedReqOf.has(d.id) ? html` <button class="ghost" data-signed-folder="${signedReqOf.get(d.id)}">Save to folder</button>` : ''}${canShareClient && d.buyerShareable ? html` <button class="ghost" data-share-client="${d.id}" data-share-on="${d.sharedWithClient ? '0' : '1'}">${d.sharedWithClient ? 'Stop sharing with buyer' : 'Share with buyer'}</button>` : ''}${canShareClient && d.sellerShareable ? html` <button class="ghost" data-share-seller="${d.id}" data-share-on="${d.sharedWithSeller ? '0' : '1'}">${d.sharedWithSeller ? 'Stop sharing with seller' : 'Share with seller'}</button>` : ''}</td></tr>`;
  const ordered = view.sort ? sortDocs(shown, view.sort, view.dir) : shown;
  // Newest first is the server's order, so a page drawn in that order is right; any other order or a search waits for every row (see mount).
  const firstDraw = ordered.slice(0, DOC_FIRST_DRAW);
  const rows = firstDraw.map(rowHtml);
  const moreLabel = (drawnRead, all) => `Show more (${drawnRead} of ${all} shown)`;
  const fileList = rows.length ? html`<div class="filter-bar" data-doc-tools><label>Search <input type="search" data-doc-search placeholder="File name, type, folder or sender" autocomplete="off" value="${view.q}"></label> <span class="muted small" data-doc-count role="status"></span></div>
    <table class="tbl striped" id="doctable"><thead><tr>${sortHead('type', 'File Type')}${sortHead('name', 'File Name')}${sortHead('folder', 'Folder')}${sortHead('date', 'Date')}${sortHead('from', 'From')}<th>Additional Instruction</th><th>Access</th><th></th></tr></thead><tbody>${rows}<tr data-doc-nomatch hidden><td colspan="8" class="muted center">No documents match your search.</td></tr></tbody></table>
    ${paged && serverAll > readCount ? html`<p data-doc-more><button type="button" class="ghost" data-doc-more-btn>${moreLabel(splitTab && mineCopies.length ? shown.length : readCount, total)}</button></p>` : ''}` : html`<p class="muted" data-docs-empty>${folderOpen ? 'No documents in this folder yet.' : 'No documents have been shared on this file yet.'}</p>`;
  const openPane = html`<div data-doc-folder-open="${openFolderRow ? (openFolderRow.virtual ? 'unfiled' : openFolderRow.id) : 'missing'}">
    <p class="muted small"><a href="${href('folders', null)}" data-folder-back>All folders</a></p>
    <div class="box-title"><h2><span class="h-ico"></span><span data-open-folder-name>${openFolderRow ? openFolderRow.name : 'Folder'}</span></h2></div>
    ${openFolderRow ? fileList : html`<p class="muted" data-folder-missing>That folder is not on this order.</p>`}
    ${openFolderRow ? openMoveForm : ''}
  </div>`;
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Documents &amp; Files</h2>${canUpload ? html`<button class="m-btn right" id="upbtn">Upload here</button> <button class="ghost right" id="sharefiles">Share Files</button>` : ''}</div>
    <div class="folder-bar" data-folder-bar hidden><a class="folder ${folder === null ? 'active' : ''}" href="${href(tab, null)}">All folders</a>${folders.map((f) => html`<a class="folder ${folder === f.id ? 'active' : ''}" href="${href(tab, f.id)}" data-fid="${f.id}">${f.name} <span class="muted">${f.count}</span></a>`)}
      ${manage ? html`<button class="ghost" id="newfolder">+ Folder</button>${folder ? html` <button class="ghost" id="renamefolder">Rename folder</button>` : ''}` : ''}</div>
    <ul class="nav-tabs" data-doc-tabs>${docTabs.map(([k, l]) => html`<li><a class="${k === tab ? 'active' : ''}" href="${k === 'folders' ? href(k, null) : href(k, folder)}" data-doc-tab="${k}">${l}</a></li>`)}</ul>
    ${tab === 'folders' ? (folderOpen ? openPane : folderPane) : fileList}
    <p class="muted small">Documents are kept permanently. They cannot be deleted.</p>${entBlock}
    ${signaturesTable(sigs, { manage, staff: staffView, canFile: canFileSigned && tab !== 'sent', folders: realFolders, docs })}`;
  return { title: 'Documents', crumbs: [['Documents']], body, mount(root) {
    // Documents speed: one click handler per table instead of one per row, so rows added later work the same.
    // It sits on this page's own tables (new on every draw), so it never piles up across pages.
    const onRowClick = guard(async (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-open],[data-meta],[data-sign],[data-share-client],[data-share-seller]') : null;
      if (!t || !e.currentTarget.contains(t)) return;
      if (t.dataset.open !== undefined) { e.preventDefault(); downloadNamed(await api.getDocumentContent(t.dataset.open)); return; }
      if (t.dataset.meta !== undefined) { meta(docs.find((d) => d.id === t.dataset.meta)); return; }
      if (t.dataset.sign !== undefined) { signReq(docs.find((d) => d.id === t.dataset.sign)); return; }
      if (t.dataset.shareClient !== undefined) { const on = t.dataset.shareOn === '1';
        await api.shareDocumentWithClient(t.dataset.shareClient, on); toast(on ? 'Shared with the buyer (in the portal only; nothing is emailed)' : 'No longer shared with the buyer'); refresh(); return; }
      if (t.dataset.shareSeller !== undefined) { const on = t.dataset.shareOn === '1';
        await api.shareDocumentWithSeller(t.dataset.shareSeller, on); toast(on ? 'Shared with the seller (in the portal only; nothing is emailed)' : 'No longer shared with the seller'); refresh(); }
    });
    const tables = [$('#doctable', root), $('#entity-docs', root)].filter(Boolean);
    tables.forEach((el) => el.addEventListener('click', onRowClick));
    $$('[data-open]', root).forEach((el) => { if (!tables.some((tb) => tb.contains(el))) el.addEventListener('click', (e) => onRowClick({ target: el, currentTarget: el, preventDefault: () => e.preventDefault() })); });
    // Matt, Nov 11: search and sort run in the browser on the rows already loaded for this tab (js/data/doc-list.js).
    const tbody = $('#doctable tbody', root); const search = $('[data-doc-search]', root);
    if (tbody && search) {
      const none = $('[data-doc-nomatch]', tbody);
      const moreP = $('[data-doc-more]', root); const moreBtn = $('[data-doc-more-btn]', root);
      let list = shown.slice();                 // every row read for this tab so far
      const drawn = new Set(firstDraw.map((d) => d.id));
      let busy = null;                          // the slice drawing or page reading now
      const alive = () => tbody.isConnected;
      // Adds rows a slice at a time: each slice stops after about 30 ms and the browser gets a turn before the next one.
      const drawRows = async (items) => {
        let k = 0;
        while (k < items.length) {
          if (!alive()) return;
          const t0 = performance.now(); let out = '';
          while (k < items.length) { const d = items[k++]; if (drawn.has(d.id)) continue; drawn.add(d.id); out += toText(rowHtml(d)); if (docSliceDone(t0, performance.now(), 20)) break; }
          if (out) none.insertAdjacentHTML('beforebegin', out);
          if (k < items.length) await nextTask();
        }
      };
      const adjusted = splitTab && mineCopies.length > 0;
      const showMore = () => { if (!moreP) return; const left = paged && serverAll > readCount; moreP.hidden = !left; if (moreBtn) { moreBtn.textContent = moreLabel(adjusted ? list.length : readCount, total); moreBtn.disabled = false; } };
      const readPage = async (offset, limit) => {
        const pg = await api.listDocumentsPage(deal.id, { ...pageArgs, offset, limit });
        const got = ((pg && pg.rows) || []).map((d) => docListRow(d, folders));
        if (pg && typeof pg.total === 'number' && (pg.from === pageFrom || pageFrom === 'all')) serverTotal = pg.total;
        readCount += got.length;
        const known = new Set(docs.map((d) => d.id)); const fresh = got.filter((d) => !known.has(d.id));
        docs = docs.concat(fresh);
        if (!got.length) serverTotal = readCount;     // nothing more came back: what was read is all there is
        serverAll = serverTotal !== null ? serverTotal : readCount;
        let add;
        if (adjusted) {
          // FF-125 follow-up: rebuild this tab's list from every server row read so far plus the copies of mine that belong in it
          const seen = new Set(serverRows.map((d) => d.id)); serverRows = serverRows.concat(got.filter((d) => !seen.has(d.id)));
          const before = new Set(list.map((d) => d.id));
          list = buildShown(serverAll, readCount);
          add = list.filter((d) => !before.has(d.id));
        } else { add = shownOf(fresh); list = list.concat(add); }
        total = serverTotal !== null ? displayTotal(serverTotal, readCount) : list.length;
        return add;
      };
      const readAll = async () => { while (paged && readCount < serverAll) { const add = await readPage(readCount, DOC_ALL_PAGE); if (!add.length && readCount >= serverAll) break; if (!alive()) return; } };
      // FF-125 follow-up: a copy of mine released by "Show more" can belong above rows already drawn; put the rows back in list order.
      const reorderList = () => { const rowsById = byId(); list.forEach((d) => { const tr = rowsById.get(d.id); if (tr) tbody.insertBefore(tr, none); }); };
      const byId = () => { const m = new Map(); $$('tr[data-doc-item]', tbody).forEach((r) => m.set(r.dataset.docItem, r)); return m; };
      const marks = () => $$('#doctable th[data-sort]', root).forEach((th) => { const on = th.dataset.sort === view.sort; if (on) th.setAttribute('aria-sort', view.dir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
        $('.up', th).classList.toggle('on', on && view.dir === 'asc'); $('.dn', th).classList.toggle('on', on && view.dir === 'desc'); });
      const newestFirst = () => !view.sort || (view.sort === 'date' && view.dir === 'desc');
      // Search and any other order need every row of this tab: read the rest, draw them a slice at a time, then sort and filter.
      const apply = async () => {
        if (paged && (view.q || !newestFirst()) && readCount < total) {
          if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'Loading every document to search and sort\u2026'; }
          await readAll(); if (!alive()) return;
        }
        if (view.q || !newestFirst() || !paged) await drawRows(view.sort ? sortDocs(list, view.sort, view.dir) : list);
        if (!alive()) return;
        const vis = new Set(list.filter((d) => docMatches(d, view.q)).map((d) => d.id)); const rowsById = byId();
        (view.sort ? sortDocs(list, view.sort, view.dir) : list).forEach((d) => { const tr = rowsById.get(d.id); if (tr) { tbody.insertBefore(tr, none); tr.hidden = !vis.has(d.id); } });
        if (none) none.hidden = vis.size > 0;
        const count = $('[data-doc-count]', root); if (count) count.textContent = vis.size === list.length ? '' : `${vis.size} of ${list.length} shown`;
        showMore();
      };
      const run = (fn) => { const next = (busy || Promise.resolve()).then(fn, fn); busy = next.catch((e) => toast(plainError(e).text, 'err')); return busy; };
      search.addEventListener('input', () => { view.q = search.value; run(apply); });
      $$('#doctable th[data-sort] button', root).forEach((b) => b.addEventListener('click', () => { const k = b.closest('th').dataset.sort;
        view.dir = k === view.sort ? (view.dir === 'asc' ? 'desc' : 'asc') : (DOC_SORT_DIR[k] || 'asc'); view.sort = k; marks(); run(apply); }));
      if (moreBtn) moreBtn.addEventListener('click', () => run(async () => { moreBtn.disabled = true; const add = await readPage(readCount, DOC_PAGE); await drawRows(add); await apply(); if (adjusted && newestFirst() && !view.q) reorderList(); }));
      marks();
      // The rest of the first page is drawn right after the page shows, a slice at a time.
      run(async () => { await drawRows(ordered); if (view.q || !newestFirst()) await apply(); else showMore(); });
    }
    const ub = $('#upbtn', root); if (ub) ub.addEventListener('click', upload);
    const sfb = $('#sharefiles', root); if (sfb) sfb.addEventListener('click', guard(() => composeModal({ api, deal, user, go: (p) => { location.hash = p; } }, { title: 'New Conversation', withFiles: true })));
    mountSignatures(root, { api, sigs, docs, folders: realFolders, canFile: canFileSigned, refresh });   // ESIGN-1: Certificate, Save signed copy, Cancel; FF-125: Save to folder
    // FF-125: the same "Save to folder" on the signed document's own row in the documents list (rows added later included)
    if (canFileSigned) $('#doctable', root)?.addEventListener('click', guard((e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-signed-folder]') : null; if (!b) return;
      signedFolderModal(api, sigs.find((z) => z.id === b.dataset.signedFolder), { docs, folders: realFolders, refresh });
    }));
    const nf = $('#newfolder', root); if (nf) nf.addEventListener('click', guard(async () => { const n = prompt('New folder name'); if (!n) return; await api.createFolder({ scope: 'deal', dealId: deal.id, name: n }); toast('Folder created'); refresh(); }));
    const rf = $('#renamefolder', root); if (rf) rf.addEventListener('click', guard(async () => { const cur = folders.find((f) => f.id === folder); const n = prompt('Rename folder', cur ? cur.name : ''); if (!n) return; await api.renameFolder(folder, n); refresh(); }));
    const addBtn = $('#addfolder', root); if (addBtn) addBtn.addEventListener('click', () => addFolder());
    const moveForm = $('#movefile', root); if (moveForm) moveForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('[data-move-err]', moveForm); const btn = $('button[type=submit]', moveForm);
      const docId = moveForm.elements.docId.value; const folderId = moveForm.elements.folderId.value || null;
      if (!docId) { err.textContent = 'Choose a document to move.'; return; }
      const doc = portalDocs.find((d) => d.id === docId);
      if (doc && (doc.folderId || null) === folderId) { err.textContent = 'That document is already in this folder.'; return; }
      err.textContent = ''; if (btn.disabled) return; btn.disabled = true;
      try { await api.moveDocument(docId, folderId); toast('Document moved'); refresh(); }
      catch (ex) { err.textContent = plainError(ex).text; toast(err.textContent, 'err'); btn.disabled = false; }
    });
  } };

  function addFolder() {
    const m = modal('Add folder', html`<form id="aff" class="form-grid" novalidate>
      <label class="span2">Folder name<input name="name" maxlength="120" autocomplete="off"></label>
      <p class="span2 err-text" data-folder-err role="alert"></p>
      <div class="span2"><button class="m-btn" type="submit">Add folder</button> <button type="button" class="ghost" data-close>Cancel</button></div>
    </form>`);
    const form = $('#aff', m); const err = $('[data-folder-err]', form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = String(form.elements.name.value || '').trim();
      if (!name) { err.textContent = 'Type a folder name.'; return; }
      if (realFolders.some((f) => String(f.name).toLowerCase() === name.toLowerCase())) { err.textContent = 'A folder with this name already exists on this order. Use that folder or type a different name.'; return; }
      const btn = $('button[type=submit]', form); err.textContent = ''; if (btn.disabled) return; btn.disabled = true;
      try { await api.createFolder({ scope: 'deal', dealId: deal.id, name }); closeModal(); toast('Folder created'); refresh(); }
      catch (ex) { err.textContent = plainError(ex).text; toast(err.textContent, 'err'); btn.disabled = false; }
    });
  }

  function upload() {
    let queue = [];
    const m = modal('Upload documents', html`<form id="uf" class="form-grid" novalidate>
      <label class="span2">Add files <span class="muted small">(${ALLOWED_UPLOAD_EXT.join(', ')}; max ${formatUploadMax(MAX_UPLOAD_BYTES)} each. Choosing more files adds them. Each file keeps the type, folder, and who can see it below.)</span><input type="file" name="file" multiple data-upload-files></label>
      <ul class="plain" data-upload-queue></ul>
      <p class="span2"><button type="button" class="ghost" data-upload-clear>Clear selected files</button></p>
      ${typeFields('', !staffView)}
      <label class="span2">Additional instruction<input name="description" maxlength="500"></label>
      <label class="span2">Folder<select name="folderId"><option value="">Unfiled</option>${options(realFolders, folderOpen ? openId : (folder && folder !== 'unfiled' ? folder : ''), (f) => f.name, (f) => f.id)}</select></label>${audienceFields(visOpts[0])}${staffView ? html`<label class="check span2"><input type="checkbox" name="wireInstructions" data-wire-mark> Wire instructions (buyer clients and CLA Title only; agents never see it, whatever "Who can see it" says)</label>` : ''}${isClient(user.role) ? html`<p class="span2 muted small" data-share-note>${user.role === 'Client-Buyer' ? BUYER_SHARE_NOTE : CLIENT_SHARE_NOTE}</p>` : html`<p class="span2 muted small" data-staff-share>CLA staff only means every CLA staff role on the portal, including the processor, coordinator, and sales. It is not limited to the processor, and the other side does not see it.</p>`}
      <p class="span2 err-text" data-upload-err role="alert"></p>
      <div class="span2"><button class="m-btn" type="submit" data-upload-submit>Upload</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    const form = $('#uf', m); const err = $('[data-upload-err]', form); const list = $('[data-upload-queue]', form); const input = $('[data-upload-files]', form);
    enableFileDrop(input);   // MF-173: dropped files go through the same change handler as chosen files
    const canName = !staffView; // MF-089: buyer, seller, and agent can name a file on upload
      const existing = () => (docs || []).map((d) => d.name);
      const names = new Map(); // queueKey -> display name
      const escName = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const nameOf = (file) => names.get(queueKey(file)) || file.name;
      const draw = () => { list.innerHTML = queue.length ? queue.map((file, i) => {
        const shown = nameOf(file);
        const nameField = canName ? `<label class="upload-name">Name <input type="text" data-upload-name="${i}" value="${escName(shown)}" maxlength="200" aria-label="Name for ${escName(file.name)}"></label>` : escName(shown);
        return `<li data-queued="${i}">${nameField} <button type="button" class="ghost" data-upload-remove="${i}">Remove</button></li>`;
      }).join('') : '<li class="muted">No files selected.</li>';
      $$('[data-upload-remove]', list).forEach((b) => b.addEventListener('click', () => { const file = queue[Number(b.dataset.uploadRemove)]; if (file) names.delete(queueKey(file)); queue = removeFromQueue(queue, Number(b.dataset.uploadRemove)); draw(); }));
      $$('[data-upload-name]', list).forEach((inp) => inp.addEventListener('input', () => { const file = queue[Number(inp.dataset.uploadName)]; if (file) names.set(queueKey(file), inp.value); })); };
    input.addEventListener('change', () => { const typeSel = $('[data-doc-type]', form); const typeBefore = typeSel ? typeSel.value : '';
      const added = addToQueue(queue, [...input.files]); queue = added.queue;
      const taken = new Set(existing().map((n) => String(n || '').toLowerCase()));
      queue.forEach((file) => { if (names.has(queueKey(file))) taken.add(String(nameOf(file) || '').toLowerCase()); });
      const notes = [];
      queue.forEach((file) => {
        if (names.has(queueKey(file))) return;
        const start = file.name;
        const next = canName ? nextAvailableDocumentName(start, taken) : start;
        names.set(queueKey(file), next); taken.add(String(next).toLowerCase());
        if (canName && next !== start) notes.push(`A file named ${start} is already on this file or in this selection. It will be saved as ${next} unless you rename it.`);
      });
      err.textContent = notes.join(' ') || (added.skipped.length ? added.skipped.map((z) => `${z.name}: ${z.reason}`).join(' ') : '');
      try { input.value = ''; } catch (e) { /* the chosen files are already in the list */ }
      // A phone can blank the document type when the file box is cleared. Put Miscellaneous/Other (or whatever was chosen) back.
      if (typeSel) { const after = typeSel.value || ''; const kept = docTypeAfterFileClear(typeBefore || '', after); if (kept !== after) {
        try { typeSel.value = kept; } catch (e) { const opt = [...typeSel.options].find((o) => o.value === kept); if (opt) opt.selected = true; }
        typeSel.dispatchEvent(new Event('change', { bubbles: true })); } }
      draw(); });
    $('[data-upload-clear]', form).addEventListener('click', () => { queue = []; names.clear(); err.textContent = ''; draw(); });
    draw(); mountType(form); mountAudience(form);
    form.addEventListener('submit', async (e) => { e.preventDefault(); const btn = $('[data-upload-submit]', form); err.textContent = '';
      if (!queue.length) { err.textContent = 'Choose a file to upload.'; toast('Choose a file to upload.', 'err'); return; }
      const typed = uploadTypeResult({ choice: choiceFromTypeSelect($('[data-doc-type]', form)), freeText: freeTextOf(form), required: !staffView });
      if (typed.error) { err.textContent = typed.error; toast(typed.error, 'err'); return; }
      const f = formData(form); const seen = chosenVisibility(form);
      if (seen.error) { err.textContent = seen.error; toast(seen.error, 'err'); return; }
      if (btn.disabled) return; btn.disabled = true; btn.textContent = 'Uploading…';
      const pending = queue.slice(); const docType = typed.docType;
      const kept = new Set();
      try {
        const displayNames = pending.map((file) => cleanDocumentName(nameOf(file)) || file.name);
        const result = await uploadDocumentBatch(pending, async (file, name) => {
          try {
            const dataUrl = await readFile(file);
            const slots = form._uploads || (form._uploads = new Map()); const key = [file.name, file.size, file.lastModified].join('\0');
            if (!slots.has(key)) slots.set(key, {});
            const id = sameUploadId(slots.get(key), file);
            return await api.addDocument(deal.id, { id, name: name || file.name, description: f.description, mimeType: file.type, size: file.size, dataUrl, file, visibility: clientShareVisibility(user.role, seen.visibility), folderId: f.folderId || null, docType, wireInstructions: staffView && !!f.wireInstructions });
          } catch (e) { kept.add(file); throw e; }
        }, docs.map((d) => d.name), { names: displayNames, onDuplicate: canName ? 'suffix' : 'reject' });
        if (canName && result.renamed && result.renamed.length) {
          err.textContent = result.renamed.map((z) => `A file named ${z.from} is already on this file. It was saved as ${z.to}.`).join(' ');
        }
        // A phone photo is often saved as image-2.jpg. Match the file itself, not only the original name, so a refusal does not drop it.
        queue = pending.filter((file) => kept.has(file) || result.failed.some((z) => z.name === file.name || z.name === (cleanDocumentName(nameOf(file)) || file.name)));
        draw();
        if (result.saved.length && !result.failed.length) { closeModal(); toast(`${result.saved.length} uploaded`); refresh(); return; }
        err.textContent = result.failed.map((z) => `${z.name}: ${uploadFailureText(z.reason)}`).join(' ');
        toast(err.textContent, 'err'); btn.disabled = false; btn.textContent = 'Upload';
      } catch (ex) { err.textContent = uploadFailureText(ex.message); toast(err.textContent, 'err'); btn.disabled = false; btn.textContent = 'Upload'; } });
  }
  // ESIGN-1 (John, Dec 9 2026): CLA's own e-signing. Processor / pre-processor / coordinator pick who signs a PDF.
  async function signReq(d) { await requestSignatureModal({ api, doc: d, onDone: refresh }); }
  function meta(d) {
    const canMeta = runsOrders(user) || d.uploadedBy === user.id;
    const m = modal('Document details', html`<form id="mf" class="form-grid">${canRename ? html`<label class="span2">Name <span class="req" aria-hidden="true">*</span><input name="docName" value="${d.name}" maxlength="200" required></label>
      <p class="span2 muted small">This is the name everyone on the file sees. The stored file stays the same.</p>` : html`<p class="span2"><strong>${d.name}</strong></p>`}
      ${canMeta ? html`${typeFields(d.docType)}
      <label class="span2">Additional instruction<input name="description" value="${d.description}"></label>
      ${audienceFields(d.visibility)}` : ''}
      ${canMeta && staffView ? html`<label class="check span2"><input type="checkbox" name="wireInstructions" data-wire-mark ${d.wireInstructions ? raw('checked') : ''}> Wire instructions (buyer clients and CLA Title only)</label>` : ''}
      ${manage ? html`<label class="span2">Folder<select name="folderId"><option value="">Unfiled</option>${options(realFolders, d.folderId || '', (f) => f.name, (f) => f.id)}</select></label>` : ''}
      <p class="span2 muted small">Documents cannot be deleted.</p>
      <div class="span2"><button class="m-btn" type="submit">Save</button> <button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    const mf = $('#mf', m); mountType(mf); mountAudience(mf);
    mf.addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = formData(e.target); const seen = chosenVisibility(e.target); if (canMeta && seen.error) { toast(seen.error, 'err'); return; }
      if (canRename) {
        const typed = String(f.docName || '').trim();
        const nameErr = renameNameError(typed, d.name);
        if (nameErr) { toast(nameErr, 'err'); return; }
        const newName = applyKeptExtension(typed, d.name);
        if (newName !== d.name) {
          const warn = wireRenameWarning(d.name, newName);
          if (warn && !confirm(warn)) return;
          await api.renameDocument(d.id, typed);
        }
      }
      if (canMeta) await api.updateDocumentMeta(d.id, { description: f.description, visibility: clientShareVisibility(user.role, seen.visibility || d.visibility), docType: chosenType(e.target, f), ...(staffView ? { wireInstructions: !!f.wireInstructions } : {}) });
      if (manage && (f.folderId || null) !== (d.folderId || null)) await api.moveDocument(d.id, f.folderId || null); closeModal(); toast('Saved'); refresh(); }));
  }
}
