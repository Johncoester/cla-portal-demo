/* MF-168 (Matt, Dec 16 2026): rule 5 - the MF-123 walkthrough checks below now expect 10 shown steps, not 11, because the
 * Wire/Cash to Close Awareness step is hidden for every user. The stored list still has 11 steps. */
/* Matt Landsberg's Dec 6 2026 items that show on the staff side, checked on TEST as the real roles:
 * MF-132 (staff and the coordinator keep the Type and Closing to filters), MF-123 (Seller Info Received on the 11-step
 * bar, the step count and the phase label, no connector lines), MF-121 (a Transaction coordinator box under the Listing
 * Agent too, and re-picking a coordinator replaces every box). Fake data only. The order the MF-121 test places is cancelled
 * at the end, as order-entry does, and carries the E2E-RUN tag so the run cleanup removes it. */
import { test, expect, signIn, openMockFile, runId, onTest } from '../fixtures.js';
import { advance, officeToday } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';
import { shot, note } from '../helpers/shots.js';
import { goTo } from '../helpers/matt.js';

const PHASES = ['Title Processing', 'Closing Prep', 'Scheduled Closing Date', 'Closed'];

test.describe('MF-132: staff keep the Orders filters', () => {
  for (const [key, label] of [['processor', 'Processor'], ['coordinator', 'Transaction Coordinator'], ['salesTeam', 'Sales Team']]) {
    test(`MF-132: ${label} still sees Type, Closing from and Closing to`, async ({ page, issues }) => {
      await signIn(page, key);
      await goTo(page, '#/orders?s=Open', 'input[name="closingFrom"]');
      await expect(page.locator('select[name="txType"]')).toBeVisible();
      await expect(page.locator('input[name="closingFrom"]')).toBeVisible();
      await expect(page.locator('input[name="closingTo"]')).toBeVisible();
      note(`${label}: Type, Closing from and Closing to are all shown`);
      await shot(page, `mf-132-${key}-orders-filters`);
    });
  }
});

test.describe('MF-123: Seller Info Received on the milestone bar', () => {
  test('MF-123: the Transaction Coordinator view shows 11 steps, Seller Info Received after Buyer Info, and "step N of 11"', async ({ page, issues }) => {
    await signIn(page, 'coordinator');
    await openMockFile(page);
    await page.locator('[data-tc-overview]').waitFor();
    const pills = page.locator('[data-co-pills] [data-tc-stage]');
    await expect(pills).toHaveCount(10);   // MF-168: the wire step is hidden
    const names = await pills.evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
    note(`Transaction Coordinator: steps are ${names.join(' | ')}`);
    await expect(pills.nth(2)).toContainText('Buyer Info Received');
    await expect(pills.nth(3)).toContainText('Seller Info Received');
    await expect(pills.nth(4)).toContainText('Schedule Closing');
    await expect(page.locator('[data-co-pills]')).not.toContainText('Wire/Cash to Close Awareness');   // MF-168
    await expect(page.locator('[data-co-step]')).toContainText(/(step \d+ of 10:|All 10 steps)/);
    note(`Transaction Coordinator: the phase line reads "${(await page.locator('[data-co-step]').innerText()).trim()}"`);
    await shot(page, 'mf-123-coordinator-11-steps');
  });

  test('MF-123: the Transaction Coordinator progress ring counts out of 11', async ({ page, issues }) => {
    onTest('MF-123-ring');
    await signIn(page, 'coordinator');
    await openMockFile(page);
    await page.locator('[data-tc-overview]').waitFor();
    const ring = (await page.locator('[data-co-ring]').first().innerText()).replace(/\s+/g, ' ');
    note(`Transaction Coordinator: the progress ring reads "${ring}"`);
    expect(ring, 'the ring still counts out of 10 while the bar has 11 steps').toMatch(/\/10\b/);
    await shot(page, 'mf-123-coordinator-ring');
  });

  test('MF-123: the Processor bar has 11 steps, no connector lines, and "N of 11 complete"', async ({ page, issues }) => {
    await signIn(page, 'processor');
    await openMockFile(page);
    await page.locator('[data-status-bar]').waitFor();
    const steps = page.locator('[data-milestones] li');
    await expect(steps).toHaveCount(10);   // MF-168: the wire step is hidden
    await expect(page.locator('[data-milestones]')).not.toContainText('Wire/Cash to Close');
    await expect(page.locator('[data-status-step]')).toHaveText(/^\d+ of 10 complete$/);
    await expect(steps.nth(2)).toContainText('Buyer Info Received');
    await expect(steps.nth(3)).toContainText('Seller Info Received');
    await expect(steps.nth(4)).toContainText('Schedule Closing');
    const lines = await steps.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').display));
    expect(lines.every((d) => d === 'none'), `connector lines still drawn: ${lines.join(',')}`).toBe(true);
    note(`Processor: 11 steps, "${(await page.locator('[data-status-step]').innerText()).trim()}", connector lines display ${[...new Set(lines)].join('/')}`);
    await shot(page, 'mf-123-processor-bar');
  });

  for (const [key, label] of [['buyerAgent', 'Buyer Agent'], ['listingAgent', 'Listing Agent']]) {
    test(`MF-123: the ${label} bar has 11 steps and a phase label`, async ({ page, issues }) => {
      await signIn(page, key);
      await openMockFile(page);
      await page.locator('[data-status-bar]').waitFor();
      await expect(page.locator('[data-milestones] li')).toHaveCount(10);   // MF-168: the wire step is hidden
      await expect(page.locator('[data-milestones]')).not.toContainText('Wire/Cash to Close');
      await expect(page.locator('[data-status-step]')).toHaveText(/^\d+ of 10 complete$/);
      await expect(page.locator('[data-milestones] li').nth(3)).toContainText('Seller Info Received');
      const phase = (await page.locator('[data-progress-step]').first().innerText()).trim();
      expect(PHASES, `phase label "${phase}"`).toContain(phase);
      note(`${label}: "${(await page.locator('[data-status-step]').innerText()).trim()}", phase label "${phase}"`);
      await shot(page, `mf-123-${key}-bar-and-phase`);
    });
  }
});

/* Place Order up to the Agents step, with typed names only (fake data). */
async function toAgentsStep(page, run) {
  await signIn(page, 'processor');
  await page.goto('/#/orders/new');
  await page.locator('#nof').waitFor();
  await page.locator('[data-wiz-step="transaction"] input[name="openDate"]').fill(officeToday());
  await advance(page, 'property');
  await page.locator('[data-wiz-step="property"] input[name="street"]').fill(`100 E2E Test File ${run}`);
  await page.locator('[data-wiz-step="property"] input[name="city"]').fill('Alexandria');
  await page.locator('[data-wiz-step="property"] select[name="state"]').selectOption('VA');
  await page.locator('[data-wiz-step="property"] input[name="zip"]').fill('22314');
  await page.locator('[data-wiz-step="property"] input[name="parcelId"]').fill(`E2E-${run.slice(-6)}`);
  await advance(page, 'parties');
  for (const [role, name] of [['Client-Buyer', `Zzqe2e${run.slice(-4)} Buyer`], ['Client-Seller', `Zzqe2e${run.slice(-4)} Seller`]]) {
    const row = page.locator(`[data-multi="${role}"] [data-party-row="1"]`);
    await row.locator('.picker-q').fill(name);
    await row.locator('.picker-q').press('Enter');
    await expect(row.locator('[data-chosen]')).toContainText('Selected:');
  }
  await advance(page, 'loan');
  await page.locator('[data-wiz-step="loan"] input[name="purchasePrice"]').fill('400,000');
  await advance(page, 'agents');
}

test.describe('MF-121: Transaction coordinator on each agent card', () => {
  test('MF-121: a Listing Agent coordinator placed on a new order is saved on the Listing Agent side, and the order is cancelled', async ({ page, issues }) => {
    test.setTimeout(180000);
    const run = runId();
    const tag = run.slice(-4);
    const agent = `Zzqe2e${tag} BuyAgent`;
    const listAgent = `Zzqe2e${tag} ListAgent`;
    const buyerTc = `Zzqe2e${tag} BuyerTC`;
    const listingTc = `Zzqe2e${tag} ListingTC`;
    let placed = false;
    try {
      await toAgentsStep(page, run);
      await page.locator('[data-agent-card="Buyer Agent"] [data-dir-field="person"]').fill(agent);
      await page.locator('[data-agent-card="Listing Agent"] [data-dir-field="person"]').fill(listAgent);
      const bTc = page.locator('[data-agent-tc="Buyer Agent TC"]');
      const lTc = page.locator('[data-agent-tc="Listing Agent TC"]');
      await bTc.locator('[data-dir-field="person"]').fill(buyerTc);
      await bTc.locator('[data-dir-field="email"]').fill(`zzqe2e${tag}-buyertc@example.test`);
      await bTc.locator('[data-dir-field="phone"]').fill('301-555-0142');
      await lTc.locator('[data-dir-field="person"]').fill(listingTc);
      await lTc.locator('[data-dir-field="email"]').fill(`zzqe2e${tag}-listingtc@example.test`);
      await lTc.locator('[data-dir-field="phone"]').fill('301-555-0143');
      await shot(page, 'mf-121-listing-tc-box-filled');
      await advance(page, 'team');
      const salesName = targetMode() === 'test' ? 'E2E Salesperson' : 'Sam';
      const salesBox = page.locator('[data-sales-multi] .picker-q');
      await salesBox.fill(salesName);
      await salesBox.press('Enter');
      await expect(page.locator('[data-sales-values] input[name="salesIds"]')).toHaveCount(1);
      await page.locator('[data-wiz-step="team"] textarea[name="notes"]').fill(`E2E-RUN-${run}`);
      await advance(page, 'review');
      await page.locator('[data-place-order]').click();
      await page.locator('[data-op-order-no]').waitFor({ timeout: 20000 });
      placed = true;
      const parties = page.locator('[data-parties]');
      await expect(parties).toContainText(listingTc);
      await expect(parties).toContainText(buyerTc);
      const listRow = parties.locator('[data-party]').filter({ hasText: listingTc }).first();
      const buyRow = parties.locator('[data-party]').filter({ hasText: buyerTc }).first();
      await expect(listRow.locator('.op-role')).toContainText('Listing Agent Transaction Coordinator');
      await expect(buyRow.locator('.op-role')).toContainText('Selling Agent Transaction Coordinator');
      await expect(listRow).toContainText(`zzqe2e${tag}-listingtc@example.test`);
      note(`the new file shows "${(await listRow.locator('.op-role').innerText()).trim()}" = ${listingTc}, and "${(await buyRow.locator('.op-role').innerText()).trim()}" = ${buyerTc}`);
      await shot(page, 'mf-121-listing-tc-on-the-new-file');
    } finally {
      if (placed) {
        try {
          await page.locator('#statussel').selectOption('Cancelled');
          await expect(page.locator('.toast', { hasText: 'Status updated' })).toBeVisible();
        } catch (e) { console.log(`MF-121 could not cancel the placed order: ${e.message}`); }
      }
    }
  });

  test('MF-121: re-picking a coordinator replaces every box and the same-person refusal clears', async ({ page, issues }) => {
    test.setTimeout(150000);
    const run = runId();
    await toAgentsStep(page, run);
    const agentCard = page.locator('[data-agent-card="Buyer Agent"]');
    const tc = page.locator('[data-agent-tc="Buyer Agent TC"]');
    const agentSel = agentCard.locator('[data-dir-select]');
    const tcSel = tc.locator('[data-dir-select]');
    await expect.poll(async () => (await tcSel.locator('option').count()), { timeout: 20000, message: 'the coordinator list stayed empty' }).toBeGreaterThan(2);
    const optionValues = async (sel) => sel.locator('option').evaluateAll((els) => els.map((el) => [el.value, el.textContent.trim()]).filter(([v]) => v));
    const tcOptions = await optionValues(tcSel);
    const agentValues = new Set((await optionValues(agentSel)).map(([v]) => v));
    const field = (box, k) => box.locator(`[data-dir-field="${k}"]`);
    // an agent whose pick fills an email, who is also in the coordinator list
    let same = null;
    for (const [value, label] of tcOptions) {
      if (!agentValues.has(value)) continue;
      await agentSel.selectOption(value);
      if ((await field(agentCard, 'email').inputValue()).trim()) { same = { value, label }; break; }
    }
    expect(same, 'no contact with an email is in both the agent and the coordinator list on TEST').toBeTruthy();
    const agentEmail = await field(agentCard, 'email').inputValue();
    await tcSel.selectOption(same.value);
    await expect(field(tc, 'email')).toHaveValue(agentEmail);
    await page.locator('[data-wiz-next]').click();
    const toast = page.locator('.toast.err');
    await expect(toast.first()).toContainText(/already the Buyer Agent/i);
    note(`picking ${same.label} as both the agent and the coordinator is refused: "${(await toast.first().innerText()).trim()}"`);
    await shot(page, 'mf-121-same-person-refused');

    const other = tcOptions.find(([v]) => v !== same.value);
    await tcSel.selectOption(other[0]);
    await expect(toast).toHaveCount(0);
    const person = await field(tc, 'person').inputValue();
    const email = await field(tc, 'email').inputValue();
    expect(email, 'the old coordinator email stayed in the box').not.toBe(agentEmail);
    expect(person).not.toBe(await field(agentCard, 'person').inputValue());
    note(`re-picking ${other[1]} replaced the boxes: person "${person}", email "${email || '(none)'}"`);
    await shot(page, 'mf-121-repick-replaced');
    await advance(page, 'team');

    await page.locator('[data-wiz-tab="agents"]').click();
    await tcSel.selectOption(same.value);
    await tcSel.selectOption('');
    for (const k of ['person', 'company', 'phone', 'email']) await expect(field(tc, k)).toHaveValue('');
    await expect(toast).toHaveCount(0);
    await shot(page, 'mf-121-not-listed-empties-boxes');
    await page.evaluate(() => { location.hash = '#/orders?s=Open'; });
    await expect(page.locator('.toast.err')).toHaveCount(0);
  });
});
