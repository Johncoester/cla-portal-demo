/* Document type list for an upload (MF-005).
 * Miscellaneous/Other is first. Choosing it reveals a free-text label.
 * The stored value stays in documents.doc_type. A blank free-text field stores Other.
 * Hosted rows still have to pass documents_doc_type_check until the free-text migration is applied. */
export const MISC_DOC_TYPE = 'Other';
export const MISC_DOC_LABEL = 'Miscellaneous/Other';
export const DOC_TYPE_MAX = 80;
/* Shown when a buyer, seller, or agent tries to upload with the type still on Choose… The file stays in the list. */
export const DOC_TYPE_REQUIRED = 'Choose a document type, then try again. Your file is still here.';

export function orderedDocTypes(types) {
  const rest = [];
  for (const t of types || []) {
    if (t && t !== MISC_DOC_TYPE && !rest.includes(t)) rest.push(t);
  }
  return [MISC_DOC_TYPE, ...rest];
}

export function docTypeLabel(type) {
  return type === MISC_DOC_TYPE ? MISC_DOC_LABEL : type;
}

export function cleanDocType(value) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, DOC_TYPE_MAX);
}

/* The menu value is Other. A phone can report the words the person saw instead. */
export function canonicalDocChoice(choice) {
  const picked = cleanDocType(choice);
  if (!picked) return '';
  if (picked === MISC_DOC_TYPE || picked === MISC_DOC_LABEL) return MISC_DOC_TYPE;
  if (/^misc(?:ellaneous)?(?:\s*\/\s*other)?$/i.test(picked)) return MISC_DOC_TYPE;
  return picked;
}

/* choice is the select value. freeText is used only when the choice is Miscellaneous/Other.
 * Typing Misc or Miscellaneous/Other in the free-text box is the same as leaving it blank. */
export function resolveDocType(choice, freeText) {
  const picked = canonicalDocChoice(choice);
  if (!picked) return '';
  if (picked !== MISC_DOC_TYPE) return picked;
  const free = cleanDocType(freeText);
  if (!free || canonicalDocChoice(free) === MISC_DOC_TYPE) return MISC_DOC_TYPE;
  return free;
}

/* Clearing the file box on a phone can put the document type back on Choose…. Keep the choice that was there. */
export function docTypeAfterFileClear(before, after) {
  if (cleanDocType(before) && !cleanDocType(after)) return before;
  return after == null ? '' : after;
}

/* Read the live menu. If it reports the Misc label instead of Other, use Other. A blank menu stays blank. */
export function choiceFromTypeSelect(select) {
  if (!select) return '';
  const value = canonicalDocChoice(select.value);
  if (value) return select.value;
  const opt = select.options && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
  const text = opt ? opt.textContent : '';
  if (canonicalDocChoice(text) === MISC_DOC_TYPE) return MISC_DOC_TYPE;
  return select.value || '';
}

/* required is true for a buyer, seller, or agent. Staff may still leave the type blank. */
export function uploadTypeResult({ choice, freeText, required }) {
  const docType = resolveDocType(choice, freeText);
  if (required && !docType) return { docType: '', error: DOC_TYPE_REQUIRED };
  return { docType, error: '' };
}

/* A stored custom label reopens as Miscellaneous/Other plus the typed text. */
export function docTypeEditorState(stored, known) {
  const value = cleanDocType(stored);
  if (!value) return { choice: '', free: '' };
  if (value !== MISC_DOC_TYPE && (known || []).includes(value)) return { choice: value, free: '' };
  return { choice: MISC_DOC_TYPE, free: value === MISC_DOC_TYPE ? '' : value };
}

/* Accept a listed type or a short free-text label. Empty stays empty. */
export function acceptDocType(value) {
  return cleanDocType(value);
}
