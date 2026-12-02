import { test, expect, signIn, freshIssues, runId } from '../fixtures.js';
import { gotoHash } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile, setProcessor, processorProfileId, fileProcessor, inboxThreads, threadPeople, cleanInboxFile } from '../helpers/file-inbox.js';

/* MF-111 (Matt, Dec 2 2026): message CLA Title on a file that has no Processor yet.
 * The message goes to the file's own inbox. Any CLA staff member who can open the file sees it, replies, and the Processor
 * sees the same conversation once one is assigned. A client or agent sees only their own conversation.
 *
 * Runs on TEST only, on the suite's own no-Processor file (helpers/file-inbox.js), never on MD-26-99001 or its Processor.
 * The steps depend on each other (a later one reads what an earlier one sent), so they run in order, in one worker. */
test.describe.configure({ mode: 'serial' });
test.skip(targetMode() !== 'test', 'The file inbox checks need a no-Processor file on TEST.');

const run = runId();
// The brackets keep one subject from being a piece of another ("buyer" is inside "buyerAgent").
const subject = (who) => `E2E-RUN-${run} inbox [${who}]`;
const text = (who) => `E2E-RUN-${run} ${who} file inbox message`;
let file = { id: '', fileNumber: '' };
let procId = '';

async function openInbox(page) {
  await gotoHash(page, `#/deals/${file.id}/inbox`);
  await expect(page.locator('#newthread, #view .muted').first()).toBeVisible();
}

async function settled(page) {
  await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]'));
}

async function view(page) { return page.locator('#view, .co-cb').first(); }

async function threadIdOf(who) {
  const row = (await inboxThreads(file.id)).find((t) => t.subject === subject(who));
  expect(row, `no conversation "${subject(who)}" on the file`).toBeTruthy();
  return row;
}

// A client or agent starts a conversation to the file inbox. `viaCheckbox` is the agent's "CLA Title inbox for this file" box.
async function startInboxConversation(page, who, { viaCheckbox }) {
  await page.locator('#newthread').click();
  await page.locator('#ntf').waitFor();
  await page.locator('#ntf input[name="subject"]').fill(subject(who));
  if (viaCheckbox) {
    const box = page.locator('#ntf [data-file-inbox-option] input[name="fileInbox"]');
    await expect(box).toBeVisible();
    await expect(page.locator('#ntf [data-file-inbox-option]')).toContainText('CLA Title inbox for this file');
    await box.check();
  } else {
    // A buyer or seller has no To picker: To is CLA Title (file inbox), with the note that no Processor is assigned yet.
    await expect(page.locator('#ntf [data-conversation-to-processor]')).toContainText('To CLA Title (file inbox)');
    await expect(page.locator('#ntf [data-file-inbox-note]')).toBeVisible();
    await expect(page.locator('#ntf input[name="to"]')).toHaveCount(0);
  }
  await page.locator('#ntf textarea[name="body"]').fill(text(who));
  await page.locator('#ntf button[type="submit"]').click();
  await expect(page.locator('.toast', { hasText: 'Message sent to the CLA Title inbox for this file' }).last()).toBeVisible();
  await expect(await view(page)).toContainText(text(who));
  await expect(await view(page)).toContainText('CLA Title (file inbox)');
  await page.reload();
  await expect(await view(page)).toContainText(text(who));
}

async function seesOnly(page, mine, others) {
  await openInbox(page);
  await expect(await view(page)).toContainText(subject(mine));
  for (const other of others) await expect(await view(page)).not.toContainText(subject(other));
}

test.beforeAll(async () => {
  file = await ensureInboxFile();
  procId = await processorProfileId();
  await cleanInboxFile(file.id);   // a run that died before its cleanup leaves nothing behind for this one
  expect(await fileProcessor(file.id), 'the E2E inbox file must start with no Processor').toBeNull();
  console.log(`MF-111 file inbox checks use ${file.fileNumber} (E2E-INBOX-FILE, no Processor)`);
});

test.afterAll(async () => {
  if (file.id) await cleanInboxFile(file.id);
});

test('buyer writes to CLA Title (file inbox) on a file with no Processor', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await openInbox(page);
  await startInboxConversation(page, 'buyer', { viaCheckbox: false });
  expect(freshIssues(issues)).toEqual([]);
});

test('seller writes to the file inbox and cannot see the buyer conversation', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'seller');
  await openInbox(page);
  await startInboxConversation(page, 'seller', { viaCheckbox: false });
  await seesOnly(page, 'seller', ['buyer']);
  expect(freshIssues(issues)).toEqual([]);
  // Opening the buyer's conversation by its address shows nothing of it.
  const buyer = await threadIdOf('buyer');
  await gotoHash(page, `#/deals/${file.id}/inbox/${buyer.id}`);
  await settled(page);
  await expect(await view(page)).not.toContainText(text('buyer'));
});

test('buyer cannot see the seller conversation', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await seesOnly(page, 'buyer', ['seller']);
  expect(freshIssues(issues)).toEqual([]);
  const seller = await threadIdOf('seller');
  await gotoHash(page, `#/deals/${file.id}/inbox/${seller.id}`);
  await settled(page);
  await expect(await view(page)).not.toContainText(text('seller'));
});

test('buyer agent ticks "CLA Title inbox for this file" and sends', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyerAgent');
  await openInbox(page);
  await startInboxConversation(page, 'buyerAgent', { viaCheckbox: true });
  await seesOnly(page, 'buyerAgent', ['buyer', 'seller']);
  expect(freshIssues(issues)).toEqual([]);
});

test('listing agent ticks "CLA Title inbox for this file" and sends', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'listingAgent');
  await openInbox(page);
  await startInboxConversation(page, 'listingAgent', { viaCheckbox: true });
  await seesOnly(page, 'listingAgent', ['buyer', 'seller', 'buyerAgent']);
  expect(freshIssues(issues)).toEqual([]);
});

test('every conversation is a file inbox conversation with only its sender on it', async () => {
  const rows = await inboxThreads(file.id);
  expect(rows.map((r) => r.subject).sort()).toEqual(['buyer', 'seller', 'buyerAgent', 'listingAgent'].map(subject).sort());
  for (const row of rows) {
    expect(row.file_inbox, `${row.subject} is not marked as a file inbox conversation`).toBe(true);
    expect(await threadPeople(row.id), `${row.subject} should have only its sender`).toEqual([row.created_by]);
  }
});

test('a Processor login sees every file inbox conversation and can reply', async ({ page, issues }) => {
  test.setTimeout(150000);
  await signIn(page, 'processor');
  await openInbox(page);
  for (const who of ['buyer', 'seller', 'buyerAgent', 'listingAgent']) await expect(await view(page)).toContainText(subject(who));
  const buyer = await threadIdOf('buyer');
  await page.locator(`[data-msg-row="${buyer.id}"] a`).click();
  await expect(await view(page)).toContainText(text('buyer'));
  const reply = `E2E-RUN-${run} CLA reply`;
  await page.locator('#rf [data-rte]').fill(reply);
  await page.locator('#rf [data-send]').click();
  // The reply is on the page as a message bubble. (The text also sits in the reply box until it is sent, so look at the bubbles only.)
  const bubble = page.locator('.thread .bubble', { hasText: reply });
  try {
    await expect(bubble).toBeVisible();
  } catch (e) {
    throw new Error(`The reply was not sent. Page messages: ${(await page.locator('.toast').allInnerTexts()).join(' | ') || 'none'}. ${e.message}`);
  }
  await page.reload();
  await expect(page.locator('.thread .bubble', { hasText: reply })).toBeVisible();
  // Replying put this staff member on the conversation. The other three are still sender-only until someone joins.
  expect(await threadPeople(buyer.id)).toContain(procId);
  expect(freshIssues(issues)).toEqual([]);
});

test('the buyer sees the CLA reply in the same conversation', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await openInbox(page);
  const buyer = await threadIdOf('buyer');
  await page.locator(`[data-msg-row="${buyer.id}"] a`).click();
  await expect(await view(page)).toContainText(`E2E-RUN-${run} CLA reply`);
  expect(freshIssues(issues)).toEqual([]);
});

test('assigning a Processor puts them on every file inbox conversation, unread', async ({ page, issues }) => {
  test.setTimeout(150000);
  await setProcessor(file.id, procId);
  expect(await fileProcessor(file.id)).toBe(procId);
  for (const who of ['buyer', 'seller', 'buyerAgent', 'listingAgent']) {
    const row = await threadIdOf(who);
    expect(await threadPeople(row.id), `${who} conversation is missing the new Processor`).toContain(procId);
  }
  await signIn(page, 'processor');
  await openInbox(page);
  for (const who of ['seller', 'buyerAgent', 'listingAgent']) {
    const row = await threadIdOf(who);
    await expect(page.locator(`tr.unread[data-msg-row="${row.id}"]`), `${who} conversation should show as new for the Processor`).toBeVisible();
  }
  expect(freshIssues(issues)).toEqual([]);
});

test('with a Processor assigned the buyer writes to the Processor, not the file inbox', async ({ page, issues }) => {
  test.setTimeout(120000);
  await signIn(page, 'buyer');
  await openInbox(page);
  await page.locator('#newthread').click();
  await page.locator('#ntf').waitFor();
  await expect(page.locator('#ntf [data-to-processor-name]')).toBeVisible();
  await expect(page.locator('#ntf [data-no-processor]')).toHaveCount(0);
  await page.locator('#modal [data-close]').first().click();
  expect(freshIssues(issues)).toEqual([]);
});
