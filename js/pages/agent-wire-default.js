/* MF-130: the agent's saved commission wire instructions, on My Agent Profile. Shown to an agent only. */
import { html, $, guard, toast } from '../ui.js?v=202611161500';
import { cleanWireDefault, wireDefaultSummary } from '../data/wire-default.js?v=202612080540';
import { wirePdfBlockHtml, mountWirePdfBlock } from './agent-wire-pdf.js?v=202612092000';

export function wireDefaultSectionHtml() {
  return html`<section class="card" data-wire-default-card>
    <h3>Commission wire instructions</h3>
    <p class="muted">Save your bank details once. When you choose Wire on a Commission information task, we ask "Send to the wire instructions previously provided?" and fill them in for you. Only you can see these. CLA Title sees what you submit on a Commission task. Your agent never sees CLA wire instructions.</p>
    <p class="muted" data-wire-default-state>Loading…</p>
    <form class="form-grid" data-wire-default-form novalidate>
      <label>Bank name<input name="bankName" maxlength="120" autocomplete="off" aria-label="Bank name"></label>
      <label>Name on the account<input name="accountName" maxlength="120" autocomplete="off" aria-label="Name on the account"></label>
      <label>Routing number (9 digits)<input name="routing" maxlength="9" inputmode="numeric" autocomplete="off" aria-label="Routing number"></label>
      <label>Account number<input name="account" maxlength="17" inputmode="numeric" autocomplete="off" aria-label="Account number"></label>
      <p class="err-text span2" data-wire-default-err role="alert" hidden></p>
      <div class="span2"><button class="m-btn" type="submit" data-wire-default-save>Save wire instructions</button> <button type="button" class="ghost" data-wire-default-clear hidden>Remove saved wire instructions</button></div>
    </form>
    ${wirePdfBlockHtml() /* FF-120 */}
  </section>`;
}

export async function mountWireDefaultSection(root, { api }) {
  const box = $('[data-wire-default-card]', root);
  if (!box || !api.getMyWireDefaultMasked) return;
  const form = $('[data-wire-default-form]', box); const state = $('[data-wire-default-state]', box); const err = $('[data-wire-default-err]', box); const clearBtn = $('[data-wire-default-clear]', box);
  const showErr = (m) => { err.textContent = m || ''; err.hidden = !m; };
  const paint = (d) => {
    state.textContent = d ? `Saved: ${wireDefaultSummary(d)}. Enter new details below and save to replace them.` : 'Nothing saved yet.';
    clearBtn.hidden = !d;
    ['bankName', 'accountName', 'routing', 'account'].forEach((k) => { form.elements[k].value = ''; });
  };
  mountWirePdfBlock(box, { api }).catch(() => {});   // FF-120: its one small read runs alongside the masked read below (not awaited)
  try { paint(await api.getMyWireDefaultMasked()); } catch (e) { state.textContent = 'Your saved wire instructions could not be loaded.'; }
  form.addEventListener('submit', guard(async (e) => {
    e.preventDefault(); showErr('');
    try {
      const v = cleanWireDefault({ bankName: form.elements.bankName.value, accountName: form.elements.accountName.value, routing: form.elements.routing.value, account: form.elements.account.value });
      await api.saveMyWireDefault(v); paint(await api.getMyWireDefaultMasked()); toast('Wire instructions saved');
    } catch (er) { showErr(er.message); }
  }));
  clearBtn.addEventListener('click', guard(async () => { showErr(''); await api.clearMyWireDefault(); paint(null); toast('Saved wire instructions removed'); }));
}
