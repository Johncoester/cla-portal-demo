import { test, expect, signIn, openMockFile, freshIssues, runId, onTest } from '../fixtures.js';
import { advance, dealId, gotoHash, officeToday } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';

test('Place Order, edit details, parties, referral source, and the file-number prefix', async ({ page, issues }) => {
  test.setTimeout(120000);
  const run = runId();
  const buyer = `Zzqe2e${run.slice(-4)} Buyer`;
  const seller = `Zzqe2e${run.slice(-4)} Seller`;
  await signIn(page, 'processor');
  await page.goto('/#/orders/new');
  await page.locator('#nof').waitFor();
  await expect(page.locator('h2.page-title')).toContainText('Place Order');

  // The hosted check uses the office day. A UTC runner is already on the next calendar day after 7 PM Eastern.
  await page.locator('[data-wiz-step="transaction"] input[name="openDate"]').fill(officeToday());
  await advance(page, 'property');
  const parcel = `E2E-${run.slice(-6)}`;
  await page.locator('[data-wiz-step="property"] input[name="street"]').fill(`100 E2E Test File ${run}`);
  await page.locator('[data-wiz-step="property"] input[name="city"]').fill('Alexandria');
  await page.locator('[data-wiz-step="property"] select[name="state"]').selectOption('VA');
  await page.locator('[data-wiz-step="property"] input[name="zip"]').fill('22314');
  await page.locator('[data-wiz-step="property"] input[name="parcelId"]').fill(parcel);

  await advance(page, 'parties');
  const buyerRow = page.locator('[data-multi="Client-Buyer"] [data-party-row="1"]');
  const buyerBox = buyerRow.locator('.picker-q');
  await buyerBox.fill(buyer);
  await buyerBox.press('Enter');
  await expect(buyerRow.locator('[data-chosen]')).toContainText('Selected:');
  const buyerSource = buyerRow.locator('input[name="referralSource"]');
  await expect(buyerSource).toBeEnabled();
  await buyerSource.check();
  const sellerRow = page.locator('[data-multi="Client-Seller"] [data-party-row="1"]');
  const sellerBox = sellerRow.locator('.picker-q');
  await sellerBox.fill(seller);
  await sellerBox.press('Enter');
  await expect(sellerRow.locator('[data-chosen]')).toContainText('Selected:');
  await expect(page.locator('[data-multi="Client-Buyer"] [data-party-row="2"]')).toBeVisible();
  await expect(page.locator('[data-multi="Client-Seller"] [data-party-row="2"]')).toBeVisible();

  await advance(page, 'loan');
  await expect(page.locator('[data-wiz-step="loan"] [data-earnest-commission]')).toBeVisible();
  // Agent fees at file opening (Nov 13): the listing agent's commission is typed as a %, the $ fills in from the purchase price
  await page.locator('[data-wiz-step="loan"] input[name="purchasePrice"]').fill('400,000');
  await page.locator('[data-wiz-step="loan"] input[name="af.listing.percent"]').fill('3');
  await expect(page.locator('[data-wiz-step="loan"] input[name="af.listing.amount"]')).toHaveValue('$12,000.00');
  await page.locator('[data-wiz-step="loan"] input[name="af.buyer.admin"]').fill('395');
  await advance(page, 'agents');
  // MF-121 (Dec 8): a Transaction coordinator box under each agent card. The box under the buyer agent is the
  // buyer agent's coordinator, so there is no "Which agent are they linked to?" choice any more.
  const buyerTcName = `Zzqe2e${run.slice(-4)} BuyerTC`;
  const agentName = `Zzqe2e${run.slice(-4)} Agent`;
  await page.locator('[data-agent-card="Buyer Agent"] [data-dir-field="person"]').fill(agentName);
  const buyerTc = page.locator('[data-agent-tc="Buyer Agent TC"]');
  await expect(buyerTc.locator('[data-dir-field="person"]')).toBeVisible();
  await expect(page.locator('[data-agent-tc="Listing Agent TC"] [data-dir-field="person"]')).toBeVisible();
  await expect(page.locator('[data-agent-tc="Transaction coordinator"]')).toHaveCount(0);
  await buyerTc.locator('[data-dir-field="person"]').fill(buyerTcName);
  await buyerTc.locator('[data-dir-field="email"]').fill(`zzqe2e${run.slice(-4)}-buyertc@example.test`);
  await buyerTc.locator('[data-dir-field="phone"]').fill('301-555-0142');
  await expect(page.locator('[data-tc-which]')).toHaveCount(0);
  await advance(page, 'team');
  await expect(page.locator('[data-wiz-step="team"] input[name="closerName"]')).toBeVisible();
  // FF-092: salespeople are a search box with chips. The checkbox list is gone. The saved field is still salesIds.
  // Sam Demo is a demo user, so the non-demo E2E Processor never sees that name. On TEST the salesperson is E2E Salesperson.
  const salesName = targetMode() === 'test' ? 'E2E Salesperson' : 'Sam';
  const salesBox = page.locator('[data-sales-multi] .picker-q');
  await expect(page.locator('[data-sales-picker] legend')).toHaveText('Salespeople on this order');
  await expect(salesBox).toHaveAttribute('role', 'combobox');
  await expect(page.locator('[data-wiz-step="team"] input[type="checkbox"][name="salesIds"]')).toHaveCount(0);
  await salesBox.fill('zzzz-not-a-person');
  await expect(page.locator('[data-sales-multi] [data-none]')).toContainText('No match');
  await salesBox.fill(salesName);
  await expect(page.locator('#sales-people-list [role="option"]').first()).toContainText(salesName);
  await salesBox.press('Enter');
  await expect(page.locator('[data-sales-chip]')).toContainText(salesName);
  await page.locator('[data-sales-remove]').click();
  await expect(page.locator('[data-sales-chip]')).toHaveCount(0);
  await salesBox.fill(salesName);
  await salesBox.press('Enter');
  await expect(page.locator('[data-sales-values] input[name="salesIds"]')).toHaveCount(1);
  await page.locator('[data-wiz-step="team"] textarea[name="notes"]').fill(`E2E-RUN-${run}`);
  await advance(page, 'review');
  await page.locator('[data-place-order]').click();
  const err = page.locator('.toast.err');
  await page.locator('[data-op-order-no]').waitFor({ timeout: 20000 }).catch(async () => {
    throw new Error((await err.count()) ? await err.innerText() : 'Place Order did not open the new file');
  });

  const number = (await page.locator('[data-op-order-no]').innerText()).match(/([A-Z]{2})-(\d{2})-(\d+)/);
  expect(number, 'file number missing').toBeTruthy();
  expect(number[1]).toBe('VA');
  console.log(`E2E placed file ${number[0]}`);
  await expect(page.locator('[data-parties]')).toContainText(buyer);
  await expect(page.locator('[data-parties]')).toContainText(seller);
  await expect(page.locator('[data-parties]')).toContainText(buyerTcName);
  await expect(page.locator('[data-party="Transaction coordinator"]')).toContainText(buyerTcName);
  await expect(page.locator('[data-file-address]')).toContainText('100 E2E Test File');
  await expect(page.locator('[data-file-order]')).toContainText(number[0]);
  await expect(page.locator('[data-order-header]')).toContainText('Settlement date');
  await expect(page.locator('[data-file-identity]')).toHaveCount(0);
  await expect(page.locator('[data-emd-box]')).toHaveCount(0);
  await expect(page.locator('[data-earnest-commission]')).toHaveCount(0);
  await expect(page.locator('[data-wire-box]')).toHaveCount(0);
  await expect(page.locator('[data-settlement-section]')).toHaveCount(0);
  await expect(page.locator('[data-order-contacts]')).toHaveCount(0);
  await expect(page.locator('[data-closing-date]')).toHaveCount(0);
  await expect(page.locator('[data-nav-closing-date]')).toBeVisible();
  await expect(page.locator('[data-status-bar]')).toBeVisible();
  // FF-101c: Place Order figures show as Agent fees under the agent task sections on Tasks
  const placedId = dealId(page);
  await gotoHash(page, `#/deals/${placedId}/tasks`);
  await expect(page.locator('[data-sidebox="listing-agent"] [data-agent-fees] [data-agent-fee-side="listing"] [data-af-percent]')).toContainText('3%');
  await expect(page.locator('[data-sidebox="listing-agent"] [data-agent-fees] [data-agent-fee-side="listing"] [data-af-commission]')).toContainText('$12,000');
  await expect(page.locator('[data-sidebox="listing-agent"] [data-agent-fees] [data-agent-fee-side="listing"] [data-af-commission]')).toContainText('paid by Seller');
  await expect(page.locator('[data-sidebox="buyer-agent"] [data-agent-fees] [data-agent-fee-side="buyer"] [data-af-admin]')).toContainText('$395');
  await gotoHash(page, `#/deals/${placedId}`);

  await page.locator('#editdeal').click();
  await expect(page.locator('#edf input[name="parcelId"]')).toHaveValue(parcel);
  await expect(page.locator('#edf [data-closer-input]')).toBeVisible();
  await page.locator('#edf select[name="state"]').selectOption('FL');
  await page.locator('#edf input[name="city"]').fill('Miami');
  await page.locator('#edf input[name="purchasePrice"]').fill('450000');
  await page.locator('#edf button[type="submit"]').click();
  await expect(page.locator('.toast', { hasText: 'Order saved' })).toBeVisible();
  await expect(page.locator('[data-op-address]')).toContainText('Miami');
  await expect(page.locator('[data-op-order-no]')).toContainText(`FL-${number[2]}-${number[3]}`);
  await expect(page.locator('[data-oh-purchase]')).toContainText('450,000');
  await page.reload();
  await expect(page.locator('[data-op-order-no]')).toContainText(`FL-${number[2]}-${number[3]}`);
  await expect(page.locator('[data-op-address]')).toContainText('Miami');
  await expect(page.locator('[data-oh-purchase]')).toContainText('450,000');

  // MF-082 (PR 477) replaced the Source of business radios with a select that is already on the
  // File Overview for a Processor (the parties list is in edit mode when runsOrders is true).
  const sourceSel = page.locator('select[data-referral-source-select]');
  await expect(sourceSel).toBeVisible();
  const buyerOpt = sourceSel.locator('option[value^="buyer:"]').first();
  await expect(buyerOpt, 'no buyer Source of business option on the new file').toHaveCount(1);
  const buyerVal = await buyerOpt.getAttribute('value');
  if ((await sourceSel.inputValue()) !== buyerVal) {
    await sourceSel.selectOption(buyerVal);
    await expect(page.locator('.toast', { hasText: 'Source of business saved' })).toBeVisible();
  }
  await expect(page.locator('[data-source-of-business]')).toContainText(/Buyer/i);
  await page.reload();
  await expect(page.locator('[data-source-of-business]')).toContainText(/Buyer/i);
  await expect(page.locator('select[data-referral-source-select]')).toHaveValue(buyerVal);

  await page.locator('#statussel').selectOption('Cancelled');
  await expect(page.locator('.toast', { hasText: 'Status updated' })).toBeVisible();
  expect(freshIssues(issues)).toEqual([]);
});

test('a contact edit persists and does not report a blank email as saved', async ({ page, issues }) => {
  onTest('FF-NEW-2');
  await signIn(page, 'processor');
  await openMockFile(page);
  const id = targetMode() === 'test' ? dealId(page) : 'deal-1';
  await gotoHash(page, `#/deals/${id}/contacts`);
  const who = targetMode() === 'test' ? 'E2E Seller' : 'Sally Seller';
  const row = page.locator('tr', { hasText: who }).first();
  await row.waitFor();
  const before = (await row.innerText());
  await row.locator('[data-edit]').click();
  const email = page.locator('#ecf input[name="email"]');
  const company = page.locator('#ecf input[name="company"]');
  const storedEmail = await email.inputValue();
  const storedCompany = await company.inputValue();
  expect(storedEmail).toMatch(/@/);
  const token = `E2E Co ${runId().slice(-4)}`;
  try {
    await company.fill(token);
    await page.locator('#ecf button[type="submit"]').click();
    const saved = page.locator('.toast', { hasText: 'Contact saved' });
    const failed = page.locator('.toast.err, #ecf');
    await expect(saved.or(failed)).toBeVisible();
    if (await page.locator('.toast.err').count()) {
      throw new Error(await page.locator('.toast.err').innerText());
    }
    await expect(saved).toBeVisible();
    await page.reload();
    const again = page.locator('tr', { hasText: who }).first();
    await expect(again).toContainText(token);
    await expect(again).toContainText(storedEmail);
    expect(before).toBeTruthy();
  } finally {
    if (await page.locator('#modal').count()) await page.locator('#modal [data-close]').first().click().catch(() => {});
    const back = page.locator('tr', { hasText: who }).first();
    if (await back.count()) {
      await back.locator('[data-edit]').click();
      await page.locator('#ecf input[name="company"]').fill(storedCompany);
      await page.locator('#ecf input[name="email"]').fill(storedEmail);
      await page.locator('#ecf button[type="submit"]').click().catch(() => {});
    }
  }
  expect(freshIssues(issues)).toEqual([]);
});
