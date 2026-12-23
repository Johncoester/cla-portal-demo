/* MF-127 (Matt, Dec 6 2026): the agent can type their commission amount on the Commission information task.
 * Buyer Agent types 1234.56, saves, reloads, and it persists and shows in Agent fees; 'abc' and -5 each show the exact
 * error text and keep what was typed; the same save as Listing Agent; Processor can now overwrite the box (MF-174, PR 705).
 * Original amounts are restored at the end, pass or fail. Uses the seeded fake file MD-26-99001, never a real order. */
import { test, expect, signIn, openMockFile, freshIssues, runId } from '../fixtures.js';
import { dealId, gotoHash } from '../helpers/portal.js';
import { SEED_FILE } from '../helpers/people.js';
import { COMMISSION_AMOUNT_ERROR } from '../../../js/data/commission-task-edit.js';

test.describe.configure({ mode: 'serial' });

const side = (page, s) => page.locator(`[data-agent-fees] [data-agent-fee-side="${s}"]`);

async function switchTo(page, key) {
  await page.evaluate(() => { const out = document.querySelector('[data-signout]'); if (out) out.click(); });
  await page.waitForFunction(() => location.hash.includes('/login'));
  return signIn(page, key);
}

async function openCommissionTask(page) {
  await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
  const link = page.getByRole('link', { name: /Commission information/ }).first();
  await link.waitFor();
  await link.click();
  await page.locator('#tform [name="commission_shown"]').waitFor();
  return page.locator('#tform [name="commission_shown"]');
}

async function waitSettled(page) {
  await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]'));
}

function shownMoney(n) {
  const num = Number(n);
  const cents = Math.round(num * 100) % 100 !== 0;
  return '$' + num.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

// Restore through the Processor's Agent fees box so a failed mid-run still puts the seed file back.
async function restoreSide(page, s, original) {
  await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
  await expect(page.locator('[data-agent-fees]').first()).toBeVisible();
  const card = side(page, s);
  if (!(await card.count())) return;
  await card.locator(`[data-af-edit="${s}"]`).click();
  const form = page.locator(`#modal [data-af-form="${s}"]`);
  await form.waitFor();
  const amount = form.locator('input[name="commissionAmount"]');
  if (original == null || original === '') {
    await amount.fill('0');
  } else {
    await amount.fill(String(original));
  }
  const reason = form.locator('textarea[name="reason"]');
  if (await reason.count()) await reason.fill(`E2E-RUN-${run} MF-127 restore`);
  await form.locator('[data-af-save]').click();
  const check = page.locator('#modal [data-af-check]');
  if (await check.count()) await check.locator('[data-af-confirm]').click();
  await expect(page.locator('.toast', { hasText: /Agent fees saved|saved and confirmed/ }).last()).toBeVisible();
}

const run = runId();
const originals = { buyer: null, listing: null };
let fileLabel = SEED_FILE;

test('MF-127: agent types the commission on the task; bad amounts show the exact error before a save', async ({ page, issues }) => {
  test.setTimeout(240000);
  try {
    await signIn(page, 'buyerAgent');
    await openMockFile(page);
    fileLabel = (await page.locator('[data-op-order-no]').textContent().catch(() => '')) || SEED_FILE;
    console.log(`MF-127 commission checks use ${SEED_FILE} (${fileLabel.trim()})`);
    const buyerBox = await openCommissionTask(page);
    await expect(buyerBox).toBeEditable();
    originals.buyer = (await buyerBox.inputValue()).trim();

    await buyerBox.fill('1234.56');
    await page.locator('#tform button[data-mode="save"]').click();
    await expect(page.locator('.toast', { hasText: 'Progress saved' }).last()).toBeVisible();
    await page.reload();
    await waitSettled(page);
    const buyerBox2 = await openCommissionTask(page);
    await expect(buyerBox2).toHaveValue(/1,234\.56|1234\.56/);
    // MF-131 (Matt, Dec 14 2026, PR 643): agents no longer see the Agent fees box. The saved amount is checked on the agent's own
    // Commission information task (the reload check above), the box is checked to be gone for the agent, and the Processor's box shows the amount.
    await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
    await expect(page.locator('tr[data-task-row], [data-sidebox]').first()).toBeVisible();
    await expect(page.locator('[data-agent-fees]')).toHaveCount(0);
    await switchTo(page, 'processor');
    await openMockFile(page);
    await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
    await expect(side(page, 'buyer').locator('[data-af-commission]')).toContainText(shownMoney(1234.56));
    await switchTo(page, 'buyerAgent');
    await openMockFile(page);

    const errBox = await openCommissionTask(page);
    await errBox.fill('abc');
    await errBox.blur();
    await expect(page.locator('#tform .fld[data-k="commission_shown"] .ferr')).toHaveText(COMMISSION_AMOUNT_ERROR);
    await expect(errBox).toHaveValue('abc');
    await page.locator('#tform button[data-mode="save"]').click();
    await expect(page.locator('#tform .fld[data-k="commission_shown"] .ferr')).toHaveText(COMMISSION_AMOUNT_ERROR);
    await expect(errBox).toHaveValue('abc');
    await expect(page.locator('.toast', { hasText: 'Progress saved' })).toHaveCount(0);

    await errBox.fill('-5');
    await page.locator('#tform button[data-mode="save"]').click();
    await expect(page.locator('#tform .fld[data-k="commission_shown"] .ferr')).toHaveText(COMMISSION_AMOUNT_ERROR);
    await expect(errBox).toHaveValue('-5');
    await expect(page.locator('.toast', { hasText: 'Progress saved' })).toHaveCount(0);

    await switchTo(page, 'listingAgent');
    await openMockFile(page);
    const listBox = await openCommissionTask(page);
    await expect(listBox).toBeEditable();
    originals.listing = (await listBox.inputValue()).trim();
    await listBox.fill('2345.67');
    await page.locator('#tform button[data-mode="save"]').click();
    await expect(page.locator('.toast', { hasText: 'Progress saved' }).last()).toBeVisible();
    await page.reload();
    await waitSettled(page);
    const listBox2 = await openCommissionTask(page);
    await expect(listBox2).toHaveValue(/2,345\.67|2345\.67/);
    await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
    await expect(page.locator('tr[data-task-row], [data-sidebox]').first()).toBeVisible();
    await expect(page.locator('[data-agent-fees]')).toHaveCount(0);   // MF-131: no Agent fees box for the Listing Agent either

    await switchTo(page, 'processor');
    await openMockFile(page);
    const procBox = await openCommissionTask(page);
    // MF-174 (Matt, Dec 22 2026, PR 705): CLA staff who may change Agent fees, including the Processor, can now overwrite
    // Commission ($) on this task. The old MF-127 check (Processor sees a read-only box) no longer matches the intended behaviour.
    await expect(procBox).toBeEditable();
    await expect(procBox).not.toHaveAttribute('readonly', '');
    await expect(page.locator('#tform [data-commission-hint="edit"]')).toBeVisible();
    await expect(page.locator('#tform [data-commission-hint="readonly"]')).toHaveCount(0);

    expect(freshIssues(issues)).toEqual([]);
  } finally {
    try {
      const hash = await page.evaluate(() => location.hash);
      if (!hash.includes('/login')) {
        await page.evaluate(() => { const out = document.querySelector('[data-signout]'); if (out) out.click(); });
        await page.waitForFunction(() => location.hash.includes('/login'));
      }
      await signIn(page, 'processor');
      await openMockFile(page);
      if (originals.buyer != null) await restoreSide(page, 'buyer', originals.buyer);
      if (originals.listing != null) await restoreSide(page, 'listing', originals.listing);
    } catch (e) {
      console.log('MF-127 restore failed: ' + (e && e.message ? e.message : e));
      throw e;
    }
  }
});
