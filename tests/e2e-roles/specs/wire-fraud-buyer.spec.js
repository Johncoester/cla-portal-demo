import { test, expect, signIn, freshIssues } from '../fixtures.js';
import { gotoHash } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile } from '../helpers/file-inbox.js';
import { wireFraudAcks, clearWireFraudAcks } from '../helpers/wire-fraud.js';

/* FF-037 / FF-057 (Francis Santos, Dec 2 2026 12:47 PM ET, Gmail 1a237ded3261c780): the buyer's Wire Fraud Prevention Buyer
 * Acknowledgment. The wording below is Francis's, typed here on purpose (not read from the portal's own code), so a change to it is noticed.
 *
 * Runs on TEST only, on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011, helpers/file-inbox.js). It never touches MD-26-99001 or
 * a real file. It never presses Acknowledge with the box ticked, so no real acknowledgement is saved; the wire-fraud acknowledgements
 * on that fake file are cleared before and after anyway, so a run always starts from "not acknowledged yet". */
test.describe.configure({ mode: 'serial' });
test.skip(targetMode() !== 'test', 'The wire-fraud checks need the fake E2E file on TEST.');

const NEW_TITLE = 'Wire Fraud Prevention Buyer Acknowledgment';
const OLD_TITLE = 'Wire Fraud Warning';
const WARNING = 'Real estate wire fraud is one of the fastest-growing financial crimes. Criminals may impersonate title companies, lenders, realtors, attorneys, or other parties to convince you to send your funds to a fraudulent account.';
const WARNING_END = 'Once a wire is sent, recovery is often impossible.';
const POLICY = 'CLA Title & Escrow delivers wire instructions ONLY through the secure portal. Any wiring instructions received outside the portal should be treated as suspicious until verified directly with our office.';
const ROWS = [
  ['Use wire instructions found in the secure portal.', 'Trust emailed wire instructions.'],
  ['Verify any suspicious request by calling CLA.', "Accept 'updated' wiring instructions."],
  ['Stop and call us if anything changes.', 'Wire funds based on a text or phone call.'],
  ['Ask questions before sending money.', 'Trust instructions from anyone outside the portal.'],
];
const STEPS = [
  'STOP immediately.',
  'Do NOT send your wire.',
  'Call CLA Title & Escrow using a trusted phone number you already have.',
  'Verify the instructions before sending any funds.',
];
const BULLETS = [
  'I understand the risks of wire fraud.',
  'I will only use wire instructions provided through the secure portal.',
  'I will not rely upon wiring instructions received outside the portal.',
  'I will contact CLA Title & Escrow before sending any funds if I receive conflicting instructions.',
  'I understand that failure to follow this policy may result in the permanent loss of my funds.',
];

let file = { id: '', fileNumber: '' };

// The Agreements page. A buyer or seller has no Agreements tab (it is a to-do), so the page is opened by its address.
async function openAgreements(page) {
  await page.evaluate((id) => { location.hash = `#/deals/${id}/agreements?a=wire_fraud`; }, file.id);
  await page.locator('[data-agreement="wire_fraud"]').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]'));
}

const card = (page) => page.locator('[data-agreement="wire_fraud"]');

test.beforeAll(async () => {
  file = await ensureInboxFile();
  await clearWireFraudAcks(file.id);
  console.log(`FF-037 wire-fraud checks use ${file.fileNumber} (E2E-INBOX-FILE)`);
});

test.afterAll(async () => {
  if (file.id) await clearWireFraudAcks(file.id);
});

test('E2E Buyer: the to-do opens the new Wire Fraud Prevention Buyer Acknowledgment, with Francis\'s wording', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await gotoHash(page, `#/deals/${file.id}/tasks`);
  const row = page.locator('[data-agreement-todos] tr[data-co-agreement="wire_fraud"]');
  await expect(row).toContainText(`Read and acknowledge: ${NEW_TITLE}`);
  await row.locator('a').first().click();
  await card(page).waitFor();
  expect(page.url()).toContain('/agreements');

  await expect(card(page).locator('h3')).toHaveText(NEW_TITLE);
  await expect(card(page)).not.toContainText(OLD_TITLE);
  const warn = card(page).locator('[data-wf-warning]');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('IMPORTANT:');
  await expect(warn).toContainText(WARNING);
  await expect(warn).toContainText(WARNING_END);
  await expect(card(page).locator('[data-wf-policy]')).toHaveText(POLICY);
  await expect(card(page)).toContainText('Our Security Policy');

  const rows = card(page).locator('[data-wf-table] tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(card(page).locator('[data-wf-table] thead th').nth(0)).toContainText('DO');
  await expect(card(page).locator('[data-wf-table] thead th').nth(1)).toContainText('NEVER DO THIS');
  for (let i = 0; i < ROWS.length; i += 1) {
    await expect(rows.nth(i).locator('td')).toHaveCount(2);
    await expect(rows.nth(i).locator('td').nth(0)).toHaveText(ROWS[i][0]);
    await expect(rows.nth(i).locator('td').nth(1)).toHaveText(ROWS[i][1]);
  }

  await expect(card(page)).toContainText('If You Receive Different Wire Instructions');
  const steps = card(page).locator('ol[data-wf-steps] li');
  await expect(steps).toHaveCount(4);
  for (let i = 0; i < STEPS.length; i += 1) await expect(steps.nth(i)).toHaveText(STEPS[i]);

  await expect(card(page)).toContainText('Buyer(s)/Borrower(s) Acknowledgment');
  const bullets = card(page).locator('ul[data-wf-ack] li');
  await expect(bullets).toHaveCount(5);
  for (let i = 0; i < BULLETS.length; i += 1) await expect(bullets.nth(i)).toHaveText(BULLETS[i]);

  // The signature line in her Word file is a document merge field; it must not be printed.
  await expect(card(page)).not.toContainText('borrower_signature_lines');
  await expect(card(page)).not.toContainText('SAMPLE TEXT');
  // The existing checkbox and Acknowledge button are still there.
  await expect(card(page).locator('form.ackf input[name="read"]')).toBeVisible();
  await expect(card(page).locator('form.ackf button[type="submit"]')).toHaveText('Acknowledge');
  // The Privacy Notice and Consent cards are not part of this change.
  await expect(page.locator('[data-agreement="privacy"] h3')).toHaveText('Privacy Notice');
  await expect(page.locator('[data-agreement="e_consent"] h3')).toHaveText('Consent to Electronic Records and Signatures');
  await expect(page.locator('[data-agreement="privacy"]')).toContainText('SAMPLE TEXT');
  expect(freshIssues(issues)).toEqual([]);
});

test('E2E Buyer: on a computer the DO / NEVER DO THIS table is two columns; at 390px wide it stacks', async ({ page, issues }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, 'buyer');
  await openAgreements(page);
  const cell = (r, c) => card(page).locator('[data-wf-table] tbody tr').nth(r).locator('td').nth(c);
  const wide = [await cell(0, 0).boundingBox(), await cell(0, 1).boundingBox()];
  expect(Math.abs(wide[0].y - wide[1].y), 'DO and NEVER DO THIS sit side by side on a computer').toBeLessThan(4);
  expect(wide[1].x).toBeGreaterThan(wide[0].x + 50);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await expect(card(page).locator('[data-wf-table] thead')).toBeHidden();
  for (let r = 0; r < 4; r += 1) {
    const [d, n] = [await cell(r, 0).boundingBox(), await cell(r, 1).boundingBox()];
    expect(Math.abs(d.x - n.x), `row ${r + 1}: DO and NEVER DO THIS line up in one column`).toBeLessThan(4);
    expect(n.y, `row ${r + 1}: NEVER DO THIS sits under DO`).toBeGreaterThan(d.y + d.height - 2);
    expect(d.x + d.width, `row ${r + 1} fits the 390px screen`).toBeLessThanOrEqual(391);
    expect(n.x + n.width, `row ${r + 1} fits the 390px screen`).toBeLessThanOrEqual(391);
    // When stacked, each cell is labelled by a heading drawn from its data-label.
    await expect(cell(r, 0)).toHaveAttribute('data-label', /^DO\b/);
    await expect(cell(r, 1)).toHaveAttribute('data-label', /NEVER DO THIS/);
    expect(await cell(r, 0).evaluate((el) => getComputedStyle(el, '::before').content), `row ${r + 1}: DO label shown`).toContain('DO');
    expect(await cell(r, 1).evaluate((el) => getComputedStyle(el, '::before').content), `row ${r + 1}: NEVER DO THIS label shown`).toContain('NEVER DO THIS');
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'no sideways scrolling at 390px').toBeLessThanOrEqual(1);
  expect(freshIssues(issues)).toEqual([]);
});

test('E2E Buyer: Acknowledge is refused while the box is not ticked, and nothing is saved', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await openAgreements(page);
  const box = card(page).locator('form.ackf input[name="read"]');
  await expect(box).not.toBeChecked();
  await card(page).locator('form.ackf button[type="submit"]').click();
  // The browser stops the form: the box is required, so the card stays as it was and no thank-you appears.
  expect(await box.evaluate((el) => el.validity.valueMissing)).toBe(true);
  await expect(page.locator('.toast', { hasText: 'Your acknowledgement is recorded' })).toHaveCount(0);
  await expect(card(page).locator('form.ackf')).toBeVisible();
  await expect(card(page)).not.toContainText('You acknowledged this');
  await expect(card(page)).toContainText('Please read and acknowledge.');
  expect(await wireFraudAcks(file.id), 'nothing was saved on the file').toEqual([]);
  await page.reload();
  await card(page).waitFor();
  await expect(card(page)).toContainText('Please read and acknowledge.');
  expect(freshIssues(issues)).toEqual([]);
});

for (const [key, label] of [['seller', 'E2E Seller'], ['buyerAgent', 'E2E Buyer Agent'], ['listingAgent', 'E2E Listing Agent']]) {
  test(`${label}: still sees the existing Wire Fraud Warning, not the buyer wording`, async ({ page, issues }) => {
    test.setTimeout(120000);
    await signIn(page, key);
    await openAgreements(page);
    await expect(card(page).locator('h3')).toHaveText(OLD_TITLE);
    await expect(card(page)).toContainText('CLA Title will never change wire instructions by email, text or phone');
    await expect(card(page).locator('[data-wire-fraud-buyer]')).toHaveCount(0);
    await expect(page.locator('#view, .co-cb').first()).not.toContainText(NEW_TITLE);
    await expect(page.locator('[data-wf-table]')).toHaveCount(0);
    // The other two cards are the same for everyone.
    await expect(page.locator('[data-agreement="privacy"] h3')).toHaveText('Privacy Notice');
    await expect(page.locator('[data-agreement="e_consent"] h3')).toHaveText('Consent to Electronic Records and Signatures');
    expect(freshIssues(issues)).toEqual([]);
  });
}
