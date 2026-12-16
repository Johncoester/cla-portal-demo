import { test, expect, signIn, freshIssues, runId } from '../fixtures.js';
import { gotoHash } from '../helpers/portal.js';
import { switchTo } from '../helpers/matt.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile, setProcessor, processorProfileId, fileProcessor, cleanInboxFile } from '../helpers/file-inbox.js';

/* MF-155 (Matt Landsberg, Dec 14 2026, Gmail 1a27659a51e4f60c; confirmed "both", Gmail 1a2769b722dc05be): once a buyer or seller opens a
 * conversation, its "New message" bell notification is cleared and the Messages tab number drops too (PR 651).
 * New coverage (test-only). The demo mode browser check is read-only, so it cannot open a real unread message.
 *
 * TEST only, on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011) with the E2E Processor assigned for the run. The Processor sends the
 * buyer, then the seller, one new conversation. The client opens it. The bell number and the Messages tab number must both drop by one.
 * afterAll removes the run's conversations and bell rows and clears the Processor, pass or fail. */
test.describe.configure({ mode: 'serial' });
test.skip(targetMode() !== 'test', 'Needs the fake E2E file and real fake client logins on TEST.');

const run = runId();
let file = { id: '', fileNumber: '' };
let procBefore = null;

test.beforeAll(async () => {
  file = await ensureInboxFile();
  procBefore = await fileProcessor(file.id);
  await cleanInboxFile(file.id);
  await setProcessor(file.id, await processorProfileId());
});
test.afterAll(async () => {
  if (file.id) { await cleanInboxFile(file.id); if (procBefore) await setProcessor(file.id, procBefore); }
});

const num = (t) => { const s = String(t || ''); if (/99\+/.test(s)) return 99; const m = s.match(/\d+/); return m ? Number(m[0]) : 0; };
async function bell(page) { return num(await page.locator('.notification-num').first().textContent()); }
async function messagesTab(page) {
  const tab = page.locator('[data-co-tab="Messages"]').first();
  await expect(tab).toBeVisible();
  const n = tab.locator('span.n');
  return (await n.count()) ? num(await n.first().textContent()) : 0;
}
async function settled(page) { await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]')); await page.waitForTimeout(1500); }

for (const [key, role] of [['buyer', 'Client-Buyer'], ['seller', 'Client-Seller']]) {
  test(key + ': opening a new message drops the bell number and the Messages tab number (MF-155)', async ({ page, issues }) => {
    test.setTimeout(240000);
    const subject = 'E2E-RUN-' + run + ' mf155 [' + key + ']';
    // 1. the Processor sends the client a new conversation
    await signIn(page, 'processor');
    await gotoHash(page, '#/deals/' + file.id + '/inbox');
    await page.locator('#newthread').click();
    await page.locator('#ntf').waitFor();
    await page.locator('#ntf input[name="subject"]').fill(subject);
    const to = page.locator('#ntf label', { hasText: '(' + role + ')' }).locator('input[name="to"]');
    await expect(to, 'the ' + role + ' is offered as a recipient').toHaveCount(1);
    await to.check();
    await page.locator('#ntf textarea[name="body"]').fill('E2E-RUN-' + run + ' MF-155 message for the ' + key);
    await page.locator('#ntf button[type="submit"]').click();
    await expect(page.locator('#view, .co-cb').first()).toContainText(subject);

    // 2. the client sees it: bell and Messages tab
    await switchTo(page, key);   // the Processor is still signed in: sign out first
    await gotoHash(page, '#/deals/' + file.id);
    await settled(page);
    const bellBefore = await bell(page);
    const tabBefore = await messagesTab(page);
    expect(bellBefore, 'the bell shows the new message').toBeGreaterThan(0);
    expect(tabBefore, 'the Messages tab shows the new message').toBeGreaterThan(0);

    // 3. open the conversation
    await gotoHash(page, '#/deals/' + file.id + '/inbox');
    await settled(page);
    await page.locator('tr[data-msg-row] a', { hasText: subject }).first().click();
    await expect(page.locator('#view, .co-cb').first()).toContainText('MF-155 message for the ' + key);
    await page.waitForTimeout(3000);

    // 4. both numbers drop by one
    await expect.poll(() => bell(page), { timeout: 15000, message: 'bell number drops by one' }).toBe(bellBefore - 1);
    await gotoHash(page, '#/deals/' + file.id);
    await settled(page);
    expect(await messagesTab(page), 'Messages tab number drops by one').toBe(tabBefore - 1);
    expect(await bell(page), 'bell number stays dropped after leaving the conversation').toBe(bellBefore - 1);
    expect(freshIssues(issues)).toEqual([]);
  });
}
