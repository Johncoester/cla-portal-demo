import { expect, signIn } from '../fixtures.js';
import { dealId } from './portal.js';

/* Shared by the Matt-queue specs (MF-121 to MF-132). Fake data only. */

export const AGENTS = [['buyerAgent', 'Buyer Agent'], ['listingAgent', 'Listing Agent']];

/* Go to a hash route that is not a file tab (gotoHash only knows file tabs) and wait for a marker on the page. */
export async function goTo(page, hash, ready) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  if (ready) await page.locator(ready).first().waitFor();
}

export async function waitSettled(page) {
  await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]'));
}

/* Sign out and sign in as someone else on the same page. A shell with no sign out button gets its stored session cleared instead. */
export async function switchTo(page, key) {
  if (await page.locator('[data-signout]').count()) {
    await page.evaluate(() => { const b = document.querySelector('[data-signout]'); if (b) b.click(); });
    await page.waitForFunction(() => location.hash.includes('/login'));
  } else {
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto('/#/login');
    await page.reload();
  }
  return signIn(page, key);
}

/* The "Commission information" task of whoever is signed in. Returns the task page's hash. */
export async function openCommissionTask(page) {
  await page.evaluate((h) => { location.hash = h; }, `#/deals/${dealId(page)}/tasks`);
  const link = page.getByRole('link', { name: /Commission information/ }).first();
  await link.waitFor();
  await link.click();
  await page.locator('#tform [name="commission_shown"]').waitFor();
  return new URL(page.url()).hash;
}

/* The agent's own profile form on My Agent Profile. */
export async function openAgentProfile(page) {
  await goTo(page, '#/profile', '[data-agent-form]');
  await waitSettled(page);
  const form = page.locator('[data-agent-form]');
  await expect(page.locator('h2', { hasText: 'My Agent Profile' })).toBeVisible();
  return form;
}

export const OFFICE_FIELDS = ['street', 'city', 'state', 'zip'];

export async function readOffice(form) {
  const out = {};
  for (const k of OFFICE_FIELDS) out[k] = await form.locator(`[name="${k}"]`).inputValue();
  return out;
}

/* Type the office address and press the Save button (not auto-save), so the result is one clear toast. */
export async function saveOffice(page, form, addr) {
  for (const k of OFFICE_FIELDS) await form.locator(`[name="${k}"]`).fill(addr[k] || '');
  // NG-13 (row 696): Brokerage name and License number are required on My Agent Profile. The seeded E2E agents on TEST can
  // have either blank, which would block this save, so fill a placeholder when one is empty. Values already there are kept.
  for (const [name, placeholder] of [['brokerage', 'E2E Brokerage'], ['licenseNumber', 'E2E-LIC-0001']]) {
    const field = form.locator(`input[name="${name}"]`);
    if ((await field.count()) && !(await field.inputValue()).trim()) await field.fill(placeholder);
  }
  await form.locator('[data-agent-submit]').click();
  await expect(page.locator('.toast', { hasText: 'Profile saved' }).last()).toBeVisible();
}
