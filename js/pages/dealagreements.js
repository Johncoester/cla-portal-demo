// Agreements tab (Matt, Oct 31): agents and clients acknowledge the Wire Fraud Warning, privacy notice and e-consent, each for themselves.
// CLA staff see who acknowledged what, and when. The wording is SAMPLE text until CLA supplies the final versions.
import { html, $$, guard, fmtDateTime, pill, toast } from '../ui.js?v=202611161500';
import { BUYER_WIRE_FRAUD as W, agreementsForViewer } from '../data/wire-fraud-buyer.js?v=202612172135';

// FF-037 / FF-057: Francis's buyer wording for the Wire Fraud Prevention Buyer Acknowledgment, laid out in the portal's look.
const buyerWireFraud = () => html`<div class="wf-buyer" data-wire-fraud-buyer>
  <div class="notice warn wf-warning" data-wf-warning role="note"><p><span aria-hidden="true">&#9888;</span> <strong>${W.warning.lead}</strong> ${W.warning.text}</p><p>${W.warning.closing}</p></div>
  <h4 class="wf-h"><span aria-hidden="true">&#128274;</span> ${W.policyTitle}</h4>
  <p data-wf-policy><strong>${W.policy}</strong></p>
  <table class="tbl wf-table" data-wf-table><thead><tr><th scope="col"><span aria-hidden="true">&#9989;</span> ${W.doHeading}</th><th scope="col"><span aria-hidden="true">&#10060;</span> ${W.neverHeading}</th></tr></thead>
    <tbody>${W.rows.map(([d, n]) => html`<tr><td data-label="${W.doHeading}">${d}</td><td data-label="${W.neverHeading}">${n}</td></tr>`)}</tbody></table>
  <h4 class="wf-h"><span aria-hidden="true">&#128222;</span> ${W.stopTitle}</h4>
  <ol class="wf-steps" data-wf-steps>${W.stopSteps.map((t) => html`<li>${t}</li>`)}</ol>
  <h4 class="wf-h">${W.ackTitle}</h4>
  <ul class="wf-ack" data-wf-ack>${W.ackBullets.map((t) => html`<li>${t}</li>`)}</ul></div>`;


export async function render({ api, deal, refresh, go, user }) {
  const r = agreementsForViewer(user, await api.listAgreements(deal.id));
  const askFor = (a) => r.needed && !(r.wireAwarenessHidden && a.code === 'wire_fraud');   // MF-169: no wire awareness checkbox for agents / TCs
  const card = (a) => html`<div class="card" data-agreement="${a.code}"><div class="deal-card-head"><h3>${a.title}</h3>${a.myAck ? pill('Acknowledged.', 'ok') : askFor(a) ? pill('Please read and acknowledge.', 'warn') : ''}</div>
    ${a.buyerWording ? buyerWireFraud() : html`<p>${a.body}</p>`}
    ${a.myAck ? html`<p class="muted small done-by">You acknowledged this on ${fmtDateTime(a.myAck.at)} (as ${a.myAck.roleLabel}).</p>`
      : askFor(a) ? html`<form class="ackf" data-code="${a.code}"><label class="check"><input type="checkbox" name="read" required> I have read and understand the ${a.title}.</label>
        <button class="m-btn" type="submit">Acknowledge</button></form>` : ''}</div>`;
  const staffTable = r.people ? html`<div class="box-title"><h2><span class="h-ico"></span>Who has acknowledged</h2></div>
    ${r.people.length ? html`<table class="tbl striped" id="ack-status"><thead><tr><th>Person</th><th>Role on this file</th>${r.agreements.map((a) => html`<th>${a.title}</th>`)}</tr></thead><tbody>
      ${r.people.map((p) => html`<tr><td>${p.name}</td><td>${p.roleLabel}</td>${r.agreements.map((a) => html`<td>${p.acks[a.code] ? html`<span class="ok-text">&#10003;</span> ${fmtDateTime(p.acks[a.code].at)}` : html`<span class="muted">Not yet.</span>`}</td>`)}</tr>`)}</tbody></table>`
      : html`<p class="muted">No agents or clients with a portal login on this file yet.</p>`}` : '';
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Agreements</h2></div>
    <p class="muted small">Sample wording on CLA Portal Live Test: CLA Title supplies the final text.${r.needed ? ' Each person on the file acknowledges for themselves; agents cannot acknowledge for their clients.' : ''}</p>
    ${staffTable}${r.agreements.map(card)}`;
  return { title: 'Agreements', crumbs: [['Agreements']], body, mount(root) {
    // MF-103 (Matt, Dec 2): the SELLER who just acknowledged the last agreement goes straight to My Tasks (no button). Buyers, agents and staff stay here as before.
    $$('form.ackf', root).forEach((f) => f.addEventListener('submit', guard(async (e) => { e.preventDefault(); const lastOne = $$('form.ackf', root).length === 1;
      await api.acknowledgeAgreement(deal.id, f.dataset.code);
      // MF-152: a buyer or seller whose last agreement was their last to-do is told everything is completed and goes to the Overview.
      if (lastOne && user && user.accountRole && typeof go === 'function') {
        const co = await import('./client-overview.js?v=202612221550');
        if (co.isPureClient(user) && (await co.clientTodoLeft(api, deal, user).catch(() => 1)) === 0) { toast(co.ALL_TASKS_DONE); go(`/deals/${deal.id}?alldone=1`); return; }
      }
      if (lastOne && user && typeof go === 'function' && (await import('./client-overview.js?v=202612221550')).isPureSeller(user)) { toast('Thank you. Your agreements are done. Here are your tasks.'); go(`/deals/${deal.id}/tasks?mine=1`); return; }
      toast('Thank you. Your acknowledgement is recorded.'); refresh(); })));
  } };
}
