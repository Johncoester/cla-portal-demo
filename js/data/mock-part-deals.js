/* mock adapter, part 1: auth, profile, dashboard, deals. See mock-adapter.js. */
import { autoCounty } from './county-auto.js?v=202612080470';
import { checkSource } from './mock-part-nov3b.js?v=202612210915';
import { isRefi, REFI_BLOCKED_FIELDS, STAFF_ACCOUNT_ROLES } from './constants.js?v=202612080470';
import { closerChoices, resolveCloser } from './closer.js?v=202612080470';
import { PROCESSOR_PICK_ROLES, SALES_PICK_ROLES, tidyPersonName, referralWriteError } from './place-order.js?v=202612080470';
import { assignProcessorParty, clearProcessorParties } from './processor-party.js?v=202612080470';
import { coordinatorRoster, duplicateOrders } from './order-duplicates.js?v=202612151300';
import { claRepresentationCode } from './cla-representation.js?v=202611090950';
import { buildFileNumber, retagFileNumber, sentOutside, cleanFileNumber, FILE_NUMBER_TAKEN } from './file-number.js?v=202611222500';
import { officeDate } from './office-date.js?v=202611102100';
import { lenderExtras, lenderColumnsTouched, lossPayeeSuggestions, brokerageContact, brokerageContactError, brokerageWrite } from './lender-file.js?v=202612080470';
import { parcelInput } from './parcels.js?v=202612080470';
import { emdTotalOf } from './emd-split.js?v=202612161610';
import { earnestDealPatch, earnestTouched, OLD_COMMISSION_KEYS, OLD_COMMISSION_REFUSED, withoutOldCommission } from './earnest-commission.js?v=202611246500';
import { cleanFee, feeChanges } from './accounting.js?v=202612161610';
import { waterEscrowFeeInput } from './prorate-defaults.js?v=202611223100';
import { partyTaskCopiesStillOpen, PARTY_TASK_ROLES, staffTaskCounts } from './party-task-completion.js?v=202612180215';
import { parseMilestones, toggleMilestone, derivedStage } from './milestones.js?v=202612171715';
// Refinance (John, Nov 3): purchase price and EMD must stay empty (the screen hides them and sends nothing). Mirrored by private.deal_refi_guard (migration 32).
const refiNoPrice = (inp, fail) => { for (const [k, l] of REFI_BLOCKED_FIELDS) if (inp[k] != null && String(inp[k]).trim() !== '') fail(`A refinance has no ${l === 'Purchase price' ? 'purchase price' : l}. Leave it empty.`); };
// John, Nov 3 call: the buyer's First-time buyer / Primary residence answers on the order ('yes' | 'no' | '' = not asked yet). Purchases only
// (a refinance keeps neither). They feed the Accounting tab's CLA-rate calculation (e.g. the Maryland first-time homebuyer exemption).
export const YES_NO = ['yes', 'no', ''];
export function occFields(input, transactionType, fail) {
  const v = (x, label) => { const s = String(x == null ? '' : x).trim().toLowerCase(); const t = s === 'true' ? 'yes' : s === 'false' ? 'no' : s; if (!YES_NO.includes(t)) fail(`${label} must be Yes, No or not set.`); return t; };
  const pr = v(input.primaryResidence, 'Primary residence'); const ft = v(input.firstTimeBuyer, 'First-time buyer');
  if (isRefi(transactionType)) return { primaryResidence: '', firstTimeBuyer: '' };
  if (ft === 'yes' && pr === 'no') fail('A first-time buyer exemption needs the home to be the buyer\'s primary residence: answer Primary residence Yes, or First-time buyer No.');
  return { primaryResidence: pr, firstTimeBuyer: ft };
}
export function dealsAndAuth(x) {
  const { load, save, nid, me, needUser, needProcessor, contactOf, dealsFor, dealOr404, log, notify, nameOf, dealView, taskVisible, clone, now, fail, str, emailOk, money, zipOk, stateCode, dateOrNull, localDate, C } = x;
  const OPEN = ['todo', 'in_progress', 'blocked'];
  // Several salespeople per file. The picker lists Sales Person and Sales Team (FF-092a). Saving still accepts
  // any active staff login, or a user who can own CRM records, the same as the database guard. Someone already
  // on the file is not checked again, so a saved name stays even when that role is no longer in the picker.
  const checkSales = (id, actor) => { const p = x.prof(id) || fail('Salesperson not found.');
    if (p.status !== 'active' || !(STAFF_ACCOUNT_ROLES.includes(p.role) || p.canOwnCrm === true)) fail('Only an active staff login can be a salesperson on an order.');
    if (!!p.isDemo !== !!(actor && actor.isDemo)) fail('A real order cannot use a demo login, and a demo order cannot use a real login.'); return p; };
  const checkPreprocessor = (id) => { if (id == null || id === '') return null; const p = x.prof(id) || fail('Preprocessor not found.'); if (p.role !== 'Preprocessor' || p.status !== 'active') fail('The Preprocessor on an order must be an active Preprocessor.'); return p; };
  const checkProcessor = (id, actor) => { if (id == null || id === '') return null; const p = x.prof(id) || fail('Processor not found.');
    if (!PROCESSOR_PICK_ROLES.includes(p.role) || p.status !== 'active') fail('The Processor on an order must be an active staff login.');
    if (!!p.isDemo !== !!(actor && actor.isDemo)) fail('A real order cannot use a demo Processor, and a demo order cannot use a real Processor.'); return p; };
  const salesList = (inp) => { const v = inp.salesIds !== undefined ? inp.salesIds : inp.salesPersonId; return [...new Set((v == null ? [] : Array.isArray(v) ? v : String(v).split(',')).map((z) => String(z).trim()).filter(Boolean))]; };
  const closerOn = (u, text, current) => {
    const staff = load().profiles.filter((p) => p.status === 'active' && STAFF_ACCOUNT_ROLES.includes(p.role) && !!p.isDemo === !!u.isDemo);
    return resolveCloser(text, closerChoices(staff), current || {});
  };
  const closingTimeOf = (value) => { const t = String(value == null ? '' : value).trim(); if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) fail('Enter a time as HH:MM, or clear it.'); return t; };
  function setSales(u, dealId, ids) { const d = load(); d.dealSalesPeople ||= []; const cur = x.salesOf(dealId).map((s) => s.salesId);
    const add = ids.filter((sid) => !cur.includes(sid)); const drop = cur.filter((sid) => !ids.includes(sid));
    d.dealSalesPeople = d.dealSalesPeople.filter((s) => !(s.dealId === dealId && drop.includes(s.salesId)));
    add.forEach((sid) => { d.dealSalesPeople.push({ dealId, salesId: sid, addedBy: u.id, addedAt: now() }); log(dealId, u.id, 'deal.sales_added', 'deal', dealId, `Salesperson added: ${nameOf(sid)}`); });
    drop.forEach((sid) => log(dealId, u.id, 'deal.sales_removed', 'deal', dealId, `Salesperson removed: ${nameOf(sid)}`)); }
  return {
    // ---------- Profile ----------
    async getMyProfile() { const u = needUser(); return clone({ ...u, fileRoles: C.isOutside(u.role) ? x.fileRolesOf(u) : [], fileLabels: C.isOutside(u.role) ? x.fileLabelsOf(u) : [] }); },
    async updateMyProfile(patch) {
      const u = needUser(); const p = load().profiles.find((q) => q.id === u.id);
      if (patch.firstName != null) p.firstName = str(patch.firstName, 80) || fail('First name is required.');
      if (patch.lastName != null) p.lastName = str(patch.lastName, 80);
      if (patch.phone != null) p.phone = x.phone(patch.phone);
      const c = contactOf(u.id); if (c) { c.firstName = p.firstName; c.lastName = p.lastName; c.phone = p.phone; }
      save(); return clone(p);
    },
    // ---------- Dashboard ----------
    async getWorkQueue() {
      const u = needUser(); const d = load(); const deals = dealsFor(u).filter((q) => q.status === 'Open');
      const tasks = d.tasks.filter((t) => deals.some((q) => q.id === t.dealId) && OPEN.includes(t.status) && taskVisible(x.scopeTo(u, t.dealId), t));
      const today = localDate(); const soon = localDate(21);
      const clientWait = (t) => ['todo', 'in_progress'].includes(t.status) && /^Client/.test(t.assignedRole);
      const attention = deals.map((q) => ({ deal: dealView(u, q), overdue: tasks.filter((t) => t.dealId === q.id && t.dueDate && t.dueDate < today).length,
        blocked: tasks.filter((t) => t.dealId === q.id && t.status === 'blocked').length, waitingOnClients: tasks.filter((t) => t.dealId === q.id && clientWait(t)).length }))
        .filter((r) => r.overdue || r.blocked || r.waitingOnClients);
      return { assigned: deals.length, totalAssigned: dealsFor(u).length, blockedOnClients: tasks.filter(clientWait).length,
        overdueTasks: tasks.filter((t) => t.dueDate && t.dueDate < today).length, closingsToday: deals.filter((q) => q.closingDate === today).length,
        closingSoon: deals.filter((q) => q.closingDate && q.closingDate >= today && q.closingDate <= soon).map((q) => dealView(u, q)).sort((a, b) => a.closingDate.localeCompare(b.closingDate)),
        needsAttention: attention, unreadMessages: deals.reduce((n, q) => n + dealView(u, q).unread, 0) };
    },
    // Place Order: who can be the file's Processor (John, Nov 2: an Admin placing an order must pick one)
    async listProcessors() { const u = needUser(); if (!C.runsOrders(u)) fail('Only a Processor or Admin can do this.');
      return clone(load().profiles.filter((p) => p.status === 'active' && PROCESSOR_PICK_ROLES.includes(p.role) && !!p.isDemo === !!u.isDemo).map((p) => { const n = tidyPersonName(p); return { id: p.id, firstName: n.firstName, lastName: n.lastName, role: p.role, isDemo: !!p.isDemo, name: n.name }; })); },
    async listPreprocessors() { const u = needUser(); if (!C.runsOrders(u)) fail('Only a Processor or Admin can do this.');
      return clone(load().profiles.filter((p) => p.status === 'active' && p.role === 'Preprocessor').map(({ id, firstName, lastName, role, email, status }) => ({ id, firstName, lastName, role, email, status }))); },
    // John, ANYROLE-1: any active staff login can be the file's Transaction Coordinator. The field uses the profile id.
    async listCoordinators() { const u = needUser(); if (!C.runsOrders(u)) fail('Only a Processor or Admin can do this.');
      const d = load(); const plan = coordinatorRoster(d.profiles, d.contacts, u);
      return clone(plan.rows.map((r) => ({ id: r.profileId, profileId: r.profileId, contactId: r.contactId || '', firstName: r.firstName, lastName: r.lastName, email: r.email, phone: r.phone, company: r.company, role: r.role }))); },
    async findDuplicateOrders({ street, city, state, zip, buyerIds, sellerIds } = {}) { const u = needUser(); if (!C.runsOrders(u)) fail('Only a Processor or Admin can do this.');
      const d = load(); const orders = dealsFor(u).map((q) => ({ id: q.id, fileNumber: q.fileNumber, street: q.street, city: q.city, state: q.state, zip: q.zip, status: q.status,
        buyerIds: d.participants.filter((p) => p.dealId === q.id && p.role === 'Client-Buyer').map((p) => p.contactId),
        sellerIds: d.participants.filter((p) => p.dealId === q.id && p.role === 'Client-Seller').map((p) => p.contactId) }));
      return duplicateOrders({ street, city, state, zip, buyerIds, sellerIds, orders }); },
    async listSalesStaff() { const u = needUser(); return clone(load().profiles.filter((p) => p.status === 'active' && SALES_PICK_ROLES.includes(p.role) && !!p.isDemo === !!u.isDemo).map((p) => { const n = tidyPersonName(p); return { id: p.id, firstName: n.firstName, lastName: n.lastName, role: p.role, name: n.name }; })); },
    async listActiveStaff() { const u = needUser(); return clone(load().profiles.filter((p) => p.status === 'active' && STAFF_ACCOUNT_ROLES.includes(p.role) && !!p.isDemo === !!u.isDemo).map(({ id, firstName, lastName, role }) => ({ id, firstName, lastName, role, status: 'active' }))); },
    async unreadCount() { const u = needUser(); return dealsFor(u).reduce((n, q) => n + dealView(u, q).unread, 0); },
    // ---------- Deals ----------
    async listDeals({ status } = {}) {
      const u = needUser();
      return dealsFor(u).filter((q) => !status || status === 'All' || q.status === status).map((q) => dealView(u, q))
        .sort((a, b) => (b.openDate || '').localeCompare(a.openDate || '') || b.fileNumber.localeCompare(a.fileNumber));
    },
    async loadDashboard({ openOffset = 0, openLimit = 40, taskOffset = 0, taskLimit = 200, fileStatus = 'Open', taskStatus = 'open', includeTasks = true, includeOther = false, otherOffset = 0 } = {}) {
      const u = needUser(); const d = load(); const today = localDate();
      const sort = (list) => list.slice().sort((a, b) => (b.openDate || '').localeCompare(a.openDate || '') || b.fileNumber.localeCompare(a.fileNumber));
      const visible = dealsFor(u);
      const openAll = sort(visible.filter((q) => q.status === 'Open'));
      const otherAll = sort(visible.filter((q) => q.status !== 'Open'));
      const openRows = openAll.slice(openOffset, openOffset + openLimit).map((q) => dealView(u, q));
      const otherRows = includeOther ? otherAll.slice(otherOffset, otherOffset + openLimit).map((q) => dealView(u, q)) : [];
      const fileOk = (q) => fileStatus === 'All' || q.status === fileStatus;
      const statusOk = (t) => taskStatus === 'open' ? ['todo', 'in_progress', 'blocked'].includes(t.status) : taskStatus === 'all' || t.status === taskStatus;
      const taskRows = [];
      if (includeTasks) {
        for (const q of visible.filter(fileOk)) {
          const su = x.scopeTo(u, q.id);
          for (const t of d.tasks.filter((t) => t.dealId === q.id && x.taskVisible(su, t) && statusOk(t))) {
            const o = x.taskOut(su, t);
            taskRows.push({ ...o, dealId: q.id, deal: { id: q.id, fileNumber: q.fileNumber, street: q.street, city: q.city, state: q.state, zip: q.zip, address: `${q.street}, ${q.city}, ${q.state} ${q.zip}`, closingDate: q.closingDate || null, status: q.status }, overdue: !!(t.dueDate && t.dueDate < today && ['todo', 'in_progress', 'blocked'].includes(t.status)) });
          }
        }
      }
      const page = taskRows.slice(taskOffset, taskOffset + taskLimit);
      let listed = page;
      if ((taskStatus || 'open') === 'open' && page.length) {
        const donePool = [];
        for (const q of visible.filter(fileOk)) {
          const su = x.scopeTo(u, q.id);
          for (const t of d.tasks.filter((t) => t.dealId === q.id && t.status === 'done' && PARTY_TASK_ROLES.includes(t.assignedRole) && x.taskVisible(su, t))) {
            const o = x.taskOut(su, t);
            donePool.push({ ...o, dealId: q.id, deal: { id: q.id, fileNumber: q.fileNumber, street: q.street, city: q.city, state: q.state, zip: q.zip, address: `${q.street}, ${q.city}, ${q.state} ${q.zip}`, closingDate: q.closingDate || null, status: q.status }, overdue: false });
          }
        }
        listed = page.concat(partyTaskCopiesStillOpen(page, donePool));
      }
      const shown = [...openRows, ...otherRows];
      const fullTasks = d.tasks;
      shown.forEach((row) => {
        const su = x.scopeTo(u, row.id);
        const mine = fullTasks.filter((t) => t.dealId === row.id && t.status !== 'cancelled' && x.taskVisible(su, t));
        const counted = staffTaskCounts(mine, today);
        row.openTasks = counted.open;
        row.overdueTasks = counted.overdue;
      });
      return { openRows, openTotal: openAll.length, otherRows, otherTotal: otherAll.length, closedTotal: visible.filter((q) => q.status === 'Closed').length, tasks: listed, taskTotal: taskRows.length, limit: openLimit };
    },
    async getDeal(id) { const u0 = needUser(); const q = dealOr404(u0, id); const u = x.scopeTo(u0, id); return { ...dealView(u, q), participants: x.participantsOf(id, u) }; },
    async createDeal(input) {
      const u = needProcessor(); const d = load();
      const proc = checkProcessor(input.processorId || null, u); const procId = proc ? proc.id : null;
      const claRepresentation = input.claRepresentation === undefined ? null : claRepresentationCode(input.claRepresentation);
      const preprocId = checkPreprocessor(input.preprocessorUserId || null);
      const salesIds = salesList(input); salesIds.forEach((sid) => checkSales(sid, u));
      const street = str(input.street, 200) || fail('Street address is required.');
      const city = str(input.city, 100) || fail('City is required.');
      const state = stateCode(input.state); if (!C.US_STATES.includes(state)) fail('Pick a US state.');
      // John, Nov 2: Open Date = the day the order came in (defaults to today; may be backdated, never in the future). createdAt stays the system timestamp.
      const openDate = dateOrNull(input.openDate, 'Open date') || officeDate(); if (openDate > officeDate()) fail('Open date cannot be in the future.');
      const zip = str(input.zip, 10); if (!zipOk(zip)) fail('ZIP must be 5 digits (or ZIP+4).');
      const ac = await autoCounty({ county: str(input.county, C.COUNTY_MAX), zip, state }); const county = str(ac.county, C.COUNTY_MAX);   // John, Nov 2: optional, free text (e.g. Frederick); live40: blank -> from the ZIP
      const transactionType = C.TX_TYPES.includes(input.transactionType) ? input.transactionType : 'Purchase';
      if (isRefi(transactionType)) refiNoPrice(input, fail);
      const nextNum = Math.max(97000, ...d.deals.map((q) => Number(q.fileNumber.split('-')[2]) || 0)) + 1;
      const earnest = earnestDealPatch(input, { refinance: isRefi(transactionType) });
      const parcels = parcelInput(input);
      const deal = { id: nid('deal'), fileNumber: buildFileNumber(state, localDate().slice(2, 4), nextNum), street, city, state, zip, county, countySource: ac.countySource, parcelId: parcels.parcelId, parcelIds: parcels.parcelIds, transactionType, stage: 0, status: 'Open',
        openDate, closingDate: dateOrNull(input.closingDate, 'Closing date'), disbursementDate: dateOrNull(input.disbursementDate, 'Disbursement date'), purchasePrice: money(input.purchasePrice, 'Purchase price'), loanAmount: money(input.loanAmount, 'Loan amount'),
        emdAmount: money(input.emdAmount, 'EMD amount'), emdAdditionalAmount: isRefi(transactionType) ? null : money(input.emdAdditionalAmount, 'Additional Deposit'), emdDueDate: dateOrNull(input.emdDueDate, 'EMD due date'),
        financial: earnest.financial, ...earnest.patch,
        // Matt, Nov 3 (b): lender phone + email (and the picked lender's name / company) and the source of business are set at placement
        lenderName: str(input.lenderName, 200), lenderContact: str(input.lenderContact, 200), lenderEmail: str(input.lenderEmail, 200).toLowerCase(), lenderPhone: x.phone(input.lenderPhone, 'Lender phone'), lossPayeeName: str(input.lossPayeeName, 400),
        ...lenderExtras(input),
        ...(() => { const b = brokerageContact(input); const any = !!(b.mortgageBrokerContact || String(input.mortgageBrokerPhone || '').trim() || b.mortgageBrokerEmail || b.mortgageBrokerAddress); if (any) { const err = brokerageContactError(input); if (err) fail(err); } return { mortgageBrokerContact: any ? b.mortgageBrokerContact : '', mortgageBrokerPhone: any ? b.mortgageBrokerPhone : '', mortgageBrokerEmail: any ? b.mortgageBrokerEmail : '', mortgageBrokerAddress: any ? b.mortgageBrokerAddress : '' }; })(),
        sourceOfBusiness: (() => { const src = checkSource(d, input.sourceOfBusiness, '', fail); const msg = referralWriteError({ source: src, contacts: d.contacts, profiles: d.profiles, actor: u, participants: d.participants, dealId: '' }); if (msg) fail(msg); return src; })(), ...occFields(input, transactionType, fail), notes: str(input.notes, 2000), claRepresentation, processorId: procId, processorUnassigned: !procId, preprocessorUserId: preprocId ? preprocId.id : null, createdBy: u.id, createdAt: now() };
      const placedCloser = closerOn(u, input.closerName, {});
      deal.closerName = placedCloser.closerName; deal.closerProfileId = placedCloser.closerProfileId; deal.closingTime = closingTimeOf(input.closingTime);
      if (deal.lenderEmail && !emailOk(deal.lenderEmail)) fail('Lender email is not valid.');
      d.deals.push(deal);
      if (proc) { const linked = assignProcessorParty(d, { dealId: deal.id, profile: proc, actor: u, now, newParticipantId: () => nid('dp'), newContactId: () => nid('c'), actorId: u.id }); if (linked.error) fail(linked.error); }
      const prec = preprocId && contactOf(preprocId.id); if (prec) d.participants.push({ id: nid('dp'), dealId: deal.id, contactId: prec.id, role: 'Preprocessor', createdAt: now() });
      // FF-104b: a new order gets the eight closing folders. Sample orders already stored keep the five they were given.
      x.ORDER_DEFAULT_FOLDERS.forEach((name) => d.folders.push({ id: nid('f'), scope: 'deal', dealId: deal.id, name, staffOnly: false, createdBy: u.id, createdAt: now() }));
      // Staff task; participants' intake tasks are copied from the current task templates when each person is added (addParticipant).
      d.tasks.push({ id: nid('t'), dealId: deal.id, participantId: null, templateId: null, templateCode: null, templateVersion: null, kind: 'simple', title: 'Collect executed contract', description: '',
        assignedRole: 'Processor', status: 'todo', dueDate: null, formData: {}, savedAt: null, completedAt: null, completedBy: null, createdBy: u.id, createdAt: now() });
      log(deal.id, u.id, 'deal.created', 'deal', deal.id, `Order ${deal.fileNumber} opened${procId ? ` (Processor: ${nameOf(procId)})` : ' (Processor unassigned)'}`);
      setSales(u, deal.id, salesIds);
      const water = waterEscrowFeeInput(deal);
      if (water && !(d.accountingFees || []).some((f) => f.dealId === deal.id && (f.presetKey === 'waterEscrow' || /^water escrow$/i.test(String(f.description || '').trim())))) {
        if (!Array.isArray(d.accountingFees)) d.accountingFees = []; if (!Array.isArray(d.accountingLog)) d.accountingLog = [];
        const clean = cleanFee(water, deal);
        const f = { id: nid('fee'), dealId: deal.id, ...clean, retired: false, retiredAt: null, retiredBy: null, createdAt: now(), createdBy: u.id, updatedAt: now(), updatedBy: u.id };
        d.accountingFees.push(f);
        d.accountingLog.push({ id: nid('alog'), dealId: deal.id, feeId: f.id, description: f.description, action: 'added', at: now(), byId: u.id, byName: nameOf(u.id), changes: feeChanges(null, f), via: 'Default water escrow' });
      }
      save(); return clone(dealView(u, deal));
    },
    async updateDeal(id, patch) {
      const u = needProcessor(); const d = load(); const q = d.deals.find((y) => y.id === id) || fail('Order not found.');
      const prevState = q.state;
      if (patch.state != null) { patch = { ...patch, state: stateCode(patch.state) }; if (patch.state !== q.state && !C.US_STATES.includes(patch.state)) fail('Pick a US state.'); }
      ['street', 'city', 'state', 'zip', 'lenderName', 'lenderContact', 'lenderEmail', 'lenderPhone', 'lossPayeeName', 'notes'].forEach((k) => { if (patch[k] != null) q[k] = str(patch[k], k === 'notes' ? 2000 : k === 'lossPayeeName' ? 800 : 200); });
      ['buyerSignStatus', 'sellerSignStatus', 'buyerSignedOn', 'sellerSignedOn', 'buyerPlaceKind', 'sellerPlaceKind', 'buyerOfficeId', 'sellerOfficeId', 'buyerSigningDate', 'sellerSigningDate', 'buyerSigningTime', 'sellerSigningTime', 'buyerManualStreet', 'buyerManualCity', 'buyerManualState', 'buyerManualZip', 'sellerManualStreet', 'sellerManualCity', 'sellerManualState', 'sellerManualZip', 'closingManualStreet', 'closingManualCity', 'closingManualState', 'closingManualZip'].forEach((k) => { if (patch[k] !== undefined) q[k] = patch[k] || ''; });
      if (patch.lenderHistory !== undefined) q.lenderHistory = Array.isArray(patch.lenderHistory) ? patch.lenderHistory.slice(0, 20) : [];
      const brokerWrote = brokerageWrite(q, patch); if (brokerWrote && brokerWrote.error) fail(brokerWrote.error);
      if (lenderColumnsTouched(patch)) Object.assign(q, lenderExtras({
        lenderAddress: patch.lenderAddress !== undefined ? patch.lenderAddress : q.lenderAddress,
        cplAddress: patch.cplAddress !== undefined ? patch.cplAddress : q.cplAddress,
        cplSameAsLender: patch.cplSameAsLender !== undefined ? patch.cplSameAsLender : q.cplSameAsLender,
        mortgageBrokerName: patch.mortgageBrokerName !== undefined ? patch.mortgageBrokerName : q.mortgageBrokerName,
      }));
      if (brokerWrote && brokerWrote.values) Object.assign(q, brokerWrote.values);
      if (patch.county != null) q.county = str(patch.county, C.COUNTY_MAX);
      if (q.lenderEmail && !emailOk(q.lenderEmail)) fail('Lender email is not valid.');
      if (patch.lenderPhone != null) q.lenderPhone = x.phone(patch.lenderPhone, 'Lender phone');
      if (!zipOk(q.zip)) fail('ZIP must be 5 digits (or ZIP+4).');
      if (!q.street || !q.city || !q.state) fail('Street, city and state are required.');
      // John, Nov 9: the prefix follows the property state while nothing carrying the number has gone outside CLA; after that it is kept
      if (patch.state != null && patch.state !== prevState) { const next = retagFileNumber(q.fileNumber, q.state);
        if (next && q.status === 'Open' && !sentOutside({ outbox: (d.outbox || []).filter((o) => o.dealId === id) }) && !d.deals.some((y) => y.id !== id && y.fileNumber === next)) { log(id, u.id, 'deal.file_number', 'deal', id, `File number changed from ${q.fileNumber} to ${next} (property state ${q.state})`); q.fileNumber = next; } }
      if (patch.openDate) { const o = dateOrNull(patch.openDate, 'Open date'); if (o > officeDate()) fail('Open date cannot be in the future.'); q.openDate = o; }
      const prevClosing = q.closingDate || null; const prevDisb = q.disbursementDate || null;
      if (patch.closingDate !== undefined) q.closingDate = dateOrNull(patch.closingDate, 'Closing date');
      if (patch.disbursementDate !== undefined) q.disbursementDate = dateOrNull(patch.disbursementDate, 'Disbursement date');   // FF-071 #23: blank = automatic
      // MF-060 (Matt, Nov 22): on a purchase, a settlement date change clears a hand-set disbursement date so it follows the closing date
      // (same rule as the deals_disbursement_follows trigger, migration 20261129040000). Changing both in one save keeps the date given.
      // MF-060b (CRM Bot review, Nov 23): clearing the settlement date leaves the disbursement date alone (migration 20261129050000),
      // and a hand-set date that gets reset is written to the activity log.
      if (!isRefi(q) && q.closingDate && (q.closingDate || null) !== prevClosing && (q.disbursementDate || null) === prevDisb) {
        if (prevDisb) log(id, u.id, 'disbursement.date', 'deal', id, `Disbursement date ${prevDisb} reset to follow the closing date`);
        q.disbursementDate = null;
      }
      if (isRefi(q)) refiNoPrice(patch, fail);   // a refinance keeps no purchase price / EMD (clearing one an old order still has is allowed)
      if (patch.purchasePrice !== undefined) q.purchasePrice = money(patch.purchasePrice, 'Purchase price');
      if (patch.loanAmount !== undefined) q.loanAmount = money(patch.loanAmount, 'Loan amount');
      // John, Nov 2: earnest money deposit (optional; amount >= 0)
      if (patch.emdAmount !== undefined) q.emdAmount = money(patch.emdAmount, 'EMD amount');
      if (patch.emdAdditionalAmount !== undefined) q.emdAdditionalAmount = money(patch.emdAdditionalAmount, 'Additional Deposit');   // NG-1
      if (patch.emdDueDate !== undefined) q.emdDueDate = dateOrNull(patch.emdDueDate, 'EMD due date');
      if (patch.parcelId !== undefined || patch.parcelIds !== undefined) { const parcels = parcelInput(patch); q.parcelId = parcels.parcelId; q.parcelIds = parcels.parcelIds; }
      // one source (Nov 13): commissions are Agent fees, never the order (same message as the database guard)
      if (['listingCommissionPct', 'listingCommissionAmount', 'buyerCommissionPct', 'buyerCommissionAmount'].some((k) => patch[k] != null && patch[k] !== '')
        || (patch.financial && OLD_COMMISSION_KEYS.some((k) => patch.financial[k] != null))) fail(OLD_COMMISSION_REFUSED);
      if (earnestTouched(patch)) {
        const next = earnestDealPatch({ emdHeldBy: q.financial && q.financial.emdHeldBy, emdToSeller: q.financial && q.financial.emdToSeller, ...patch }, { refinance: isRefi(q), emdAmount: emdTotalOf(q.emdAmount, q.emdAdditionalAmount) });
        q.financial = { ...withoutOldCommission(q.financial), ...next.financial }; if (!next.earnest.emdHeldBy) delete q.financial.emdHeldBy; if (!next.earnest.emdToSeller) delete q.financial.emdToSeller;
        q.emdHolder = next.earnest.emdHeldBy || '';
      }
      if (patch.primaryResidence !== undefined || patch.firstTimeBuyer !== undefined) Object.assign(q, occFields({ primaryResidence: patch.primaryResidence !== undefined ? patch.primaryResidence : q.primaryResidence, firstTimeBuyer: patch.firstTimeBuyer !== undefined ? patch.firstTimeBuyer : q.firstTimeBuyer }, q.transactionType, fail));   // John, Nov 3 call
      if (patch.claRepresentation !== undefined) q.claRepresentation = claRepresentationCode(patch.claRepresentation);
      if (patch.sourceOfBusiness !== undefined) { const src = checkSource(load(), patch.sourceOfBusiness, q.sourceOfBusiness, fail); const msg = referralWriteError({ source: src, contacts: d.contacts, profiles: d.profiles, actor: u, participants: d.participants, dealId: id }); if (msg) fail(msg); q.sourceOfBusiness = src; }   // Matt, Nov 3 (b); Nov 7: one contact on the file, or a legacy value left as stored
      if (patch.preprocessorUserId !== undefined) { const pre = checkPreprocessor(patch.preprocessorUserId || null); const next = pre ? pre.id : null; if (next !== (q.preprocessorUserId || null)) { q.preprocessorUserId = next; const c = next && contactOf(next); d.participants = d.participants.filter((p) => !(p.dealId === id && p.role === 'Preprocessor')); if (c) d.participants.push({ id: nid('dp'), dealId: id, contactId: c.id, role: 'Preprocessor', createdAt: now() }); log(id, u.id, 'deal.preprocessor', 'deal', id, `Preprocessor ${next ? 'set to ' + nameOf(next) : 'cleared'}`); } }
      if (patch.processorId !== undefined) { const next = checkProcessor(patch.processorId || null, u); const nextId = next ? next.id : null; const prev = q.processorId || null;
        if (nextId !== prev) { q.processorId = nextId; q.processorUnassigned = !nextId; log(id, u.id, 'deal.processor', 'deal', id, nextId ? `Processor set to ${nameOf(nextId)}` : 'Processor unassigned'); if (nextId) x.joinProcessorToFileInbox(id, nextId); }
        if (!nextId) clearProcessorParties(d, id);
        else { const linked = assignProcessorParty(d, { dealId: id, profile: next, actor: u, now, newParticipantId: () => nid('dp'), newContactId: () => nid('c'), actorId: u.id }); if (linked.error) fail(linked.error); } }
      // John, Nov 9: the file's Transaction Coordinator (informational; staff set / change / clear it any time). Same activity + one notification as the hosted trigger.
      if (patch.tcUserId !== undefined) { const nextId = patch.tcUserId || null; const prev = q.tcUserId || null;
        if (nextId) { const tc = d.profiles.find((p) => p.id === nextId); if (!tc || tc.status !== 'active' || !PROCESSOR_PICK_ROLES.includes(tc.role)) fail('The Transaction Coordinator on an order must be an active staff login.'); if (!!tc.isDemo !== !!u.isDemo) fail('A real order cannot use a demo login, and a demo order cannot use a real login.'); }
        if (nextId !== prev) { q.tcUserId = nextId; log(id, u.id, 'deal.tc', 'deal', id, nextId ? `Transaction Coordinator set to ${nameOf(nextId)}` : 'Transaction Coordinator unassigned');
          if (nextId) notify([nextId], { kind: 'tc', dealId: id, title: `You are now the Transaction Coordinator on ${q.fileNumber || 'an order'}`, link: `#/deals/${id}` }, u.id); } }
      if (patch.salesIds !== undefined || patch.salesPersonId !== undefined) { const ids = salesList(patch); ids.forEach((sid) => { if (!x.salesOf(id).some((s) => s.salesId === sid)) checkSales(sid, u); }); setSales(u, id, ids); }
      if (patch.closingTime !== undefined) q.closingTime = closingTimeOf(patch.closingTime);
      if (patch.closerName !== undefined || patch.closerProfileId !== undefined) {
        const next = closerOn(u, patch.closerName, { closerName: q.closerName || '', closerProfileId: q.closerProfileId || null });
        if (next.closerName !== (q.closerName || '') || (next.closerProfileId || null) !== (q.closerProfileId || null)) {
          q.closerName = next.closerName; q.closerProfileId = next.closerProfileId;
          log(id, u.id, 'deal.closer', 'deal', id, next.closerName ? `Closer set to ${next.closerName}` : 'Closer cleared');
        }
      }
      log(id, u.id, 'deal.updated', 'deal', id, 'Order details updated'); save(); return clone(dealView(u, q));
    },
    // FF-050 (Francis, Nov 11 email; John, Nov 15): staff who can edit the file may set its number. New files stay auto-generated.
    async updateFileNumber(id, fileNumber) {
      const u = needProcessor(); const d = load(); const q = d.deals.find((y) => y.id === id) || fail('Order not found.');
      const cleaned = cleanFileNumber(fileNumber); if (!cleaned.ok) fail(cleaned.error);
      if (cleaned.value === q.fileNumber) return clone(dealView(u, q));
      if (d.deals.some((y) => y.id !== id && String(y.fileNumber).toLowerCase() === cleaned.value.toLowerCase())) fail(FILE_NUMBER_TAKEN);
      const old = q.fileNumber; q.fileNumber = cleaned.value;
      log(id, u.id, 'deal.file_number', 'deal', id, `File number changed from ${old} to ${cleaned.value}`);
      save(); return clone(dealView(u, q));
    },
    async listLossPayeeClauses(lenderName) {
      const u = needUser(); if (!(u.isAdmin || C.runsOrders(u))) fail('Only a Processor or Admin can look up lender clauses.');
      return lossPayeeSuggestions(load().deals.filter((d) => !!d.isDemo === !!u.isDemo), lenderName);
    },
    // ---------- salespeople on a file (John, Nov 2; mirrors public.deal_sales_people, migration 19): Processor and Admins only ----------
    async addDealSalesPerson(dealId, salesId) { const u = needProcessor(); dealOr404(u, dealId);
      if (x.salesOf(dealId).some((s) => s.salesId === salesId)) fail('Already on this order.'); checkSales(salesId, u);
      setSales(u, dealId, [...x.salesOf(dealId).map((s) => s.salesId), salesId]); save(); return clone(dealView(u, load().deals.find((q) => q.id === dealId)).salesPeople); },
    async removeDealSalesPerson(dealId, salesId) { const u = needProcessor(); dealOr404(u, dealId);
      if (!x.salesOf(dealId).some((s) => s.salesId === salesId)) fail('Not on this order.');
      setSales(u, dealId, x.salesOf(dealId).map((s) => s.salesId).filter((sid) => sid !== salesId)); save(); return clone(dealView(u, load().deals.find((q) => q.id === dealId)).salesPeople); },
    async setDealSalesPeople(dealId, salesIds) { const u = needProcessor(); dealOr404(u, dealId); const ids = salesList({ salesIds });
      ids.forEach((sid) => { if (!x.salesOf(dealId).some((s) => s.salesId === sid)) checkSales(sid, u); }); setSales(u, dealId, ids); save();
      return clone(dealView(u, load().deals.find((q) => q.id === dealId)).salesPeople); },
    async setStage(id, stage) {
      const u = needProcessor(); const d = load(); const q = d.deals.find((y) => y.id === id) || fail('Order not found.');
      const s = Number(stage); if (!Number.isInteger(s) || s < 0 || s >= C.STAGES.length) fail('Unknown stage.');
      const next = toggleMilestone(parseMilestones(q.milestonesDone, q.stage, q.status), s);
      const on = next[s];
      q.milestonesDone = next;
      q.stage = derivedStage(next);
      log(id, u.id, 'stage.changed', 'deal', id, `${C.STAGES[s]} ${on ? 'checked' : 'unchecked'}`);
      if (s === C.STAGES.length - 1 && on && q.status === 'Open') { q.status = 'Closed'; log(id, u.id, 'status.changed', 'deal', id, 'Order closed (funds disbursed)'); }
      save(); return clone(dealView(u, q));
    },
    async setDealStatus(id, status) {
      const u = needProcessor(); const d = load(); const q = d.deals.find((y) => y.id === id) || fail('Order not found.');
      if (!C.DEAL_STATUSES.includes(status)) fail('Unknown status.');
      q.status = status; log(id, u.id, 'status.changed', 'deal', id, `Status set to ${status}`); save(); return clone(dealView(u, q));
    },
  };
}
