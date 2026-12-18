/* Task templates = DEFINITIONS (versioned). Each participant gets their own task COPY that records templateId + templateVersion.
 * Publishing a new version never changes existing copies. Mirrored in SQL table public.task_templates (fields as jsonb).
 * Intake forms follow the old portal's task pages (Tasks.php): ID upload, personal info, title vesting, lender, HOA, outstanding mortgage, home warranty, commissions.
 * Deliberately NOT collected: SSNs (the old portal asked for them; that needs a separate secure decision).
 * DELEGATION: agentRoles = which agent roles may fill a CLIENT's copy for them (only the agent on the client's own side, on that order).
 * Admin / processor change it on the Task Templates page (setTemplateAgentRoles). Personal items can never be delegated: see delegationLocked(). */
import { isRealDate, phoneOk, fmtPhone, PHONE_MSG, routingOk, accountOk } from './constants.js?v=202612080470';
const yn = ['Yes', 'No'];
const F = (k, label, type, req = false, extra = {}) => ({ k, label, type, req, ...extra });
/* MF-094 (Matt Landsberg, Portal Feedback Dec 1 2026, confirmed the same day): the optional notes
 * line on Personal information and How you want your proceeds. Same field key (notes), not required.
 * Every version that asked this question uses the new wording, because a saved copy still reads the
 * label from the version it points at. */
export const ADDITIONAL_NOTES_LABEL = 'Additional instructions or notes';
const none = (label) => F('none', label, 'checkbox');
const PERSONAL_V1 = [F('full_name', 'Full legal name', 'text', true), F('email', 'Email', 'email', true), F('cell_phone', 'Cell phone', 'phone', true),
  F('current_address', 'Current address', 'text', true), F('marital_status', 'Marital status', 'select', true, { opts: ['Single', 'Married', 'Divorced', 'Widowed'] }),
  F('attending_closing', 'Will you attend the closing?', 'select', true, { opts: yn })];
// ---- Matt, Nov 3 (migration 26) ----
// Field option `roles`: the field is only on copies for those roles (settlement type is a SELLER-only choice; buyers always settle in person).
// fieldsForRole() is applied wherever a copy's fields are shown or validated (mock getTask / saveTaskForm / updateTask; SQL private.fields_for_role).
export const fieldsForRole = (fields, role) => (fields || []).filter((f) => !f.roles || f.roles.includes(role))
  .map((f) => (f.roleLabels && f.roleLabels[role] ? { ...f, label: f.roleLabels[role] } : f));   // FF-068 #11: one question, worded per role
// Power of attorney (buyers and sellers): who the attorney-in-fact ("your Agent") is, how they are related, how to reach them, and why a POA is needed.
const POA_YES = ['power_of_attorney', 'Yes'];
export const POA_FIELDS = [F('power_of_attorney', 'Will you use a power of attorney?', 'select', false, { opts: yn }),
  F('poa_agent_name', 'Who is your Agent? (the person who will sign for you under the power of attorney)', 'text', true, { when: POA_YES }),
  F('poa_agent_relationship', 'Relationship to you', 'text', true, { when: POA_YES }),
  F('poa_agent_phone', "Agent's phone", 'phone', true, { when: POA_YES }), F('poa_agent_email', "Agent's email", 'email', false, { when: POA_YES }),
  F('poa_reason', 'Why is a power of attorney needed?', 'textarea', true, { when: POA_YES })];
// "+ Add entity": a checkbox shown as a + button (plus: true). When ticked, the entity questions and the entity documents are asked for.
// The documents are optional on the form (not every entity has all three, e.g. a trust); staff see which are still missing (listEntityDocRequests).
const ENT = ['is_entity', true];
export const ENTITY_TYPES = ['LLC', 'Corporation', 'Partnership', 'Trust', 'Other'];
export const ENTITY_DOCS = [['entity_doc_operating', 'Operating Agreement', 'Operating agreement / amendments'], ['entity_doc_amendments', 'Amendments to the Operating Agreement (if any)', 'Operating agreement / amendments'],
  ['entity_doc_good_standing', 'Certificate of Good Standing', 'Certificate of good standing'], ['entity_doc_articles', 'Articles of Organization', 'Articles of organization']];
export const ENTITY_FIELDS = [F('is_entity', 'Add entity (I am buying / selling as an LLC, corporation, partnership or trust)', 'checkbox', false, { plus: true }),
  F('entity_name', 'Entity name (exactly as registered)', 'text', true, { when: ENT }), F('entity_type', 'Entity type', 'select', true, { when: ENT, opts: ENTITY_TYPES }),
  F('entity_state', 'State where the entity was formed', 'state', true, { when: ENT }), F('entity_signer_name', 'Authorized signer (full name)', 'text', true, { when: ENT }),
  F('entity_signer_title', "Signer's title (e.g. Managing Member, President, Trustee)", 'text', true, { when: ENT }),
  F('entity_docs_note', 'Entity documents we need', 'info', false, { when: ENT, text: 'Please attach the Operating Agreement and any amendments, a Certificate of Good Standing, and the Articles of Organization. If you do not have one yet, save your progress and add it later, or upload it on the Documents tab.' }),
  ...ENTITY_DOCS.map(([k, label, docType]) => F(k, label, 'doc', false, { when: ENT, docType }))];
const PERSONAL_V3 = [...PERSONAL_V1, F('settlement_type', 'In-person or online settlement?', 'select', true, { opts: ['In person', 'Online'], roles: ['Client-Seller'] }),
  ...POA_FIELDS, ...ENTITY_FIELDS, F('notes', ADDITIONAL_NOTES_LABEL, 'textarea')];
// ---- Matt, Nov 3 (b) (migration 31, storage v23): "Entity Representative" when a buyer / seller is an entity: the person CLA deals with for the entity
// (name, title or role, phone, email). Optional: often the same person as the authorized signer. Asked inside "+ Add entity", before the documents.
// Place Order can record it too (per buyer / seller row); it is then pre-filled on that person's Personal information copy.
export const ENTITY_REP_FIELDS = [F('entity_rep_name', 'Entity Representative (full name; leave blank if it is the authorized signer)', 'text', false, { when: ENT }),
  F('entity_rep_title', "Representative's title or role", 'text', false, { when: ENT }), F('entity_rep_phone', "Representative's phone", 'phone', false, { when: ENT }),
  F('entity_rep_email', "Representative's email", 'email', false, { when: ENT })];
const ENTITY_FIELDS_V4 = (() => { const i = ENTITY_FIELDS.findIndex((f) => f.k === 'entity_docs_note'); return [...ENTITY_FIELDS.slice(0, i), ...ENTITY_REP_FIELDS, ...ENTITY_FIELDS.slice(i)]; })();
const PERSONAL_V4 = [...PERSONAL_V1, F('settlement_type', 'In-person or online settlement?', 'select', true, { opts: ['In person', 'Online'], roles: ['Client-Seller'] }),
  ...POA_FIELDS, ...ENTITY_FIELDS_V4, F('notes', ADDITIONAL_NOTES_LABEL, 'textarea')];
// FF-020 (Francis): buyer Personal information. Current address and "Will you attend the closing?" are already on this form.
// The survey question is always shown: the file has no "survey is optional" flag. Maryland first-time is states: ['MD'] only.
// Not included, waiting on John: full SSN, confirmed spouse match.
const BUYER_ONLY = ['Client-Buyer'];
const buyerYn = (k, label, extra = {}) => F(k, label, 'select', false, { opts: yn, roles: BUYER_ONLY, ...extra });
// MF-073 (Matt, Nov 25 2026): Citizenship is a dropdown. JN-CITIZEN-1 had made it a typed line.
// Leftover typed answers stay visible and can be saved again until someone picks a new option.
export const CITIZENSHIP_OPTS = ['U.S. Citizen', 'U.S. National', 'Lawful Permanent Resident', 'Non-Citizen Authorized to Work'];
export const CITIZENSHIP_KEEP = ['US Citizen', 'US citizen', 'US', 'Permanent Resident', 'Non-Resident Alien', 'Other'];
export const BUYER_PERSONAL_FIELDS = [
  F('citizenship', 'Citizenship', 'select', false, { opts: CITIZENSHIP_OPTS, keep: CITIZENSHIP_KEEP, roles: BUYER_ONLY }),
  F('gender', 'Gender', 'select', false, { opts: ['Female', 'Male', 'Nonbinary', 'Prefer not to say'], roles: BUYER_ONLY }),
  F('date_of_birth', 'Date of birth', 'date', false, { roles: BUYER_ONLY }),
  F('forwarding_address', 'Forwarding address', 'text', false, { roles: BUYER_ONLY }),
  buyerYn('leaving_town', 'Will you be leaving town before closing?'),
  buyerYn('divorce', 'Are you currently going through a divorce?'),
  buyerYn('primary_residence', 'Will the property be your primary residence?'),
  buyerYn('survey', 'Would you like to obtain a survey?'),
  buyerYn('md_first_time', 'Are you a first-time homebuyer in Maryland?', { states: ['MD'] }),
];
const PERSONAL_V5 = [...PERSONAL_V4, ...BUYER_PERSONAL_FIELDS];
const CLIENTS = ['Client-Buyer', 'Client-Seller'];
const SELLER = ['Client-Seller'];
const sellerYn = (k, label, extra = {}) => F(k, label, 'select', false, { opts: yn, roles: SELLER, ...extra });
const SELLER_PERSONAL_FIELDS = [
  sellerYn('ground_rent', 'Ground rent?'),
  sellerYn('front_foot', 'Front foot benefit charge?'),
  F('travel_dates', 'Travel dates', 'text', true, { roles: SELLER, when: ['leaving_town', 'Yes'] }),
  sellerYn('homestead', 'Homestead?'),
  sellerYn('tenants_after', 'Tenants at or after closing?'),
  F('water_provider', 'Water service provider', 'text', false, { roles: SELLER }),
  sellerYn('deceased_owners', 'Any vested owners deceased?'),
  /* NG-9 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098):
   * when the seller answers Yes to "Any vested owners deceased?", a required "Deceased owner's full legal name" box and a note asking for
   * the death certificate show right under it. Both show only on Yes (when), so No or blank hides them and the name is not required.
   * Mirrored in SQL 20261217154000 on every stored personal_info version that asks the deceased owners question, so the name is saved. */
  F('deceased_owner_name', "Deceased owner's full legal name", 'text', true, { roles: SELLER, when: ['deceased_owners', 'Yes'] }),
  F('deceased_owner_note', '', 'info', false, { roles: SELLER, when: ['deceased_owners', 'Yes'], text: 'Please upload a copy of the death certificate in Documents.' }),
  sellerYn('in_state', 'In-state resident?'),
  sellerYn('name_changed', 'Name changed since purchase?'),
  sellerYn('existing_survey', 'Existing survey?'),
  sellerYn('bankruptcy', 'Ever declared bankruptcy?'),
  F('water_meter', 'Water meter location', 'select', false, { opts: ['Inside', 'Outside'], roles: SELLER }),
  F('water_meter_where', 'Where is the water meter?', 'text', false, { roles: SELLER }),
  F('proceeds_statement', 'Seller proceeds', 'info', false, { roles: SELLER, text: 'I understand that all seller proceeds must be disbursed to the seller(s) of record. If the seller is an entity or trust, the proceeds must be disbursed directly to that entity or trust.' }),
  F('proceeds_ack', 'I acknowledge and understand the above statement.', 'checkbox', true, { roles: SELLER }),
];
const SHARED_WITH_SELLER = ['citizenship', 'gender', 'date_of_birth', 'forwarding_address', 'leaving_town', 'divorce', 'primary_residence'];
const PERSONAL_V6 = [...PERSONAL_V5.map((f) => SHARED_WITH_SELLER.includes(f.k) ? { ...f, roles: CLIENTS } : f), ...SELLER_PERSONAL_FIELDS];
/* FF-066 #6 (Janine's video, Nov 12 "CLA Portal Test - Processor and Seller Screens"; Francis confirm-back Nov 12 6:14 PM ET): the seller proceeds
 * acknowledgment moves out of Personal information into "How you want your proceeds" (seller_proceeds v2), with the $5,000 wire note.
 * personal_info v7 = v6 without proceeds_statement / proceeds_ack. Answers already saved stay on the copy's own version. */
export const PROCEEDS_MOVED = ['proceeds_statement', 'proceeds_ack'];
const PERSONAL_V7 = PERSONAL_V6.filter((f) => !PROCEEDS_MOVED.includes(f.k));
/* FF-068 #8/#11/#12 (Janine's Nov 12 video; Francis confirm-back Nov 12 6:14 PM ET): personal_info v8 = v7 plus an EIN/Tax ID for entities
 * (required when "Add entity" is ticked), the seller wording "Is the property your primary residence?", and no "Where is the water meter?". */
export const SELLER_PRIMARY_LABEL = 'Is the property your primary residence?';
const PERSONAL_V8 = PERSONAL_V7.filter((f) => f.k !== 'water_meter_where').flatMap((f) => {
  if (f.k === 'primary_residence') return [{ ...f, roleLabels: { 'Client-Seller': SELLER_PRIMARY_LABEL } }];
  if (f.k === 'entity_state') return [f, F('entity_tax_id', 'EIN/Tax ID', 'text', true, { when: ENT })];
  return [f];
});
/* MF-074 (Matt, Nov 25 2026): Buyer Intake no longer asks for a forwarding address. Sellers keep the field.
 * personal_info v9 is v8 with forwarding_address limited to Client-Seller. Do not edit SHARED_WITH_SELLER:
 * that list is how v6–v8 were built, and those versions must keep the buyer field. */
const PERSONAL_V9 = PERSONAL_V8.map((f) => (f.k === 'forwarding_address' ? { ...f, roles: SELLER } : f));
/* CONNECT-5 (John, Nov 25 2026, Connect Live Test Checklist rows 2.1 and 2.2): wording only.
 * personal_info v10 is v9 with the Yes/No question labels Francis asked for. Keys, types, roles,
 * required flags, states and seller roleLabels are unchanged, so MF-074 (seller-only forwarding
 * address) and citizenship (typed line, MF-073 later) are not touched. */
export const CONNECT5_PI_LABELS = {
  attending_closing: 'Attending the closing?',
  leaving_town: 'Leaving town before closing?',
  divorce: 'Currently getting divorced?',
  primary_residence: 'Property will be primary residence?',
  survey: 'Wants survey?',
  md_first_time: 'First-time home buyer in MD?',
  ground_rent: 'Subject to ground rent?',
  front_foot: 'Subject to front foot benefit?',
  homestead: 'Property is homestead?',
  tenants_after: 'Property has tenants at/after closing?',
};
const PERSONAL_V10 = PERSONAL_V9.map((f) => (CONNECT5_PI_LABELS[f.k] ? { ...f, label: CONNECT5_PI_LABELS[f.k] } : f));
/* MF-108 (Matt, Dec 2 2026, Gmail 1a2378f2929feda0): the seller no longer sees "Forwarding address" on Personal information.
 * The seller Forwarding address task collects it. personal_info v11 is v10 without that question. The buyer never had it (MF-074).
 * Older versions keep the question, because a saved copy reads its labels from the version it points at. */
const PERSONAL_V11 = PERSONAL_V10.filter((f) => f.k !== 'forwarding_address');
export const PERSONAL_V11_DESCRIPTION = 'Buyer and seller personal details. Sellers also answer property and utility questions. Spouse information is a section on this form.';
/* MF-109 (Matt, Dec 2 2026): personal_info v12 = v11 without "Leaving town before closing?" (buyer and seller) and its "Travel dates" follow-up,
 * which only ever showed when Leaving town was Yes. Nothing else is removed (the seller "In-state resident?" from MF-042 stays). */
export const LEAVING_TOWN_KEYS = ['leaving_town', 'travel_dates'];
const PERSONAL_V12 = PERSONAL_V11.filter((f) => !LEAVING_TOWN_KEYS.includes(f.k));
export const PROCEEDS_METHOD_V3 = 'Proceeds Instructions: Overnight Check or Wire?';
export const PROCEEDS_STATEMENT_V3 = 'Any seller proceeds are required to be disbursed to the SELLER OF RECORD. If the seller is an Entity/Trust, the proceeds will be disbursed to the Entity/Trust only.';
export const PROCEEDS_WIRE_NOTE = 'Proceeds of $5,000.00 or more must be sent by wire transfer.';
export const PROCEEDS_STATEMENT = 'I understand that all seller proceeds must be disbursed to the seller(s) of record. If the seller is an entity or trust, the proceeds must be disbursed directly to that entity or trust.';
const ID_V2 = [
  F('id_type', 'ID type', 'select', true, { opts: ["Driver's license", 'Passport', 'State ID', 'Military ID'] }),
  F('id_expires', 'Expiration date', 'date', true),
  F('id_document', 'ID document', 'doc', true, { roles: ['Client-Buyer'] }),
  F('id_front', 'Identification, front', 'doc', true, { roles: SELLER }),
  F('id_back', 'Identification, back', 'doc', true, { roles: SELLER }),
];
/* MF-070 (Matt, Nov 25 2026): buyers (and sellers, same task) must upload front and back.
 * A passport needs one image only, so the back field is shown only for the other ID types.
 * `when` may be a single value or a list of values (fieldActive and private.validate_form). */
const ID_NEEDS_BACK = ["Driver's license", 'State ID', 'Military ID'];
const ID_V3 = [
  F('id_type', 'ID type', 'select', true, { opts: ["Driver's license", 'Passport', 'State ID', 'Military ID'] }),
  F('id_expires', 'Expiration date', 'date', true),
  F('id_front', 'Identification, front', 'doc', true),
  F('id_back', 'Identification, back', 'doc', true, { when: ['id_type', ID_NEEDS_BACK] }),
];
const HOA_V2 = [
  none('No HOA or condo association'),
  F('association_name', 'Association name', 'text', true),
  F('assoc_type', 'Type', 'select', true, { opts: ['HOA', 'Condo'] }),
  F('contact_name', 'Management contact', 'text'),
  F('contact_email', 'Management email', 'email'),
  F('dues_amount', 'Dues amount ($)', 'money', true),
  F('payment_schedule', 'Payment schedule', 'select', true, { opts: ['Monthly', 'Quarterly', 'Annually'] }),
  F('confirm_hoa', 'I have reviewed and confirm these HOA details.', 'checkbox', true),
];
/* MF-097 (Matt, Dec 1 2026): optional notes on Confirm HOA Information only. Same textarea as other task notes.
 * Ticking "No HOA or condo association" hides it with the other HOA questions (the existing none rule). */
export const HOA_NOTES_LABEL = 'Additional instructions or notes';
const HOA_V3 = [...HOA_V2, F('hoa_notes', HOA_NOTES_LABEL, 'textarea')];
const MORTGAGE_V2 = [
  none('No mortgage on this property'),
  F('mortgages', 'Mortgages', 'mortgages', false),
];
/* MF-106 (Matt, Dec 2 2026): a required Yes/No after the mortgage list. No follow-up questions when Yes ("that is enough").
 * The "No mortgage on this property" tick hides it with the other questions (the existing none rule). */
export const OTHER_MORTGAGES_LABEL = 'Are there any other mortgages or HELOCs on the property?';
const MORTGAGE_V3 = [...MORTGAGE_V2, F('other_mortgages', OTHER_MORTGAGES_LABEL, 'select', true, { opts: ['Yes', 'No'] })];
/* MF-115 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51; builds on MF-106 and replaces its "Yes/No is enough"): when the seller answers Yes to
 * "Are there any other mortgages or HELOCs on the property?", two more payoff sections appear, each with Lender, Current servicer, Loan number and Type,
 * and one notes box. Every one of these is optional. They show only on Yes, so No (or "No mortgage on this property") never asks for them. */
export const ADDL_PAYOFF_NOTES_LABEL = 'Notes about the additional payoffs';
const ADDL_WHEN = ['other_mortgages', 'Yes'];
const ADDL_PAYOFF = (n) => [
  F(`addl_${n}_head`, `Additional payoff ${n}`, 'info', false, { when: ADDL_WHEN, text: 'Optional. Fill in what you know.' }),
  F(`addl_${n}_lender`, `Additional payoff ${n}: Lender`, 'text', false, { when: ADDL_WHEN }),
  F(`addl_${n}_servicer`, `Additional payoff ${n}: Current servicer`, 'text', false, { when: ADDL_WHEN }),
  F(`addl_${n}_loan_number`, `Additional payoff ${n}: Loan number`, 'text', false, { when: ADDL_WHEN }),
  F(`addl_${n}_type`, `Additional payoff ${n}: Type`, 'text', false, { when: ADDL_WHEN }),
];
export const ADDL_PAYOFF_KEYS = [1, 2].flatMap((n) => ADDL_PAYOFF(n).filter((f) => f.type !== 'info').map((f) => f.k)).concat('addl_notes');
const MORTGAGE_V4 = [...MORTGAGE_V3, ...ADDL_PAYOFF(1), ...ADDL_PAYOFF(2), F('addl_notes', ADDL_PAYOFF_NOTES_LABEL, 'textarea', false, { when: ADDL_WHEN })];
// Plain-English vesting explanations ("What do these mean?" button on Title vesting). General information only, not legal advice.
export const VESTING_TYPES = [
  ['Sole owner', 'One person owns the property alone. Only that person signs to sell or borrow against it, and when they die it passes under their will (or state law if there is no will).'],
  ['Tenants by the entirety', 'For married couples only. The two spouses own the whole property together as one unit. If one dies, the survivor automatically owns all of it without going through the will. Neither spouse can sell or mortgage it alone.'],
  ['Joint tenants', 'Two or more people own equal shares with a "right of survivorship": when one owner dies, their share passes automatically to the surviving owner(s), not through their will.'],
  ['Tenants in common', 'Two or more people each own a share, which can be unequal (for example 60/40). There is no survivorship: when an owner dies, their share goes to their heirs or under their will, not to the other owners.'],
  ['Entity (LLC/trust)', 'The property is owned by a company (such as an LLC) or a trust instead of by you personally. The entity\'s own documents decide who can sign, and we will ask for extra documents.']];
export const VESTING_HELP = { button: 'What do these mean?', title: 'Ways to hold title (plain English)', items: VESTING_TYPES,
  note: 'This is general information only, not legal advice. The right choice depends on your situation (marriage, estate plans, taxes, lender rules). Please ask CLA Title or your own attorney before you choose.' };
const PROCEEDS_V1 = [F('method', 'How do you want to receive your proceeds?', 'select', true, { opts: ['Wire transfer', 'Check sent by FedEx', 'Check at settlement'] }),
      F('bank_name', 'Bank name', 'text', true, { when: ['method', 'Wire transfer'] }), F('routing', 'Routing number (9 digits)', 'routing', true, { when: ['method', 'Wire transfer'] }),
      F('account', 'Account number', 'account', true, { when: ['method', 'Wire transfer'], mask: true }), F('account_name', 'Name on the account', 'text', true, { when: ['method', 'Wire transfer'] }),
      F('mail_street', 'Mail the check to: street address', 'text', true, { when: ['method', 'Check sent by FedEx'] }), F('mail_unit', 'Apt / unit', 'text', false, { when: ['method', 'Check sent by FedEx'] }),
      F('mail_city', 'City', 'text', true, { when: ['method', 'Check sent by FedEx'] }), F('mail_state', 'State', 'state', true, { when: ['method', 'Check sent by FedEx'] }),
      F('mail_zip', 'ZIP', 'zip', true, { when: ['method', 'Check sent by FedEx'] }),
      F('settlement_conditions', 'Conditions for a check at settlement', 'info', false, { when: ['method', 'Check at settlement'],
        text: 'PLACEHOLDER - sample wording on CLA Portal Live Test. Example only: the check is made out to the seller(s) on title, is handed over only after the buyer\'s funds are confirmed, and you must show photo ID to receive it.' }),
      F('settlement_ack', 'I understand the conditions for receiving a check at settlement', 'checkbox', true, { when: ['method', 'Check at settlement'] })];
const PROCEEDS_V2 = [...PROCEEDS_V1, F('proceeds_wire_note', 'Wire transfers', 'info', false, { text: PROCEEDS_WIRE_NOTE }),
  F('proceeds_statement', 'Seller proceeds acknowledgment', 'info', false, { text: PROCEEDS_STATEMENT }),
  F('proceeds_ack', 'I acknowledge and understand the above statement.', 'checkbox', true), F('notes', ADDITIONAL_NOTES_LABEL, 'textarea')];
/* CONNECT-5: seller_proceeds v3 keeps the same fields and options; only the method label and the
 * acknowledgment text change. "Check at settlement" stays as a third option. */
const PROCEEDS_V3 = PROCEEDS_V2.map((f) => {
  if (f.k === 'method') return { ...f, label: PROCEEDS_METHOD_V3 };
  if (f.k === 'proceeds_statement') return { ...f, text: PROCEEDS_STATEMENT_V3 };
  return f;
});
/* MF-095 (Matt Landsberg, Portal Feedback Dec 1 2026, Gmail 1a2326dd12b46efb, confirmed Dec 1 3:16 PM ET,
 * Gmail 1a23340d083262bb): seller_proceeds v4 is v3 without the $5,000 wire note. That sentence is not
 * CLA's policy for seller proceeds. v2 and v3 keep it so a copy that already has answers still shows
 * the words that seller saw. Buyer cash-to-close is not part of this form. */
const PROCEEDS_V4 = PROCEEDS_V3.filter((f) => f.k !== 'proceeds_wire_note').map((f) => ({ ...f }));
/* MF-092 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb; confirmed Dec 1, 3:16 PM ET,
 * Gmail 1a23340d083262bb; tracker MF-092, Requests row 525). One question, only when Wire transfer is selected.
 * Rule 27 restack: this is v5, copied from MF-095's v4, plus the bank-address question. v1–v3 still carry
 * the sentence. The notes label is not rewritten here. */
export const BANK_ADDRESS_QUESTION = 'What is the address associated with this bank account?';
const PROCEEDS_V5 = (() => {
  const base = PROCEEDS_V4.map((f) => ({ ...f }));
  const field = F('bank_address', BANK_ADDRESS_QUESTION, 'text', true, { when: ['method', 'Wire transfer'] });
  const i = base.findIndex((f) => f.k === 'account_name');
  return i < 0 ? [...base, field] : [...base.slice(0, i + 1), field, ...base.slice(i + 1)];
})();
// MF-096: the seller Forwarding address task. Version 1 labels are unchanged (MF-094). Version 2 adds one optional notes box.
// Confirm HOA is a different task (MF-097) and does not get this question.
export const FORWARDING_NOTES_LABEL = 'Additional instructions or notes';
export const FORWARDING_V1_FIELDS = [
  F('street', 'Forwarding street address', 'text', true), F('unit', 'Apt / unit', 'text'), F('city', 'City', 'text', true), F('state', 'State', 'state', true),
  F('zip', 'ZIP', 'zip', true), F('effective', 'Mail should go there from (date)', 'date'), F('phone_after', 'Best phone after closing', 'phone'),
];
const FORWARDING_V2_FIELDS = [...FORWARDING_V1_FIELDS, F('notes', FORWARDING_NOTES_LABEL, 'textarea')];
export const AGENT_FEES_NOTE = 'Your commission, admin fee and any other fees are entered in the Agent fees box under your agent task section on Tasks. That is the one place CLA Title keeps them, so they match Accounting, the Closing Disclosure and the ALTA statement.';
/* FF-101b (Francis Nov 18 11 AM notes; John confirmed 2:13 PM ET): broker fee + total on Commission information, and how the commission is paid.
 * Commission $ still comes from Agent fees (amount already includes any additional amount on that side). Total = that commission + broker fee.
 * Field keys (payout_method, mail_*, bank_*, account) are stable so a future agent-profile default can prefill them (Matt has not answered John's 11:19 AM email yet). */
export const COMMISSION_PAYOUT_OPTS = ['At settlement', 'FedEx overnight', 'Wire'];
export const COMMISSION_FEDEX = ['payout_method', 'FedEx overnight'];
export const COMMISSION_WIRE = ['payout_method', 'Wire'];
export const STALE_WIRE_DEFAULT_SENTENCE = ' How you want to be paid can later be saved on your agent profile as a default; that profile default is not built yet.';
export const COMMISSION_BROKER_NOTE = 'Your commission amount is kept in the Agent fees box under your agent task section on Tasks (percent and dollars stay in step there, including any additional amount). Enter a broker fee here if you have one. Total commission is your commission plus the broker fee.';
const COMMISSIONS_V3_FIELDS = [
  // FF-121 (Francis confirmed Dec 10 2026 9:10 AM ET, Gmail 1a2604aa805ad7bb): Brokerage and License ID are optional for both agents.
  F('brokerage', 'Brokerage', 'text', false), F('license_id', 'License ID', 'text', false),
  F('agent_fees_note', 'Your commission', 'info', false, { text: COMMISSION_BROKER_NOTE }),
  F('commission_shown', 'Commission ($)', 'money', false, { readonly: true }),
  F('broker_fee', 'Broker fee ($)', 'money', false),
  F('total_commission', 'Total commission ($)', 'money', false, { readonly: true }),
  F('payout_method', 'How should we send your commission?', 'select', true, { opts: COMMISSION_PAYOUT_OPTS }),
  F('mail_street', 'Mail the check to: street address', 'text', true, { when: COMMISSION_FEDEX }),
  F('mail_unit', 'Apt / unit', 'text', false, { when: COMMISSION_FEDEX }),
  F('mail_city', 'City', 'text', true, { when: COMMISSION_FEDEX }),
  F('mail_state', 'State', 'state', true, { when: COMMISSION_FEDEX }),
  F('mail_zip', 'ZIP', 'zip', true, { when: COMMISSION_FEDEX }),
  F('bank_name', 'Bank name', 'text', true, { when: COMMISSION_WIRE }),
  F('account_name', 'Name on the account', 'text', true, { when: COMMISSION_WIRE }),
  F('routing', 'Routing number (9 digits)', 'routing', true, { when: COMMISSION_WIRE }),
  F('account', 'Account number', 'account', true, { when: COMMISSION_WIRE, mask: true }),
  F('notes', 'Notes', 'textarea'),
];
export const TEMPLATE_DEFS = [
  { code: 'id_upload', version: 1, title: 'Upload photo ID', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], description: 'A clear photo or scan of a government ID.',
    fields: [F('id_type', 'ID type', 'select', true, { opts: ["Driver's license", 'Passport', 'State ID', 'Military ID'] }), F('id_expires', 'Expiration date', 'date', true), F('id_document', 'ID document', 'doc', true)] },
  { code: 'id_upload', version: 2, title: 'Upload identification', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 121,
    description: 'A clear photo or scan of a government ID. Sellers upload the front and the back.',
    fields: ID_V2 },
  { code: 'id_upload', version: 3, title: 'Upload identification', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 127,
    description: 'A clear photo or scan of a government ID. A driver\'s license, state ID or military ID needs the front and the back. A passport needs one image only.',
    fields: ID_V3 },
  { code: 'personal_info', version: 1, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], description: 'Contact details and closing preferences.', fields: PERSONAL_V1 },
  { code: 'personal_info', version: 2, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], description: 'Contact details and closing preferences (v2 adds settlement type and power of attorney).',
    fields: [...PERSONAL_V1, F('settlement_type', 'In-person or online settlement?', 'select', true, { opts: ['In person', 'Online'] }),
      F('power_of_attorney', 'Will you use a power of attorney?', 'select', false, { opts: yn }), F('notes', ADDITIONAL_NOTES_LABEL, 'textarea')] },
  { code: 'title_vesting', version: 1, title: 'Title vesting', roles: ['Client-Buyer'], dueDays: 10, agentRoles: [], description: 'How the buyer(s) will hold title.',
    fields: [F('vesting_names', 'Name(s) exactly as they should appear on the deed', 'textarea', true),
      F('vesting_type', 'Manner of holding title', 'select', true, { opts: ['Sole owner', 'Tenants by the entirety', 'Joint tenants', 'Tenants in common', 'Entity (LLC/trust)'] }),
      F('entity_name', 'Entity name', 'text', true, { when: ['vesting_type', 'Entity (LLC/trust)'] })] },
  // ---- Matt, Nov 3 (migration 26): settlement type for SELLERS only (field roles), power-of-attorney follow-ups, "+ Add entity" with entity questions and
  // the entity documents to attach (Operating Agreement + amendments, Certificate of Good Standing, Articles of Organization). Both buyers and sellers.
  { code: 'personal_info', version: 3, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 26,
    description: 'Contact details and closing preferences, power of attorney, and whether you are buying or selling as an entity (LLC, corporation, partnership or trust).',
    fields: PERSONAL_V3 },
  // ---- Matt, Nov 3 (b) (migration 31): + Entity Representative inside "+ Add entity" ----
  { code: 'personal_info', version: 4, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 31,
    description: 'Contact details and closing preferences, power of attorney, and whether you are buying or selling as an entity (LLC, corporation, partnership or trust) and who represents it.',
    fields: PERSONAL_V4 },
  { code: 'personal_info', version: 5, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 120,
    description: 'Contact details and closing preferences, power of attorney, and whether you are buying or selling as an entity. Buyers also answer citizenship, closing plans, and Maryland questions when the property is in Maryland.',
    fields: PERSONAL_V5 },
  { code: 'personal_info', version: 6, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 121,
    description: 'Buyer and seller personal details. Sellers also confirm proceeds, the property, and utilities. Spouse information is a section on this form.',
    fields: PERSONAL_V6 },
  { code: 'title_vesting', version: 2, title: 'Title vesting', roles: ['Client-Buyer'], dueDays: 10, agentRoles: [], migration: 26, description: 'How the buyer(s) will hold title.',
    fields: [F('vesting_names', 'Name(s) exactly as they should appear on the deed', 'textarea', true),
      F('vesting_type', 'Manner of holding title', 'select', true, { opts: VESTING_TYPES.map(([o]) => o), help: VESTING_HELP }),
      F('entity_name', 'Entity name', 'text', true, { when: ['vesting_type', 'Entity (LLC/trust)'] })] },
  { code: 'lender_info', version: 1, title: 'Lender information', roles: ['Client-Buyer'], dueDays: 7, agentRoles: ['Buyer Agent'], description: 'Who is financing the purchase.',
    fields: [none('Cash purchase - no lender'), F('company', 'Lender company', 'text', true), F('officer_name', 'Loan officer', 'text', true), F('officer_email', 'Loan officer email', 'email', true),
      F('officer_phone', 'Loan officer phone', 'phone', true), F('loan_type', 'Loan type', 'select', false, { opts: ['Conventional', 'FHA', 'VA', 'USDA', 'Other'] })] },
  { code: 'hoa_info', version: 1, title: 'HOA / condo association', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], description: 'Homeowner or condominium association details.',
    fields: [none('No HOA or condo association'), F('association_name', 'Association name', 'text', true), F('assoc_type', 'Type', 'select', true, { opts: ['HOA', 'Condo'] }),
      F('contact_name', 'Management contact', 'text'), F('contact_email', 'Management email', 'email'), F('dues_amount', 'Dues amount ($)', 'money', true),
      F('payment_schedule', 'Payment schedule', 'select', true, { opts: ['Monthly', 'Quarterly', 'Annually'] })] },
  { code: 'hoa_info', version: 2, title: 'Confirm HOA Information', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], migration: 121,
    description: 'Review the HOA or condo details and confirm they are right.',
    fields: HOA_V2 },
  // MF-097 (mock marker 131, SQL 20261201210000): optional Additional instructions or notes. v2 questions stay.
  // Marker 131, not 130: 130 is seller_proceeds v5 (MF-092). This does not change that version.
  { code: 'hoa_info', version: 3, title: 'Confirm HOA Information', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], migration: 131,
    description: 'Review the HOA or condo details and confirm they are right. Add any extra instructions if you have them.',
    fields: HOA_V3 },
  { code: 'mortgage_info', version: 1, title: 'Outstanding mortgage', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], description: 'Loans to be paid off at closing.',
    fields: [none('No mortgage on this property'), F('lender_name', 'Mortgage lender', 'text', true), F('lender_phone', 'Lender phone', 'phone', true),
      F('loan_last4', 'Last 4 digits of loan number', 'digits4', true), F('loan_type', 'Loan type', 'select', false, { opts: ['First mortgage', 'Second mortgage', 'HELOC'] })] },
  { code: 'mortgage_info', version: 2, title: 'Outstanding Mortgage Information', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], migration: 121,
    description: 'Each mortgage to be paid off at closing. Add another mortgage if there is more than one.',
    fields: MORTGAGE_V2 },
  { code: 'mortgage_info', version: 3, title: 'Outstanding Mortgage Information', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], migration: 134,
    description: 'Each mortgage to be paid off at closing. Add another mortgage if there is more than one.',
    fields: MORTGAGE_V3 },
  // MF-115 (mock marker 135, SQL 20261204193000): two more optional payoff sections and a notes box when "other mortgages or HELOCs" is Yes.
  { code: 'mortgage_info', version: 4, title: 'Outstanding Mortgage Information', roles: ['Client-Seller'], dueDays: 7, agentRoles: ['Listing Agent'], migration: 135,
    description: 'Each mortgage to be paid off at closing. Add another mortgage if there is more than one. If there are other mortgages or HELOCs, add up to two more payoffs.',
    fields: MORTGAGE_V4 },
  { code: 'home_warranty', version: 1, title: 'Home warranty', roles: ['Client-Buyer'], dueDays: 14, agentRoles: ['Buyer Agent', 'Listing Agent'], description: 'Home warranty purchased with the property, if any.',
    fields: [none('No home warranty'), F('company', 'Warranty company', 'text', true), F('price', 'Price ($)', 'money', true),
      F('paid_by', 'Paid by', 'select', true, { opts: ['Buyer', 'Seller', 'Buyer Agent', 'Listing Agent'] })] },
  // v2 (migration 9): the SELLER side gets a copy too, because sellers often buy the buyer's home warranty. 'Who is paying' + 'Other'.
  { code: 'home_warranty', version: 2, title: 'Home warranty', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 14, agentRoles: ['Buyer Agent', 'Listing Agent'], migration: 9,
    description: 'A home warranty for the buyer, if this side is arranging or paying for one (sellers often buy it for the buyer).',
    fields: [none('No home warranty from this side'), F('company', 'Warranty company', 'text', true), F('plan', 'Plan / coverage', 'text'), F('price', 'Price ($)', 'money', true),
      F('paid_by', 'Who is paying', 'select', true, { opts: ['Buyer', 'Seller', "Buyer's agent", 'Listing agent', 'Other'] }),
      F('paid_by_other', 'Paid by (other)', 'text', true, { when: ['paid_by', 'Other'] }), F('notes', 'Notes', 'textarea')] },
  { code: 'commissions', version: 1, title: 'Commission information', roles: ['Buyer Agent', 'Listing Agent'], dueDays: 10, agentRoles: [], description: 'Confirm your commission for the settlement statement.',
    fields: [F('brokerage', 'Brokerage', 'text', false), F('license_id', 'License ID', 'text', false), F('commission_amount', 'Commission ($)', 'money', true),
      F('paid_by', 'Paid by', 'select', true, { opts: ['Seller', 'Buyer', 'Split'] }), F('notes', 'Notes', 'textarea')] },
  // AF-8 (John, Nov 14; migration 124 = SQL 20261123010000): the commission is no longer asked here. It is an Agent fee (one place);
  // the amount and Paid by are replaced by a note pointing to the Agent fees box. Brokerage, License ID and Notes stay.
  { code: 'commissions', version: 2, title: 'Commission information', roles: ['Buyer Agent', 'Listing Agent'], dueDays: 10, agentRoles: [], migration: 124,
    description: 'Confirm your brokerage and license. Your commission and fees are entered in the Agent fees box under your agent task section on Tasks.',
    fields: [F('brokerage', 'Brokerage', 'text', false), F('license_id', 'License ID', 'text', false),
      F('agent_fees_note', 'Your commission', 'info', false, { text: AGENT_FEES_NOTE }), F('notes', 'Notes', 'textarea')] },
  // FF-101b (Francis Nov 18; migration 125 = SQL 20261125290000): broker fee, total commission, payout method (At settlement / FedEx overnight / Wire).
  { code: 'commissions', version: 3, title: 'Commission information', roles: ['Buyer Agent', 'Listing Agent'], dueDays: 10, agentRoles: [], migration: 125,
    description: 'Confirm your brokerage, license, broker fee and how you want your commission paid. Your commission amount stays in the Agent fees box.',
    fields: COMMISSIONS_V3_FIELDS },
  // ---- Matt, Oct 31 (migration 14): seller forwarding address + how the seller gets their proceeds ----
  // MF-094: these labels stay as they are. MF-096 adds the notes question on version 2 only.
  { code: 'forwarding_address', version: 1, title: 'Forwarding address', roles: ['Client-Seller'], dueDays: 10, agentRoles: [], migration: 14,
    description: 'Where should we send your mail after closing (the recorded deed, any escrow refund, your 1099-S and other closing papers)?',
    fields: FORWARDING_V1_FIELDS },
  // MF-096 (Matt, Dec 1 2026; migration 129 = SQL 20261201130000): optional notes on the seller Forwarding address task only.
  { code: 'forwarding_address', version: 2, title: 'Forwarding address', roles: ['Client-Seller'], dueDays: 10, agentRoles: [], migration: 129,
    description: 'Where should we send your mail after closing (the recorded deed, any escrow refund, your 1099-S and other closing papers)?',
    fields: FORWARDING_V2_FIELDS },
  { code: 'seller_proceeds', version: 1, title: 'How you want your proceeds', roles: ['Client-Seller'], dueDays: 10, clientOnly: true, agentRoles: [], migration: 14,
    description: 'How you want to receive the money from your sale. Bank details are seen only by you and the CLA processor (others see the last 4 digits).',
    fields: [...PROCEEDS_V1, F('notes', ADDITIONAL_NOTES_LABEL, 'textarea')] },
  { code: 'seller_proceeds', version: 2, title: 'How you want your proceeds', roles: ['Client-Seller'], dueDays: 10, clientOnly: true, agentRoles: [], migration: 122,
    description: 'How you want to receive the money from your sale, and the seller proceeds acknowledgment. Bank details are seen only by you and the CLA processor (others see the last 4 digits).',
    fields: PROCEEDS_V2 },
  { code: 'seller_proceeds', version: 3, title: 'How you want your proceeds', roles: ['Client-Seller'], dueDays: 10, clientOnly: true, agentRoles: [], migration: 128,
    description: 'How you want to receive the money from your sale, and the seller proceeds acknowledgment. Bank details are seen only by you and the CLA processor (others see the last 4 digits).',
    fields: PROCEEDS_V3 },
  { code: 'seller_proceeds', version: 4, title: 'How you want your proceeds', roles: ['Client-Seller'], dueDays: 10, clientOnly: true, agentRoles: [], migration: 129,
    description: 'How you want to receive the money from your sale, and the seller proceeds acknowledgment. Bank details are seen only by you and the CLA processor (others see the last 4 digits).',
    fields: PROCEEDS_V4 },
  { code: 'seller_proceeds', version: 5, title: 'How you want your proceeds', roles: ['Client-Seller'], dueDays: 10, clientOnly: true, agentRoles: [], migration: 130,
    description: 'How you want to receive the money from your sale, and the seller proceeds acknowledgment. Bank details are seen only by you and the CLA processor (others see the last 4 digits).',
    fields: PROCEEDS_V5 },
  { code: 'personal_info', version: 7, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 122,
    description: 'Buyer and seller personal details. Sellers also answer property and utility questions. Spouse information is a section on this form.',
    fields: PERSONAL_V7 },
  { code: 'personal_info', version: 8, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 123,
    description: 'Buyer and seller personal details. Sellers also answer property and utility questions. Spouse information is a section on this form.',
    fields: PERSONAL_V8 },
  // ---- Matt, Nov 25 MF-074 (migration 126 = SQL 20261131080000): forwarding address is seller-only. Buyers no longer see it on intake.
  { code: 'personal_info', version: 9, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 126,
    description: 'Buyer and seller personal details. Sellers also answer property and utility questions, including a forwarding address. Spouse information is a section on this form.',
    fields: PERSONAL_V9 },
  // ---- CONNECT-5 (migration 128 = SQL 20261131240000): Yes/No wording on Personal information; Seller Proceeds instructions. v9 fields otherwise unchanged.
  { code: 'personal_info', version: 10, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 128,
    description: 'Buyer and seller personal details. Sellers also answer property and utility questions, including a forwarding address. Spouse information is a section on this form.',
    fields: PERSONAL_V10 },
  // ---- MF-108 (migration 132 = SQL 20261202185000): seller Personal information no longer asks for a forwarding address (the Forwarding address task still does).
  { code: 'personal_info', version: 11, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 132,
    description: PERSONAL_V11_DESCRIPTION,
    fields: PERSONAL_V11 },
  // ---- MF-109 (migration 133 = SQL 20261202215000): Personal information no longer asks "Leaving town before closing?" (buyer and seller) or its Travel dates follow-up.
  { code: 'personal_info', version: 12, title: 'Personal information', roles: ['Client-Buyer', 'Client-Seller'], dueDays: 7, clientOnly: true, agentRoles: [], migration: 133,
    description: PERSONAL_V11_DESCRIPTION,
    fields: PERSONAL_V12 },
];

/* NG-8 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098):
 * the seller's "Do you have an SSN or Tax ID?" Yes/No answer is stored as seller_has_tax_id. Seller-only, not required in the database
 * (the browser blocks Mark complete). Added at the end of every personal_info version, because TEST has seller copies on older versions (v4).
 * The form draws it itself, right before the SSN box. Mirrored in SQL 20261217160000. */
export const NG8_HAS_SSN_FIELD = F('seller_has_tax_id', 'Do you have an SSN or Tax ID?', 'select', false, { opts: ['Yes', 'No'], roles: ['Client-Seller'] });
for (const t of TEMPLATE_DEFS) {
  if (t.code === 'personal_info' && Array.isArray(t.fields) && !t.fields.some((f) => f && f.k === NG8_HAS_SSN_FIELD.k)) t.fields = [...t.fields, { ...NG8_HAS_SSN_FIELD }];
}

// Personal items stay client-only whatever the setting says: ID / identity, signatures, banking / wire / payment-account details, SSN.
// A template is locked if it is marked clientOnly, has a file field (IDs), or a field whose key/label looks like one of those. Mirrored in SQL (migration 9).
export const SENSITIVE_FIELD = /ssn|social.?security|bank|wire|routing|account|signature|identity|passport|license/i;
export const delegationLocked = (tp) => !!(tp && (tp.clientOnly || (tp.fields || []).some((f) => f.type === 'doc' || SENSITIVE_FIELD.test(`${f.k} ${f.label}`))));
export const AGENT_ROLES = ['Buyer Agent', 'Listing Agent'];

const CHECK = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), phone: phoneOk, date: (v) => isRealDate(v), routing: routingOk, account: accountOk,
  state: (v) => /^[A-Z]{2}$/.test(v), zip: (v) => /^\d{5}(-\d{4})?$/.test(v),
  money: (v) => isFinite(Number(String(v).replace(/[$,]/g, ''))) && Number(String(v).replace(/[$,]/g, '')) >= 0, digits4: (v) => /^\d{4}$/.test(v),
};
const MSG = { email: 'must be a valid email', phone: PHONE_MSG, routing: 'must be a valid 9-digit routing number', account: 'must be 4 to 17 digits', state: 'must be a 2-letter code (e.g. MD)', zip: 'must be a 5-digit ZIP', date: 'must be a date', money: 'must be a positive amount', digits4: 'must be exactly 4 digits' };
export const fieldActive = (f, data) => {
  if (f.k !== 'none' && data.none) return false;
  if (!f.when) return true;
  const [k, want] = f.when;
  return Array.isArray(want) ? want.includes(data[k]) : data[k] === want;
};
/* MF-116 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51): on a seller's "How you want your proceeds", choosing Wire transfer shows this exact line
 * under the method question. It is a note only: it asks nothing, saves nothing, and does not change which bank fields are required.
 * It is added when the form is drawn, for every version of the task, so copies already started show it too and no database file is needed. */
export const WIRE_SETTLEMENT_LINE = 'We will ask you to confirm this at settlement. You may also leave this blank and provide wire information at settlement with the notary.';
/* MF-116 follow-up (Matt Landsberg, Dec 4 2026, 7:16 PM ET, Gmail 1a2438fa9dec22f2): "account holders address only". On seller_proceeds the required
 * bank-address question (MF-092, key bank_address) asks for the account holder's address instead of the bank's. Same key, same type, still required,
 * only for Wire transfer, so every answer already saved under bank_address is kept and shown under the new wording. The wording is applied when the
 * form is drawn or checked (for every version of the task), so no database file or new template version is needed. */
export const ACCOUNT_HOLDER_ADDRESS_QUESTION = "What is the account holder's address?";
export function withAccountHolderAddress(fields, code) {
  const list = fields || [];
  if (code !== 'seller_proceeds' || !list.some((f) => f.k === 'bank_address' && f.label !== ACCOUNT_HOLDER_ADDRESS_QUESTION)) return list;
  return list.map((f) => (f.k === 'bank_address' ? { ...f, label: ACCOUNT_HOLDER_ADDRESS_QUESTION } : f));
}
/* A message from the database (it names the question by its stored wording) says the new wording too. */
export const accountHolderMessage = (msg) => String(msg == null ? '' : msg).split(BANK_ADDRESS_QUESTION).join(ACCOUNT_HOLDER_ADDRESS_QUESTION);
export function withWireSettlementLine(fields, code) {
  const list = withAccountHolderAddress(fields, code);
  if (code !== 'seller_proceeds' || list.some((f) => f.k === 'wire_settlement_line')) return list;
  const i = list.findIndex((f) => f.k === 'method');
  if (i < 0) return list;
  const note = F('wire_settlement_line', '', 'info', false, { when: ['method', 'Wire transfer'], text: WIRE_SETTLEMENT_LINE });
  return [...list.slice(0, i + 1), note, ...list.slice(i + 1)];
}
/* A field with states is only on files in those states. The deal is already loaded with the page. */
export function fieldsForFile(fields, deal) {
  const state = String((deal && deal.state) || '').trim().toUpperCase();
  return (fields || []).filter((f) => !f.states || f.states.some((s) => String(s).toUpperCase() === state));
}
/* Clean + validate a form. complete=false (save partial work): only checks values that are filled in. complete=true: required fields must be filled.
 * Returns { data, errors: [{k, msg}] }. Unknown keys are dropped. */
function cleanMortgages(raw) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (raw) { try { const parsed = JSON.parse(String(raw)); if (Array.isArray(parsed)) list = parsed; } catch (e) { list = []; } }
  return list.map((m) => ({
    lender: String((m && m.lender) || '').trim().slice(0, 200),
    servicer: String((m && m.servicer) || '').trim().slice(0, 120),   // MF-105: optional current servicer name, next to the lender
    phone: (() => { const ph = String((m && m.phone) || '').trim().slice(0, 40); return phoneOk(ph) ? fmtPhone(ph) : ph; })(),
    loan_number: String((m && (m.loan_number || m.last4)) || '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 30),   // FF-067: the full loan number (older answers kept their last 4 here)
    loan_type: String((m && m.loan_type) || '').trim().slice(0, 40),
  })).filter((m) => m.lender || m.loan_number || m.phone || m.servicer);
}
/* MF-104 (Matt, Dec 2 2026): the seller is no longer asked for a lender phone, so an older answer's phone is kept as it was
 * and never checked. This reads one saved mortgages answer for display (staff Tasks and Intake pages, and the read-only view):
 * one line per mortgage, and a phone only where an older answer has one. */
export function mortgageSummaryLines(value) {
  return cleanMortgages(value).map((m) => [m.lender || 'Lender not given', m.servicer ? `Servicer ${m.servicer}` : '', m.loan_number ? `Loan number ${m.loan_number}` : '', m.loan_type ? `Type ${m.loan_type}` : '', m.phone ? `Phone ${m.phone}` : ''].filter(Boolean).join(' \u00b7 '));
}
export function validateForm(fields, input, complete) {
  const data = {}; const errors = [];
  for (const f of fields) {
    let v = input[f.k];
    if (f.type === 'mortgages') { data[f.k] = JSON.stringify(cleanMortgages(v)); continue; }
    if (f.type === 'checkbox') { if (v === true || v === 'on' || v === 'true') data[f.k] = true; continue; }
    if (f.type === 'info') continue;   // text shown on the form, never an answer
    v = v == null ? '' : String(v).trim().slice(0, f.type === 'textarea' ? 2000 : 300);
    if (v === '') continue;
    if (f.type === 'phone' && phoneOk(v)) v = fmtPhone(v);   // stored as xxx-xxx-xxxx
    if (f.type === 'state') v = v.toUpperCase();
    if (f.type === 'routing' || f.type === 'account') v = v.replace(/[\s-]/g, '');
    data[f.k] = v;
  }
  for (const f of fields) {
    if (f.type === 'mortgages') {
      if (!fieldActive(f, data)) { delete data[f.k]; continue; }
      if (complete && !cleanMortgages(data[f.k]).length) errors.push({ k: f.k, msg: 'Add at least one mortgage, or mark that there is none.' });
      continue;
    }
    if (f.type === 'checkbox') { if (!fieldActive(f, data)) delete data[f.k]; else if (complete && f.req && !data[f.k]) errors.push({ k: f.k, msg: `Please tick: ${f.label}.` }); continue; }
    if (f.type === 'info') continue;
    if (!fieldActive(f, data)) { delete data[f.k]; continue; }
    const v = data[f.k];
    if (v === undefined) { if (complete && f.req) errors.push({ k: f.k, msg: `${f.label} is required.` }); continue; }
    if (f.type === 'select' && !(f.opts || []).includes(v) && !(f.keep || []).includes(v)) errors.push({ k: f.k, msg: `${f.label}: pick one of the options.` });
    else if (CHECK[f.type] && !CHECK[f.type](v)) errors.push({ k: f.k, msg: `${f.label} ${MSG[f.type]}.` });
  }
  return { data, errors };
}

// fields whose answer only the owner and the processor see in full (bank account numbers); everyone else gets the last 4 digits
export const maskedFields = (tp) => (tp && tp.fields ? tp.fields.filter((f) => f.mask).map((f) => f.k) : []);

/* Matt, Nov 3 (storage v18 / migration 26): add the built-in template versions tagged `migration: 26` to stored data that lacks them, and move UNTOUCHED copies
 * (status todo, no answers ever saved) of older versions of those templates onto the new version so open intake items show the new questions.
 * A copy with any saved answer, or in progress / done / blocked / cancelled, keeps the version it was made from (copies with answers never change).
 * Idempotent: a template is recognised by its marker field, so running it again (or after an Admin published a later version) adds nothing. Mirrored in SQL. */
export const NOV3_MARKERS = { personal_info: 'poa_agent_name', title_vesting: 'vesting_type:help' };
const hasMarker = (t, m) => (t.fields || []).some((f) => (m.includes(':') ? f.k === m.split(':')[0] && !!f[m.split(':')[1]] : f.k === m));
export function applyNov3Templates(d, { at = new Date().toISOString(), by = null } = {}) {
  const added = []; let moved = 0;
  for (const def of TEMPLATE_DEFS.filter((t) => t.migration === 26)) {
    const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find((t) => hasMarker(t, NOV3_MARKERS[def.code]));
    if (!nt) {
      const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
      nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
      vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
    }
    if (!nt.active) continue;   // an Admin published a later version since: leave copies alone
    d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
      .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  }
  return { added, moved };
}

/* Matt, Nov 3 (b) (storage v23 / migration 31): same rule as applyNov3Templates for the templates tagged `migration: 31` (personal_info v4 = + Entity
 * Representative). Recognised by its marker field (entity_rep_name), numbered after any later Admin version, agent-delegation policy carried over; untouched
 * copies (todo, nothing saved) of OLDER versions move onto it while it is the active version. Idempotent. Mirrored in SQL (migration 31). */
export const NOV3B_MARKERS = { personal_info: 'entity_rep_name' };
export const BUYER_PERSONAL_MARKERS = { personal_info: 'citizenship' };
export const SELLER_TASK_MARKERS = { personal_info: 'proceeds_ack', id_upload: 'id_front', hoa_info: 'confirm_hoa', mortgage_info: 'mortgages' };
export function applyNov3bTemplates(d, { at = new Date().toISOString(), by = null } = {}) {
  const added = []; let moved = 0;
  for (const def of TEMPLATE_DEFS.filter((t) => t.migration === 31)) {
    const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find((t) => hasMarker(t, NOV3B_MARKERS[def.code]));
    if (!nt) {
      const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
      nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
      if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-nov3b`;
      vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
    }
    if (!nt.active) continue;
    d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
      .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  }
  return { added, moved };
}

/* FF-020: personal_info v5 adds the buyer questions. Same move rule as v4: untouched todo copies with no answers
 * take the new version. A copy that already has answers stays on the version it was saved with. */
export function applyBuyerPersonal(d, { at = new Date().toISOString(), by = null } = {}) {
  const added = []; let moved = 0;
  for (const def of TEMPLATE_DEFS.filter((t) => t.migration === 120)) {
    const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find((t) => hasMarker(t, BUYER_PERSONAL_MARKERS[def.code]));
    if (!nt) {
      const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
      nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
      if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-buyer`;
      vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
    }
    if (!nt.active) continue;
    d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
      .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  }
  return { added, moved };
}

/* FF-021: seller personal questions, front-and-back ID, HOA confirmation, and repeatable mortgages.
 * Untouched to-do copies move forward. Copies that already have answers stay put. */
export function applySellerTasks(d, { at = new Date().toISOString(), by = null } = {}) {
  const added = []; let moved = 0;
  for (const def of TEMPLATE_DEFS.filter((t) => t.migration === 121)) {
    const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find((t) => hasMarker(t, SELLER_TASK_MARKERS[def.code]));
    if (!nt) {
      const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
      nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
      if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-seller`;
      vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
    }
    if (!nt.active) continue;
    d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
      .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  }
  return { added, moved };
}
/* FF-066 (migration 122): personal_info v7 (no proceeds acknowledgment) and seller_proceeds v2 (with it). Same move rule: untouched to-do copies
 * with no answers take the new version; a copy with answers keeps its version and its answers. Idempotent. Mirrored in SQL 20261117140000. */
const isProceedsV7 = (t) => t.code === 'personal_info' && (t.fields || []).some((f) => f.k === 'water_meter') && !(t.fields || []).some((f) => f.k === 'proceeds_ack');
const isProceedsV2 = (t) => t.code === 'seller_proceeds' && (t.fields || []).some((f) => f.k === 'proceeds_wire_note');
export function applyProceedsMove(d, { at = new Date().toISOString(), by = null } = {}) {
  const added = []; let moved = 0;
  for (const def of TEMPLATE_DEFS.filter((t) => t.migration === 122)) {
    const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find((t) => isProceedsV7(t) || isProceedsV2(t));
    if (!nt) {
      const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
      nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
      if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-proceeds`;
      vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
    }
    if (!nt.active) continue;
    d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
      .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  }
  return { added, moved };
}
/* FF-068 (migration 123): personal_info v8. Same move rule as above: only untouched to-do copies with no answers move. Idempotent.
 * Mirrored in SQL 20261117150000. */
const forwardingRolesOf = (t) => ((t.fields || []).find((f) => f.k === 'forwarding_address') || {}).roles || [];
const isPersonalV8 = (t) => t.code === 'personal_info' && (t.fields || []).some((f) => f.k === 'entity_tax_id') && forwardingRolesOf(t).includes('Client-Buyer');
export function applyPersonalV8(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.migration === 123); const added = []; let moved = 0;
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isPersonalV8);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-ein`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-074 (migration 126, mirrored in SQL 20261131080000): personal_info v9. Forwarding address is seller-only.
 * Same move rule as v8: only untouched to-do copies with no answers move. Idempotent. Recognised by a seller-only forwarding_address. */
const isPersonalV9 = (t) => t.code === 'personal_info' && (t.fields || []).some((f) => f.k === 'entity_tax_id')
  && forwardingRolesOf(t).includes('Client-Seller') && !forwardingRolesOf(t).includes('Client-Buyer');
export function applyPersonalV9(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.migration === 126); const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isPersonalV9);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf074`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-070 (migration 127, mirrored in SQL 20261131090000): id_upload v3. Front and back are required for
 * both buyers and sellers. The back field is only active when the ID type is not Passport.
 * Same move rule as personal_info: only untouched to-do copies with no answers move. Idempotent.
 * Recognised by id_front with no role filter and no id_document field. */
const isIdUploadV3 = (t) => t.code === 'id_upload'
  && (t.fields || []).some((f) => f.k === 'id_front' && !f.roles)
  && !(t.fields || []).some((f) => f.k === 'id_document');
export function applyIdUploadV3(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.migration === 127); const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isIdUploadV3);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf070`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* CONNECT-5 (migration 128, mirrored in SQL 20261131240000): personal_info v10 and seller_proceeds v3.
 * Wording only. Same move rule as v9: only untouched to-do copies with no answers move. Idempotent.
 * personal_info v10 is recognised by the new attending_closing label; seller_proceeds v3 by the new method label. */
const isPersonalV10 = (t) => t.code === 'personal_info'
  && (t.fields || []).some((f) => f.k === 'attending_closing' && f.label === CONNECT5_PI_LABELS.attending_closing);
const isProceedsV3 = (t) => t.code === 'seller_proceeds'
  && (t.fields || []).some((f) => f.k === 'method' && f.label === PROCEEDS_METHOD_V3)
  && (t.fields || []).some((f) => f.k === 'proceeds_wire_note')
  && !(t.fields || []).some((f) => f.k === 'bank_address');
function publishConnect5(d, def, isThis, { at, by }) {
  const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isThis);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-connect5`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
export function applyConnect5Questions(d, { at = new Date().toISOString(), by = null } = {}) {
  const pi = publishConnect5(d, TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 10), isPersonalV10, { at, by });
  const sp = publishConnect5(d, TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 3), isProceedsV3, { at, by });
  return { added: [...pi.added, ...sp.added], moved: pi.moved + sp.moved };
}
/* MF-095 (migration 129, mirrored in SQL 20261201120000): seller_proceeds v4 drops the $5,000 wire note.
 * Same move rule as v3: only untouched to-do copies with no answers move. A copy with saved answers,
 * or one already in progress, keeps its version and its answers. Idempotent.
 * Recognised by the v3 method label and acknowledgment, and by the absence of proceeds_wire_note
 * and of the bank-address question (that question is v5). */
const isProceedsV4 = (t) => t.code === 'seller_proceeds'
  && (t.fields || []).some((f) => f.k === 'method' && f.label === PROCEEDS_METHOD_V3)
  && (t.fields || []).some((f) => f.k === 'proceeds_ack')
  && !(t.fields || []).some((f) => f.k === 'proceeds_wire_note')
  && !(t.fields || []).some((f) => f.k === 'bank_address');
export function applySellerProceedsV4(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 4);
  const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isProceedsV4);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf095`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-096 (migration 129, mirrored in SQL 20261201130000): forwarding_address v2 adds an optional notes box.
 * Same move rule as personal_info: only untouched to-do copies with no answers move. A copy with answers
 * keeps its version and its answers. Idempotent. Recognised by the notes question. Confirm HOA is not this task.
 * Looked up by code and version, because seller_proceeds v4 also uses migration 129. */
const isForwardingV2 = (t) => t.code === 'forwarding_address'
  && (t.fields || []).some((f) => f.k === 'notes' && f.label === FORWARDING_NOTES_LABEL && f.type === 'textarea' && !f.req);
export function applyForwardingNotes(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'forwarding_address' && t.version === 2); const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isForwardingV2);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf096`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-108 (migration 132, mirrored in SQL 20261202185000): personal_info v11 drops the forwarding address question.
 * Same move rule as v9: only untouched to-do copies with no answers move. A copy with saved answers keeps its version and answers.
 * Idempotent. Recognised by a form that has no forwarding_address but still has the Leaving town question
 * (a later version that also drops Leaving town is not this one). The seller Forwarding address task is a different task. */
const hasKey = (t, k) => (t.fields || []).some((f) => f.k === k);
const isPersonalV11 = (t) => t.code === 'personal_info' && hasKey(t, 'entity_tax_id') && !hasKey(t, 'forwarding_address') && hasKey(t, 'leaving_town');
export function applyPersonalNoForwarding(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 11); const added = []; let moved = 0;
  if (!def || !d || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isPersonalV11);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf108`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-109 (migration 133, mirrored in SQL 20261202215000): personal_info v12 drops Leaving town and its Travel dates follow-up.
 * Same move rule as v11: only untouched to-do copies with no answers move. A copy with saved answers keeps its version and answers.
 * Idempotent. Recognised by a form with the EIN question, no forwarding_address and no leaving_town. */
const isPersonalV12 = (t) => t.code === 'personal_info' && hasKey(t, 'entity_tax_id') && !hasKey(t, 'forwarding_address') && !hasKey(t, 'leaving_town');
export function applyPersonalNoLeavingTown(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 12); const added = []; let moved = 0;
  if (!def || !d || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isPersonalV12);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf109`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-106 (migration 134, mirrored in SQL 20261202233000): mortgage_info v3 adds the required "other mortgages or HELOCs" Yes/No.
 * Same move rule as MF-097/MF-109: only untouched to-do copies with no answers move. A copy with saved answers keeps its version and answers,
 * so nobody who already answered is blocked by the new question. Idempotent. Recognised by the other_mortgages field. */
const isMortgageV3 = (t) => t.code === 'mortgage_info' && (t.fields || []).some((f) => f.k === 'other_mortgages');
export function applyMortgageInfoV3(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 3); const added = []; let moved = 0;
  if (!def || !d || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isMortgageV3);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf106`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-115 (migration 135, mirrored in SQL 20261204193000): mortgage_info v4 adds two optional additional-payoff sections and a notes box for a "Yes" to other mortgages.
 * Same move rule as MF-106: only untouched to-do copies with no answers move. A copy with saved answers keeps its version and answers. Idempotent.
 * Recognised by the addl_notes field. */
const isMortgageV4 = (t) => t.code === 'mortgage_info' && (t.fields || []).some((f) => f.k === 'addl_notes');
export function applyMortgageInfoV4(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 4); const added = []; let moved = 0;
  if (!def || !d || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isMortgageV4);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf115`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-092 (mirrored in SQL 20261201193000): seller_proceeds v5.
 * Adds the bank-address question for Wire transfer only, copied from MF-095's v4. Same move rule:
 * only untouched to-do copies with no answers move. A copy with saved answers stays on its version.
 * Idempotent. Recognised by the bank_address field. */
const isProceedsV5 = (t) => t.code === 'seller_proceeds' && (t.fields || []).some((f) => f.k === 'bank_address');
export function applySellerProceedsBankAddress(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 5);
  const added = []; let moved = 0;
  if (!def || !d || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isProceedsV5);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf092`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}
/* MF-097 (mock marker 131, SQL 20261201210000): hoa_info v3 adds an optional notes box.
 * Same move rule as personal_info: only untouched to-do copies with no answers move. Idempotent.
 * Recognised by hoa_notes. v2 stays as it was, including copies that already have answers.
 * Looks up hoa_info version 3. Forwarding address stays version 2. Seller proceeds stays version 5. */
const isHoaInfoV3 = (t) => t.code === 'hoa_info' && (t.fields || []).some((f) => f.k === 'hoa_notes');
export function applyHoaInfoV3(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.code === 'hoa_info' && t.version === 3); const added = []; let moved = 0;
  if (!def || !Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isHoaInfoV3);
  if (!nt) {
    const top = vs.slice().sort((a, b) => b.version - a.version)[0];
    if (!top && !vs.length) return { added, moved };
    const version = top ? Math.max(top.version + 1, def.version) : def.version;
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: top ? [...(top.agentRoles || [])] : [...def.agentRoles], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-mf097`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && t.kind === 'form' && t.status === 'todo' && !t.savedAt && !Object.keys(t.formData || {}).length
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}

// Place Order entity (participant.entity) -> answers pre-filled on that person's Personal information copy (only when the copy has no answers yet)
export const ENTITY_TYPES_SET = new Set(ENTITY_TYPES);
export function entityPrefill(entity, fields) {
  if (!entity || !entity.name) return null; const keys = new Set((fields || []).map((f) => f.k)); if (!keys.has('is_entity')) return null;
  const out = { is_entity: true, entity_name: entity.name };
  if (entity.type && ENTITY_TYPES_SET.has(entity.type)) out.entity_type = entity.type;
  [['repName', 'entity_rep_name'], ['repTitle', 'entity_rep_title'], ['repPhone', 'entity_rep_phone'], ['repEmail', 'entity_rep_email']].forEach(([a, k]) => { if (entity[a] && keys.has(k)) out[k] = entity[a]; });
  return out;
}

/* AF-8 (migration 124, mirrored in SQL 20261123010000): commissions v2 without the amount. Unlike the intake versions above, every OPEN copy
 * (to do, in progress, blocked) moves to it and keeps its answers, so nobody is asked for a commission again; finished copies keep their version.
 * Idempotent: v2 is recognised by its agent_fees_note field and the absence of broker_fee (v3). */
const isCommissionsV2 = (t) => t.code === 'commissions' && (t.fields || []).some((f) => f.k === 'agent_fees_note')
  && !(t.fields || []).some((f) => f.k === 'broker_fee');
export function applyCommissionTaskV2(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.migration === 124); const added = []; let moved = 0;
  if (!Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isCommissionsV2);
  if (!nt) {
    if (!vs.length) return { added, moved };
    const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = Math.max(top.version + 1, def.version);
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: [...(top.agentRoles || [])], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-agent-fees`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && ['todo', 'in_progress', 'blocked'].includes(t.status)
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}

/* FF-101b (migration 125, mirrored in SQL 20261125290000): commissions v3 adds broker fee, total commission and payout method.
 * Every OPEN copy moves to it and keeps answers; finished copies keep their version. Idempotent: recognised by broker_fee. */
const isCommissionsV3 = (t) => t.code === 'commissions' && (t.fields || []).some((f) => f.k === 'broker_fee');
export function applyCommissionTaskV3(d, { at = new Date().toISOString(), by = null } = {}) {
  const def = TEMPLATE_DEFS.find((t) => t.migration === 125); const added = []; let moved = 0;
  if (!Array.isArray(d.taskTemplates) || !Array.isArray(d.tasks)) return { added, moved };
  const vs = d.taskTemplates.filter((t) => t.code === def.code); let nt = vs.find(isCommissionsV3);
  if (!nt) {
    if (!vs.length) return { added, moved };
    const top = vs.slice().sort((a, b) => b.version - a.version)[0]; const version = Math.max(top.version + 1, def.version);
    nt = { ...JSON.parse(JSON.stringify(def)), id: `tt-${def.code}-v${version}`, version, agentRoles: [...(top.agentRoles || [])], active: true, publishedBy: by, publishedAt: at };
    if (d.taskTemplates.some((t) => t.id === nt.id)) nt.id = `tt-${def.code}-v${version}-broker-payout`;
    vs.forEach((t) => { t.active = false; }); d.taskTemplates.push(nt); added.push(nt.id);
  } else if (!nt.active) {
    vs.forEach((t) => { t.active = t.id === nt.id; });
  }
  if (nt.active) d.tasks.filter((t) => t.templateCode === def.code && t.templateId !== nt.id && ['todo', 'in_progress', 'blocked'].includes(t.status)
      && (d.taskTemplates.find((z) => z.id === t.templateId) || { version: 0 }).version < nt.version)
    .forEach((t) => { t.templateId = nt.id; t.templateVersion = nt.version; t.title = nt.title; t.description = nt.description; moved++; });
  return { added, moved };
}

/* Money helpers for Commission information total (commission from Agent fees + broker fee). */
export function moneyAmountOrZero(v) {
  if (v == null || String(v).trim() === '') return 0;
  const n = Number(String(v).replace(/[$,]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}
export function formatCommissionMoney(n) {
  const x = Math.round(Number(n) * 100) / 100;
  return Number.isFinite(x) ? String(x) : '0';
}
export function totalCommissionAmount(commission, brokerFee) {
  return formatCommissionMoney(moneyAmountOrZero(commission) + moneyAmountOrZero(brokerFee));
}

/* JN-CITIZEN-1: a copy of the question that was saved as a dropdown becomes a single line.
 * The answer already stored on the task is not touched. Running it again changes nothing. */
export function applyCitizenshipFreeText(d) {
  let changed = 0;
  for (const t of (d && d.taskTemplates) || []) {
    for (const f of t.fields || []) {
      if (f.k !== 'citizenship' || f.type === 'text') continue;
      f.type = 'text';
      delete f.opts;
      delete f.keep;
      changed++;
    }
  }
  if (changed) d.citizenshipTextNow = true;
  return { changed };
}

/* MF-073: after the free-text helper, restore Matt's dropdown on every Citizenship question.
 * Official options are the four labels Matt confirmed. Leftover typed answers are kept on the
 * field (and shown until someone picks a new option) so a save of the same answer still works.
 * Running it again changes nothing once the official options and keep list are in place. */
function sameCitizenshipDropdown(f) {
  const opts = f.opts || [];
  const keep = f.keep || [];
  return f.type === 'select'
    && opts.length === CITIZENSHIP_OPTS.length && CITIZENSHIP_OPTS.every((o, i) => opts[i] === o)
    && CITIZENSHIP_KEEP.every((k) => keep.includes(k));
}
export function applyCitizenshipDropdown(d) {
  let changed = 0;
  const leftover = new Set(CITIZENSHIP_KEEP);
  for (const task of (d && d.tasks) || []) {
    const v = String((task.formData && task.formData.citizenship) || '').trim();
    if (v && !CITIZENSHIP_OPTS.includes(v)) leftover.add(v);
  }
  for (const row of (d && d.spouseInfo) || []) {
    const v = String(row.citizenship || '').trim();
    if (v && !CITIZENSHIP_OPTS.includes(v)) leftover.add(v);
  }
  const keep = [...leftover];
  for (const t of (d && d.taskTemplates) || []) {
    for (const f of t.fields || []) {
      if (f.k !== 'citizenship') continue;
      if (sameCitizenshipDropdown(f) && keep.every((k) => (f.keep || []).includes(k))) continue;
      f.type = 'select';
      f.opts = CITIZENSHIP_OPTS.slice();
      f.keep = keep.slice();
      changed++;
    }
  }
  if (changed) d.citizenshipDropdownNow = true;
  return { changed };
}


/* FF-121 (Francis Santos, confirmed Dec 10 2026 9:10 AM ET, Gmail 1a2604aa805ad7bb, "Yes please thanks"): Brokerage and License ID are optional
 * on the Commission information task, for the buyer agent and the listing agent alike. Sample data only: clears the required flag on those two
 * questions in every stored commissions template version, so copies that stay on an older version (finished copies) behave the same.
 * No new template version and no task moves. Mirrored in SQL 20261210180000_ff121_commission_brokerage_license_optional.sql. Idempotent. */
export function applyCommissionOptionalBrokerageLicense(d) {
  let changed = 0;
  for (const t of (d && d.taskTemplates) || []) {
    if (t.code !== 'commissions') continue;
    for (const f of t.fields || []) {
      if ((f.k === 'brokerage' || f.k === 'license_id') && f.req) { f.req = false; changed++; }
    }
  }
  return { changed };
}
