import { test, expect, signIn, freshIssues } from '../fixtures.js';
import { gotoHash, tinyPdf } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile } from '../helpers/file-inbox.js';
import { leaveOneOpenTask, restoreOneOpenTask } from '../helpers/seller-agreements.js';

/* MF-152 (Matt Landsberg, Dec 14 2026, Gmail 1a27659a51e4f60c; confirmed Gmail 1a2769b722dc05be: "buyers and sellers"):
 * when a buyer or seller completes their LAST task, the portal says "All your tasks are completed" and opens the Overview, which shows the same notice.
 * New coverage (PR 646 shipped the feature with unit tests only).
 *
 * TEST: runs on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011). leaveOneOpenTask() sets the person's other open tasks to cancelled and acknowledges the
 * agreements, leaving one short task open (seller: Forwarding address; buyer: Home warranty); afterAll puts everything back, pass or fail. */
const ALL_DONE = /All your tasks are completed/;
const LAST = { seller: 'forwarding_address', buyer: 'home_warranty' };
test.describe.configure({ mode: 'serial' });
test.skip(targetMode() !== 'test', 'Needs the fake E2E file on TEST (the local mock has no way to leave a single open task).');

let file = { id: '' };
const states = [];
test.beforeAll(async () => { file = await ensureInboxFile(); });
test.afterAll(async () => { for (const st of states) await restoreOneOpenTask(st); });

async function fillAndComplete(page) {
  await page.locator('#tform').waitFor();
  // fill every visible answer box so a form with required answers (Home warranty: company, price, who pays) can be completed
  const boxes = page.locator('#tform input:visible:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]), #tform textarea:visible');
  for (let i = 0; i < await boxes.count(); i++) {
    const box = boxes.nth(i);
    if ((await box.inputValue()) !== '') continue;
    const type = (await box.getAttribute('type')) || 'text';
    const name = `${(await box.getAttribute('name')) || ''} ${(await box.getAttribute('id')) || ''}`.toLowerCase();
    // state must be a 2-letter code and ZIP five digits (the form checks them)
    if (/state/.test(name)) { await box.fill('MD'); continue; }
    if (/zip/.test(name)) { await box.fill('21401'); continue; }
    if (/price|amount|fee|cost/.test(name)) { await box.fill('100'); continue; }
    await box.fill(type === 'number' ? '100' : type === 'email' ? 'e2e-mf152@example.test' : type === 'date' ? '2027-03-01' : type === 'tel' ? '3015550100' : 'E2E MF-152');
  }
  const selects = page.locator('#tform select:visible');
  for (let i = 0; i < await selects.count(); i++) {
    const sel = selects.nth(i);
    if ((await sel.inputValue()) !== '') continue;
    await sel.selectOption({ index: 1 });   // the first real choice (index 0 is "Choose...")
  }
  const file = page.locator('#tform input[type="file"]');
  if (await file.count()) await file.first().setInputFiles(tinyPdf('e2e-mf152.pdf'));
  await page.locator('#tform button[data-mode="complete"]').click();
}

for (const key of ['seller', 'buyer']) {
  test(`${key}: completing the last task says all tasks are completed and opens the Overview (MF-152)`, async ({ page, issues }) => {
    test.setTimeout(240000);
    const id = file.id;
    states.push(await leaveOneOpenTask(id, key, LAST[key]));
    await signIn(page, key);
    await gotoHash(page, `#/deals/${id}/tasks`);
    const links = page.getByRole('link', { name: /^Fill in\b/ });
    await expect(links, 'exactly one open task is left').toHaveCount(1);
    await gotoHash(page, await links.first().getAttribute('href'));
    await fillAndComplete(page);
    await expect(page).toHaveURL(/#\/deals\/[^/?]+\?alldone=1/);
    await expect(page.locator('[data-all-tasks-done]'), 'the Overview shows the notice').toBeVisible();
    await expect(page.locator('[data-all-tasks-done]')).toContainText(ALL_DONE);
    await expect(page.locator('#view, .co-cb').first()).toBeVisible();
    expect(freshIssues(issues)).toEqual([]);
  });
}
