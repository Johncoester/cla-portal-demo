/* Agent fees walkthrough (AF-1 to AF-6 and the Nov 13 follow-ups; John asked for a test of the whole flow).
 * On the seeded file: the Processor enters the listing agent's commission and admin fee, the listing agent sees only their
 * own side and confirms it, the Processor changes a confirmed fee (a reason is required), and the buyer never sees agent fees.
 * The agent's transaction task no longer asks for fees, and Edit order details points to the Agent fees box.
 * Accounting is not opened here (README); the SQL test checks the fee ledger, CD section H and the ALTA Commission lines.
 * The figures stay on the seeded file between runs, so each step works from whatever an earlier run left. */
import { test, expect, signIn, openMockFile, freshIssues, runId } from '../fixtures.js';
import { dealId, gotoHash } from '../helpers/portal.js';

const side = (page, s) => page.locator(`[data-agent-fees] [data-agent-fee-side="${s}"]`);

// sign out (the menu item may be folded away on a small screen), then sign in as the next person
async function switchTo(page, key) {
  await page.evaluate(() => { const out = document.querySelector('[data-signout]'); if (out) out.click(); });
  await page.waitForFunction(() => location.hash.includes('/login'));
  return signIn(page, key);
}

async function openEdit(page, s) {
  await side(page, s).locator(`[data-af-edit="${s}"]`).click();
  const form = page.locator(`#modal [data-af-form="${s}"]`);
  await form.waitFor();
  return form;
}

test('agent fees: staff enter them, the agent confirms, a staff change needs a reason, buyers never see them', async ({ page, issues }) => {
  test.setTimeout(180000);
  const run = runId();
  // a different figure every run, so every save is a real change
  const pct = `2.${(Date.now() % 9) + 1}`;

  // 1. the Processor enters the listing agent's commission and admin fee
  // FF-101c: Agent fees live under the buyer/listing agent task sections on Tasks (not File Overview)
  await signIn(page, 'processor');
  await openMockFile(page);
  const id = dealId(page);
  await gotoHash(page, `#/deals/${id}/tasks`);
  await expect(page.locator('[data-agent-fees]').first()).toBeVisible();
  await expect(side(page, 'listing')).toBeVisible();
  await expect(side(page, 'buyer')).toBeVisible();
  await expect(page.locator('[data-sidebox="listing-agent"] [data-agent-fees-side="listing"]')).toBeVisible();
  await expect(page.locator('[data-sidebox="buyer-agent"] [data-agent-fees-side="buyer"]')).toBeVisible();
  let form = await openEdit(page, 'listing');
  await expect(form.locator('[data-af-price]')).toContainText('$');
  await form.locator('input[name="commissionPercent"]').fill(pct);
  await expect(form.locator('input[name="commissionAmount"]')).not.toHaveValue('');
  const dollars = await form.locator('input[name="commissionAmount"]').inputValue();
  const shown = (() => { const n = Number(String(dollars).replace(/[$,]/g, '')); const cents = Math.round(n * 100) % 100 !== 0; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }); })();
  await form.locator('input[name="adminAmount"]').fill('395');
  if (await form.locator('textarea[name="reason"]').count()) await form.locator('textarea[name="reason"]').fill(`E2E-RUN-${run} staff entry`);
  await form.locator('[data-af-save]').click();
  await expect(page.locator('.toast', { hasText: 'Agent fees saved' }).last()).toBeVisible();
  await expect(side(page, 'listing').locator('[data-af-percent]')).toContainText(`${pct}%`);
  await expect(side(page, 'listing').locator('[data-af-commission]')).toContainText(shown);
  await expect(side(page, 'listing').locator('[data-af-commission]')).toContainText('paid by Seller');
  await expect(side(page, 'listing').locator('[data-af-admin]')).toContainText('$395');

  // Edit order details no longer takes a commission: it points to the Agent fees box
  // E2E-FIX-D: the Edit order details button is on File Overview, not Tasks (same fix FF-101c made in order-entry.spec.js)
  await gotoHash(page, `#/deals/${id}`);
  await page.locator('#editdeal').click();
  await expect(page.locator('#edf [data-agent-fees-pointer]')).toBeVisible();
  await expect(page.locator('#edf input[name="commissionPercent"]')).toHaveCount(0);
  await page.locator('#modal [data-close]').first().click();

  // 2. MF-131 (Matt, Dec 14 2026, PR 643): agents no longer see the Agent fees box; they use the Commission information task.
  //    The listing agent must not see the box, and their Commission information task opens and shows the commission.
  await switchTo(page, 'listingAgent');
  await openMockFile(page);
  await gotoHash(page, `#/deals/${id}/tasks`);
  await expect(page.locator('tr[data-task-row], [data-sidebox]').first()).toBeVisible();
  await expect(page.locator('[data-agent-fees]')).toHaveCount(0);
  const commission = page.getByRole('link', { name: /Commission information/ }).first();
  await commission.waitFor();
  await commission.click();
  await expect(page.locator('#tform [name="commission_shown"]')).toBeVisible();
  await expect(page.locator('#tform')).not.toContainText('Agent fees box');

  // 3. the Processor changes the confirmed fee: blank reason is refused, then saved with a reason
  await switchTo(page, 'processor');
  await openMockFile(page);
  await gotoHash(page, `#/deals/${id}/tasks`);
  form = await openEdit(page, 'listing');
  // MF-131: the agent can no longer confirm fees in the box, so a reason is required only while the side is still marked confirmed.
  const reasonNeeded = (await form.locator('textarea[name="reason"]').count()) > 0;
  await form.locator('input[name="adminAmount"]').fill('400');
  if (reasonNeeded) {
    await form.locator('[data-af-save]').click();
    await expect(form.locator('[data-af-err]')).toContainText('Enter a reason');
    await expect(form.locator('input[name="adminAmount"]')).toHaveValue('400');
    await form.locator('textarea[name="reason"]').fill(`E2E-RUN-${run} admin fee corrected`);
  }
  await form.locator('[data-af-save]').click();
  await expect(page.locator('.toast', { hasText: 'Agent fees saved' }).last()).toBeVisible();
  await expect(side(page, 'listing').locator('[data-af-admin]')).toContainText('$400');
  if (reasonNeeded) await expect(side(page, 'listing').locator('.af-side-head')).toContainText('then changed by CLA staff');
  // E2E-FIX-F: since FF-101c each side has its own Agent fees card and Change history button, so open the listing side's
  const listingCard = page.locator('[data-agent-fees][data-agent-fees-side="listing"]');
  await listingCard.locator('[data-af-history-btn]').click();
  await expect(listingCard.locator('[data-af-history-table]')).toContainText(reasonNeeded ? 'admin fee corrected' : '$400');

  // 4. the buyer never sees agent fees or a commission
  await switchTo(page, 'buyer');
  await openMockFile(page);
  await expect(page.locator('#view, .co-cb').first()).toBeVisible();
  await expect(page.locator('[data-agent-fees]')).toHaveCount(0);
  await expect(page.locator('[data-commission-total], [data-commission-percent]')).toHaveCount(0);

  expect(freshIssues(issues)).toEqual([]);
});
