/* MF-129 (Matt Landsberg, Portal Feedback Dec 6 2026): when FedEx overnight is
 * chosen for a commission payout, offer "Use the Broker address" from the
 * agent's profile office street / city / state / ZIP (getMyAgentProfile).
 * If that address is missing, point the agent to Profile. No SQL. */

export function brokerMailAddress(profile) {
  if (!profile) return null;
  const street = String(profile.street || '').trim();
  const city = String(profile.city || '').trim();
  const state = String(profile.state || '').trim();
  const zip = String(profile.zip || '').trim();
  if (!street || !city || !state || !zip) return null;
  return { street, city, state, zip };
}

export function brokerMailPrompt(profile) {
  const addr = brokerMailAddress(profile);
  if (addr) return { type: 'fill', addr };
  if (profile) return { type: 'hint' };
  return { type: 'hide' };
}

export function fillMailFromBroker(form, addr) {
  if (!form || !addr) return false;
  const set = (name, val) => {
    const el = form.querySelector(`[name="${name}"]`);
    if (!el) return;
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  set('mail_street', addr.street);
  set('mail_city', addr.city);
  set('mail_state', addr.state);
  set('mail_zip', addr.zip);
  return true;
}

export function isFedExOvernightPayout(form) {
  const el = form && form.querySelector('[name="payout_method"]');
  return !!(el && el.value === 'FedEx overnight');
}
