/* mock adapter: Matt Landsberg's Oct 31 notes, priority 2. Mirrored in SQL by migration 14.
 *  - Agreements: each agent / client on a file acknowledges the Wire Fraud Warning, privacy notice and e-consent; staff see who / when.
 *  - Wire instructions: the BUYER (Client-Buyer) and CLA staff only. FAKE sample instructions + fraud warning; every view is logged.
 *  - Closing proposals: agents and clients propose a date-time + where (CLA office / mobile notary / remote); the processor or
 *    coordinator confirms a scheduled closing, which everyone on the file then sees.
 *  - E-sign: ESIGN-1 (John, Dec 9 2026) replaced the Oct 31 demo with CLA's own signing; it lives in mock-part-esign.js. */
import { AGREEMENTS, agreementOf } from './agreements.js?v=202611314100';
import { esignMock } from './mock-part-esign.js?v=202612221530';
import { WIRE_FRAUD_NOTE, CLA_PHONE } from './constants.js?v=202612080470';
import { OFFICE_LOCATION, placeText as placeText0 } from './offices.js?v=202612080470';
import { closingOfficeChoices, officeById, officeNameOf } from './mock-part-offices.js?v=202612080470';   // Admin > Offices (migration 57): the stored office list
export function mattP2(x) {
  const { load, save, nid, needUser, isManager, notViewOnly, onDeal, scopeTo, holds, contactOf, isStaffView, personSide, docVisible, log, prof, nameOf, notify, dealProfileIds, clone, now, fail, str, localDate, C } = x;
  const d0 = () => load();
  const arr = (k) => { const d = d0(); if (!d[k]) d[k] = []; return d[k]; };
  const fileText = (pid, dealId) => x.fileRoleText(pid, dealId);
  // the outside people (with a login) who hold an agent / client role on this file
  const outsidePeople = (dealId) => { const d = d0(); const ids = new Set();
    d.participants.filter((p) => p.dealId === dealId && C.OUTSIDE_FILE_ROLES.includes(p.role)).forEach((p) => { const c = d.contacts.find((z) => z.id === p.contactId); const pr = c && c.profileId && prof(c.profileId);
      if (pr && C.isOutside(pr.role) && pr.status !== 'removed') ids.add(pr.id); });
    return [...ids]; };
  const whenOk = (v, label) => { const s = str(v, 16); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) || isNaN(Date.parse(s))) fail(`${label} needs a date and a time.`);
    if (Date.parse(s) < Date.now()) fail(`${label} must be in the future.`); return s; };
  const locOk = (v) => { const s = str(v, 60); if (s !== 'Typed address' && !C.CLOSING_LOCATIONS.includes(s)) fail(`Pick where to sign: ${C.CLOSING_LOCATIONS.join(', ')}.`); return s; };
  // John, Nov 4 meeting (7:17), Matt: a 'CLA Title office' closing names WHICH office. It defaults to the closest office (straight-line distance, offices.js).
  // Another place (mobile notary / remote) has no office. Older callers that send no office get the nearest one (or none when nothing is near).
  // Offices come from Admin > Offices: only an ACTIVE office used for settlements can be picked; a retired one stays on closings that already use it.
  const placeText = (location, officeId) => placeText0(location, officeId, officeNameOf(d0(), officeId));
  const officeFor = (deal, location, officeId, { keepExisting = false } = {}) => { if (location !== OFFICE_LOCATION) { if (officeId) fail('Only a CLA Title office closing names an office.'); return null; }
    const id = str(officeId, 40); if (id) { const o = officeById(d0(), id); if (!o) fail('Pick one of the CLA Title offices.'); if (!o.active) fail(`${o.name} is retired: pick another office.`);
      if (!o.usedForSettlements && !keepExisting) fail('Pick a CLA office used for settlements.'); return id; }
    return closingOfficeChoices(d0(), deal).officeId; };
  return {
    // ---------- Agreements ----------
    async listAgreements(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const acks = arr('agreementAcks').filter((a) => a.dealId === dealId); const staff = isStaffView(u);
      const mineNeeded = !staff && !!C.sideOf(u.role);
      const out = { agreements: AGREEMENTS.map((a) => { const m = acks.find((k) => k.code === a.code && k.version === a.version && k.profileId === u.id); return { ...a, myAck: m ? { at: m.at, roleLabel: m.roleLabel } : null }; }), needed: mineNeeded };
      out.pending = mineNeeded ? out.agreements.filter((a) => !a.myAck).length : 0;
      if (staff) out.people = outsidePeople(dealId).map((pid) => ({ profileId: pid, name: nameOf(pid), roleLabel: fileText(pid, dealId),
        acks: Object.fromEntries(AGREEMENTS.map((a) => { const k = acks.find((z) => z.profileId === pid && z.code === a.code && z.version === a.version); return [a.code, k ? { at: k.at, roleLabel: k.roleLabel } : null]; })) }));
      return clone(out);
    },
    async acknowledgeAgreement(dealId, code) {
      let u = needUser(); u = onDeal(u, dealId);
      if (isStaffView(u)) fail('Agreements are acknowledged by the agents and clients on the file, each for themselves.');
      if (!C.sideOf(u.role)) fail('Only the agents and clients on this file acknowledge agreements.');
      const a = agreementOf(code) || fail('Unknown agreement.'); const list = arr('agreementAcks');
      const have = list.find((k) => k.dealId === dealId && k.code === a.code && k.version === a.version && k.profileId === u.id); if (have) return clone(have);
      const k = { id: nid('ack'), dealId, code: a.code, version: a.version, profileId: u.id, roleLabel: fileText(u.id, dealId), at: now() }; list.push(k);
      log(dealId, u.id, 'agreement.acknowledged', 'agreement', a.code, `${nameOf(u.id)} (${k.roleLabel}) acknowledged: ${a.title}`); save(); return clone(k);
    },
    // ---------- Wire instructions: buyer + CLA staff only. FAKE SAMPLE. ----------
    async getWireInstructions(dealId) {
      let u = needUser(); u = onDeal(u, dealId);
      if (!(isStaffView(u) || holds(u, 'Client-Buyer'))) fail('Wire instructions are shown to the buyer only. Please contact CLA Title.');
      const deal = d0().deals.find((z) => z.id === dealId);
      log(dealId, u.id, 'wire.viewed', 'deal', dealId, `Wire instructions viewed by ${nameOf(u.id)}`); save();
      return { sample: true, warning: WIRE_FRAUD_NOTE, claPhone: CLA_PHONE, bankName: 'Example Trust Bank (FAKE - NOT A REAL BANK)', bankAddress: '1 Sample Plaza, Nowhere, MD 00000 (fake)',
        routing: '000000000 (SAMPLE)', account: '0000000000 (SAMPLE)', accountName: 'CLA Title & Escrow - Escrow Account (SAMPLE)', reference: `File ${deal.fileNumber} - ${deal.street}`,
        amountNote: 'Your exact amount comes from your Closing Disclosure / settlement statement. Do not use this sample to send money.' };
    },
    // ---------- Closing: proposals from the file, a confirmed scheduled closing from staff ----------
    // the office list + the default for this property (anyone on the file; offices are public business addresses)
    async getClosingOfficeDefault(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const deal = d0().deals.find((z) => z.id === dealId) || fail('Order not found.');
      return { ...clone(closingOfficeChoices(d0(), deal)), property: { state: deal.state, county: deal.county || '' } };
    },
    async listClosingProposals(dealId) {
      let u = needUser(); u = onDeal(u, dealId); const staff = isStaffView(u); const side = C.sideOf(u.role);
      return clone(arr('closingProposals').filter((p) => p.dealId === dealId && (staff || (side && p.side === side)))
        .map((p) => ({ ...p, officeId: p.officeId || null, officeName: officeNameOf(d0(), p.officeId), officeRetired: !!(p.officeId && officeById(d0(), p.officeId) && !officeById(d0(), p.officeId).active), placeText: placeText(p.location, p.officeId), proposedByName: nameOf(p.proposedBy) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
    async proposeClosing(dealId, { at, location, officeId, note, signingAddress } = {}) {
      let u = needUser(); u = onDeal(u, dealId); notViewOnly(u);
      if (isStaffView(u)) fail('CLA staff confirm the closing directly.');
      const side = C.sideOf(u.role) || fail('Only the agents and clients on this file can propose a closing time.');
      const deal = d0().deals.find((z) => z.id === dealId); const loc = locOk(location);
      // FF-132 (Francis, Dec 17 2026): a Mobile notary proposal needs the signing address; any other place keeps none.
      const signing = loc === 'Mobile notary' ? str(signingAddress, 150) : '';
      if (loc === 'Mobile notary' && !signing) fail('Enter the signing address: where the mobile notary should meet you to sign.');
      const p = { id: nid('cp'), dealId, side, proposedBy: u.id, roleLabel: fileText(u.id, dealId), at: whenOk(at, 'The proposed closing'), location: loc, officeId: officeFor(deal, loc, officeId), note: str(note, 500), signingAddress: signing, status: 'proposed', createdAt: now() };
      arr('closingProposals').push(p);
      log(dealId, u.id, 'closing.proposed', 'closing', p.id, `${nameOf(u.id)} (${p.roleLabel}) proposed closing ${p.at.replace('T', ' ')} - ${placeText(p.location, p.officeId)}`);
      notify([deal.processorId], { kind: 'settlement', dealId, title: `${nameOf(u.id)} proposed a closing time for ${deal.street}${signing ? ` - Signing address: ${signing}` : ''}`, link: `#/deals/${dealId}/closing` }, u.id);
      save(); return clone(p);
    },
    async confirmClosing(dealId, { at, location, officeId, note, proposalId, closingManualStreet, closingManualCity, closingManualState, closingManualZip } = {}) {
      // John, Nov 4: the Processor, TC, Admins AND the Buyer Agent / Listing Agent on the file may schedule the closing. An agent confirms only
      // proposals from their own side (the only ones they can see); scheduledClosing.confirmedByRole records the capacity (typed, for reports).
      let u = needUser(); u = onDeal(u, dealId); const agentRole = isManager(u) ? null : (u.roles || [u.role]).find((r) => ['Buyer Agent', 'Listing Agent'].includes(r));
      if (!isManager(u) && !agentRole) fail('Only the processor, coordinator or an agent on the file can schedule the closing.');
      const d = d0(); const deal = d.deals.find((z) => z.id === dealId); let p = null;
      if (proposalId) { p = arr('closingProposals').find((z) => z.id === proposalId && z.dealId === dealId && (!agentRole || z.side === C.sideOf(agentRole))) || fail('Proposal not found.'); }
      const loc = locOk(location || (p && p.location));
      // Confirming a proposal keeps its office even when that office is no longer offered for new settlements (FF-101d).
      const off = location ? officeFor(deal, loc, officeId) : p ? (p.officeId ? officeFor(deal, loc, p.officeId, { keepExisting: true }) : officeFor(deal, loc, null)) : officeFor(deal, loc, officeId);
      const sc = { at: whenOk(at || (p && p.at), 'The closing'), location: loc, officeId: off, note: str(note, 500), confirmedBy: u.id, confirmedByRole: agentRole || u.role, confirmedAt: now(), proposalId: p ? p.id : null, settlementId: null };
      const typedHere = (loc === 'Typed address' || loc === 'Mobile notary') && closingManualStreet;   // mirrors supabase-adapter confirmClosing: any other place clears the typed address
      deal.closingManualStreet = typedHere ? str(closingManualStreet, 120) : ''; deal.closingManualCity = typedHere ? str(closingManualCity, 80) : ''; deal.closingManualState = typedHere ? str(closingManualState, 2).toUpperCase() : ''; deal.closingManualZip = typedHere ? str(closingManualZip, 10) : '';
      if (p) p.status = 'confirmed';
      // FF-063 (Janine, Nov 12): the other proposals on this file are declined (mirrors private.rpc_confirm_closing, migration 20261116150000)
      arr('closingProposals').forEach((z) => { if (z.dealId === dealId && z !== p && (z.status === 'proposed' || z.status === 'confirmed')) z.status = 'declined'; });
      deal.scheduledClosing = sc; deal.closingDate = sc.at.slice(0, 10);
      log(dealId, u.id, 'closing.confirmed', 'deal', dealId, `Closing scheduled for ${sc.at.replace('T', ' ')} - ${placeText(sc.location, sc.officeId)}${p ? ` (proposed by ${nameOf(p.proposedBy)})` : ''}`);
      notify(dealProfileIds(dealId), { kind: 'settlement', dealId, title: `Closing scheduled: ${sc.at.replace('T', ' ')} - ${placeText(sc.location, sc.officeId)} - ${deal.street}`, link: `#/deals/${dealId}/closing` }, u.id);
      save(); return { ...clone(sc), officeName: officeNameOf(d0(), sc.officeId) };
    },
    // ---------- E-sign: CLA's own signing (ESIGN-1) ----------
    ...esignMock(x),
  };
}
