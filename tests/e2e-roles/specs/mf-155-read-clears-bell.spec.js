import { test, expect, signIn, freshIssues, runId } from '../fixtures.js';
import { gotoHash } from '../helpers/portal.js';
import { switchTo } from '../helpers/matt.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile, setProcessor, processorProfileId, fileProcessor, cleanInboxFile } from '../helpers/file-inbox.js';

/* MF-155 (Matt Landsberg, Dec 14 2026, Gmail 1a27659a51e4f60c; confirmed "both", Gmail 1a2769b722dc05be): once a buyer or seller opens a
 * conversation, its "New message" bell notification is cleared and the Messages tab number drops too (PR 651).
 * New coverage (test-only). The demo mode browser check is read-only, so it cannot open a real unread message.
 *
 * The bell badge shows "99+" once a person has 100 or more unread notifications (the E2E buyer has thousands), so the bell is checked in the
 * bell list instead: this conversation's own notification ("New message: <subject>") must be unread before the conversation is opened and read after.
 * The Messages tab number is read on the file Overview before, then on the open conversation (the code marks the thread read and recounts on open),
 * then on the Overview again.
 *
 * TEST only, on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011) with the E2E Processor assigned for the run. afterAll removes the run's
 * conversations and bell rows and clears the Processor, pass or fail. */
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

const num = (t) => { const m = String(t || '').match(/\d+/); return m ? Number(m[0]) : 0; };
async function messagesTab(page) {
  const tab = page.locator('[data-co-tab="Messages"]').first();
  await expect(tab).toBeVisible();
  const n = tab.locator('span.n');
  return (await n.count()) ? num(await n.first().textContent()) : 0;
}
async function settled(page) { await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]')); await page.waitForTimeout(1500); }

// 'unread' | 'read' | 'missing' | 'unlisted' for this conversation's notification in the bell list (the list shows the newest 20)
async function bellItem(page, subject) {
  await page.locator('[data-bell]').first().click();
  const list = page.locator('.notif-list').first();
  await expect(list).toBeVisible();
  await expect(list).not.toContainText('Loading');
  const items = list.locator('li', { hasText: 'New message: ' + subject });
  let state;
  if (await items.count()) state = (await items.first().getAttribute('class') || '').split(/\s+/).includes('unread') ? 'unread' : 'read';
  else state = (await list.locator('li').count()) >= 20 ? 'unlisted' : 'missing';
  await page.keyboard.press('Escape');
  await page.locator('[data-bell]').first().click().catch(() => {});
  return state;
}

for (const [key, role] of [['buyer', 'Client-Buyer'], ['seller', 'Client-Seller']]) {
  test(key + ': opening a new message clears its bell notification and drops the Messages tab number (MF-155)', async ({ page, issues }) => {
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

    // 2. the client, on the file Overview: bell list and Messages tab before opening
    await switchTo(page, key);
    await gotoHash(page, '#/deals/' + file.id);
    await settled(page);
    const bellBefore = await bellItem(page, subject);
    const tabBefore = await messagesTab(page);
    console.log(key + ' before: bell item ' + bellBefore + ', Messages tab ' + tabBefore);
    expect(tabBefore, 'the Messages tab shows the new message').toBeGreaterThan(0);

    // 3. open the conversation
    await gotoHash(page, '#/deals/' + file.id + '/inbox');
    await settled(page);
    await page.locator('tr[data-msg-row] a', { hasText: subject }).first().click();
    await expect(page.locator('#view, .co-cb').first()).toContainText('MF-155 message for the ' + key);
    await page.waitForTimeout(3000);
    const tabOpen = await messagesTab(page);
    const bellOpen = await bellItem(page, subject);

    // 4. back on the Overview
    await gotoHash(page, '#/deals/' + file.id);
    await settled(page);
    const tabAfter = await messagesTab(page);
    const bellAfter = await bellItem(page, subject);
    console.log(key + ' open: bell item ' + bellOpen + ', Messages tab ' + tabOpen + ' | overview after: bell item ' + bellAfter + ', Messages tab ' + tabAfter);

    expect(bellOpen, 'this conversation bell notification is no longer unread once the conversation is open').not.toBe('unread');
    expect(tabOpen, 'Messages tab number drops by one on the open conversation').toBe(tabBefore - 1);
    expect(tabAfter, 'Messages tab number stays dropped on the Overview').toBe(tabBefore - 1);
    expect(freshIssues(issues)).toEqual([]);
  });
}
