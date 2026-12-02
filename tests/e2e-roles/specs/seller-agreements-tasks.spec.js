import { test, expect, signIn, freshIssues } from '../fixtures.js';
import { gotoHash } from '../helpers/portal.js';
import { targetMode } from '../helpers/gate.js';
import { ensureInboxFile } from '../helpers/file-inbox.js';
import {
  agreementList, acksOf, clearAcks, setAcks, profileIdOf, sellerTask, resetSellerTask, markFilledByAgent, cleanSellerAgreements,
} from '../helpers/seller-agreements.js';

/* MF-102 / MF-103 / MF-107 (Matt Landsberg, Dec 2 2026 11:20 AM ET, Gmail 1a2378f2929feda0): the checks that were left for a signed-in person.
 *   MF-102  the seller's Agreements sit first, under ONE link; the buyer keeps one row per agreement.
 *   MF-103  the seller goes to My Tasks after acknowledging the last agreement; the buyer does not; a seller who is already done is not moved.
 *   MF-107  no "Your agent filled this in for you" note on a task the seller saved themselves; the note stays on a task an agent really filled.
 *
 * Runs on TEST only, on the suite's own fake file (E2E-INBOX-FILE, MD-26-99011, helpers/file-inbox.js). It never touches MD-26-99001 or a real file.
 * helpers/seller-agreements.js puts the E2E buyer's and E2E seller's acknowledgements and the seller's Forwarding address task back to "nothing done"
 * before and after the run (pass or fail), and refuses any file but the fake one. It does not touch the wire-fraud or file-inbox specs' rows.
 * The agreement wording is not checked here (wire-fraud-buyer.spec.js does that); only which rows and links show and where the page goes next. */
test.describe.configure({ mode: 'serial' });
test.skip(targetMode() !== 'test', 'The seller agreement checks need the fake E2E file on TEST.');

const PHONE = { width: 390, height: 844 };
const TASK = 'forwarding_address';   // the seller's "Forwarding address" task: a short form with no upload
const AGENT_NOTE = 'Your agent filled this in for you. Please check the answers and correct anything that is wrong.';

let file = { id: '', fileNumber: '' };
let startedAt = '';
let agreements = [];

test.beforeAll(async () => {
  startedAt = new Date().toISOString();
  file = await ensureInboxFile();
  agreements = await agreementList();
  expect(agreements.length, 'the portal asks for at least two agreements').toBeGreaterThanOrEqual(2);
  await cleanSellerAgreements(file.id, startedAt, [TASK]);
  console.log(`MF-102/103/107 checks use ${file.fileNumber} (E2E-INBOX-FILE), ${agreements.length} agreements`);
});

test.afterAll(async () => {
  if (file.id) await cleanSellerAgreements(file.id, startedAt, [TASK]);
});

const overviewTodos = (page) => page.locator('ul.co-todo > li[data-co-todo]');
const agreementCards = (page) => page.locator('[data-agreement]');
const ackForms = (page) => page.locator('form.ackf');
const toast = (page, text) => page.locator('.toast', { hasText: text }).first();

async function openOverview(page) {
  await gotoHash(page, `#/deals/${file.id}`);
  await page.locator('[data-co-next]').waitFor();
}

async function openTodoList(page) {
  await gotoHash(page, `#/deals/${file.id}/tasks`);
  await page.locator('[data-file-tasks]').waitFor();
  await page.locator('[data-agreement-todos], [data-agreements-state]').first().waitFor();
}

async function openAgreementsPage(page) {
  await page.evaluate((id) => { location.hash = `#/deals/${id}/agreements`; }, file.id);
  await agreementCards(page).first().waitFor();
}

async function noSidewaysScroll(page, where) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `no sideways scrolling at 390px on ${where}`).toBeLessThanOrEqual(1);
}

// Ticks the box and presses Acknowledge on the first agreement still waiting.
async function acknowledgeFirst(page) {
  const form = ackForms(page).first();
  await form.locator('input[name="read"]').check();
  await form.locator('button[type="submit"]').click();
}

/* ---------------- MF-102 ---------------- */

test('MF-102 E2E Seller (all agreements waiting): Overview and To-do list show ONE Agreements link, first; other tasks still open; at 390px', async ({ page, issues }) => {
  test.setTimeout(150000);
  await clearAcks(file.id);
  await page.setViewportSize(PHONE);
  await signIn(page, 'seller');

  await openOverview(page);
  const rows = overviewTodos(page);
  const count = Number(await page.locator('[data-co-outstanding]').getAttribute('data-co-outstanding'));
  expect(count, 'the Agreements row plus the seller\'s other open tasks').toBeGreaterThan(1);
  await expect(rows).toHaveCount(count);
  await expect(page.locator('[data-co-next] .k')).toContainText(`Your outstanding tasks (${count})`);
  // One Agreements row, and it is the first one.
  await expect(page.locator('ul.co-todo > li[data-co-agreement]')).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-co-agreement', 'all');
  await expect(rows.first()).toContainText(`Read and acknowledge your ${agreements.length} agreements`);
  for (const a of agreements) await expect(page.locator(`ul.co-todo > li[data-co-agreement="${a.code}"]`)).toHaveCount(0);
  await noSidewaysScroll(page, 'the Overview');
  // The other tasks are still there to start.
  const others = page.locator('ul.co-todo > li:not([data-co-agreement])');
  expect(await others.count(), 'the seller still has other tasks to start').toBeGreaterThan(0);
  await expect(others.first().locator('a.co-btn')).toBeVisible();
  await expect(rows.first().locator('a.co-btn')).toHaveAttribute('href', new RegExp(`#/deals/${file.id}/agreements$`));

  // The To-do list: one row, one link.
  await openTodoList(page);
  const todo = page.locator('[data-agreement-todos] tr[data-co-agreement]');
  await expect(todo).toHaveCount(1);
  await expect(todo).toHaveAttribute('data-co-agreement', 'all');
  await expect(todo.locator('a').first()).toHaveText(`Read and acknowledge your ${agreements.length} agreements`);
  await expect(todo).toContainText('Opens the agreements to read and acknowledge each one');
  await noSidewaysScroll(page, 'the To-do list');
  // Another task still opens and can be filled in (a form on the page, not a lock).
  const task = await sellerTask(file.id, TASK);
  await page.evaluate(([id, t]) => { location.hash = `#/deals/${id}/tasks/${t}`; }, [file.id, task.id]);
  await expect(page.locator('#tform input[name="street"]')).toBeVisible();
  await expect(page.locator('#tform input[name="street"]')).toBeEditable();

  // The one link opens the Agreements page, which lists every agreement.
  await openTodoList(page);
  await page.locator('[data-agreement-todos] tr[data-co-agreement="all"] a').first().click();
  await agreementCards(page).first().waitFor();
  expect(page.url()).toMatch(/#\/deals\/[^/]+\/agreements$/);
  await expect(agreementCards(page)).toHaveCount(agreements.length);
  await expect(ackForms(page)).toHaveCount(agreements.length);
  expect(freshIssues(issues)).toEqual([]);
});

test('MF-102 E2E Seller (one agreement left): the link names that agreement, at 390px', async ({ page, issues }) => {
  test.setTimeout(120000);
  await clearAcks(file.id);
  const left = agreements[0];
  await setAcks(file.id, 'seller', agreements.slice(1).map((a) => a.code));
  await page.setViewportSize(PHONE);
  await signIn(page, 'seller');

  await openOverview(page);
  await expect(page.locator('ul.co-todo > li[data-co-agreement]')).toHaveCount(1);
  await expect(overviewTodos(page).first()).toHaveAttribute('data-co-agreement', left.code);
  await expect(overviewTodos(page).first()).toContainText(`Read and acknowledge: ${left.title}`);
  await expect(page.locator('ul.co-todo > li[data-co-agreement="all"]')).toHaveCount(0);
  await noSidewaysScroll(page, 'the Overview');

  await openTodoList(page);
  const todo = page.locator('[data-agreement-todos] tr[data-co-agreement]');
  await expect(todo).toHaveCount(1);
  await expect(todo).toHaveAttribute('data-co-agreement', left.code);
  await expect(todo.locator('a').first()).toContainText(`Read and acknowledge: ${left.title}`);
  await expect(todo).toContainText('Opens the agreement to read and acknowledge');
  await noSidewaysScroll(page, 'the To-do list');
  expect(freshIssues(issues)).toEqual([]);
});

test('MF-102 E2E Buyer (all agreements waiting): still one row per agreement, after the other tasks, at 390px', async ({ page, issues }) => {
  test.setTimeout(120000);
  await clearAcks(file.id);
  await page.setViewportSize(PHONE);
  await signIn(page, 'buyer');

  await openOverview(page);
  const rows = overviewTodos(page);
  const total = await rows.count();
  expect(total, 'the buyer has other tasks plus one row per agreement').toBeGreaterThan(agreements.length);
  await expect(page.locator('ul.co-todo > li[data-co-agreement="all"]')).toHaveCount(0);
  await expect(page.locator('ul.co-todo > li[data-co-agreement]')).toHaveCount(agreements.length);
  for (const a of agreements) {
    const row = page.locator(`ul.co-todo > li[data-co-agreement="${a.code}"]`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Read and acknowledge:');
  }
  // The agreement rows come after the buyer's other tasks (the seller's are first).
  for (let i = total - agreements.length; i < total; i += 1) expect(await rows.nth(i).getAttribute('data-co-agreement'), `row ${i + 1} is an agreement row`).toBeTruthy();
  expect(await rows.first().getAttribute('data-co-agreement'), 'the first row is a task, not an agreement').toBeNull();
  await noSidewaysScroll(page, 'the Overview');

  await openTodoList(page);
  const todo = page.locator('[data-agreement-todos] tr[data-co-agreement]');
  await expect(todo).toHaveCount(agreements.length);
  await expect(page.locator('[data-agreement-todos] tr[data-co-agreement="all"]')).toHaveCount(0);
  await noSidewaysScroll(page, 'the To-do list');
  expect(freshIssues(issues)).toEqual([]);
});

/* ---------------- MF-103 ---------------- */

test('MF-103 E2E Seller: stays on Agreements until the last one, then goes to My Tasks by itself, at 390px', async ({ page, issues }) => {
  test.setTimeout(240000);
  await clearAcks(file.id);
  await page.setViewportSize(PHONE);
  await signIn(page, 'seller');
  await openAgreementsPage(page);
  await expect(ackForms(page)).toHaveCount(agreements.length);

  for (let left = agreements.length; left > 1; left -= 1) {
    await acknowledgeFirst(page);
    await expect(toast(page, 'Your acknowledgement is recorded')).toBeVisible();
    await expect(ackForms(page)).toHaveCount(left - 1);
    expect(page.url(), `still on Agreements with ${left - 1} left`).toMatch(/#\/deals\/[^/]+\/agreements/);
    expect(page.url()).not.toContain('/tasks');
  }
  await noSidewaysScroll(page, 'the Agreements page');
  await acknowledgeFirst(page);
  await page.waitForFunction(() => /\/tasks\?mine=1/.test(location.hash));
  await expect(page.locator('[data-file-tasks="mine"]')).toBeVisible();
  await expect(page.locator('[data-file-tasks="mine"] h2').filter({ hasText: 'My Tasks' })).toBeVisible();
  await expect(toast(page, 'Your agreements are done')).toBeVisible();
  await expect(page.locator('[aria-current="page"], a.nav-link.active').first()).toHaveAttribute('href', /\/tasks/);
  await noSidewaysScroll(page, 'My Tasks');
  expect((await acksOf(file.id, 'seller')).length, 'every agreement was saved for the seller').toBe(agreements.length);
  expect(freshIssues(issues)).toEqual([]);
});

test('MF-103 E2E Buyer: stays on Agreements after the last one', async ({ page, issues }) => {
  test.setTimeout(240000);
  await clearAcks(file.id);
  await signIn(page, 'buyer');
  await openAgreementsPage(page);
  await expect(ackForms(page)).toHaveCount(agreements.length);

  for (let left = agreements.length; left >= 1; left -= 1) {
    await acknowledgeFirst(page);
    await expect(toast(page, 'Your acknowledgement is recorded')).toBeVisible();
    await expect(ackForms(page)).toHaveCount(left - 1);
  }
  // Give a redirect time to happen, if one were going to.
  await page.waitForTimeout(2000);
  expect(page.url(), 'the buyer is not moved').toMatch(/#\/deals\/[^/]+\/agreements/);
  expect(page.url()).not.toContain('/tasks');
  await expect(page.locator('[data-file-tasks]')).toHaveCount(0);
  await expect(toast(page, 'Your agreements are done')).toHaveCount(0);
  expect((await acksOf(file.id, 'buyer')).length, 'every agreement was saved for the buyer').toBe(agreements.length);
  expect(freshIssues(issues)).toEqual([]);
});

test('MF-103 E2E Seller who already acknowledged everything: opening Agreements does not move them', async ({ page, issues }) => {
  test.setTimeout(120000);
  await clearAcks(file.id);
  await setAcks(file.id, 'seller', agreements.map((a) => a.code));
  await page.setViewportSize(PHONE);
  await signIn(page, 'seller');
  await openAgreementsPage(page);
  await expect(agreementCards(page)).toHaveCount(agreements.length);
  await expect(ackForms(page)).toHaveCount(0);
  await page.waitForTimeout(2000);
  expect(page.url(), 'the seller is not moved').toMatch(/#\/deals\/[^/]+\/agreements/);
  expect(page.url()).not.toContain('/tasks');
  await expect(page.locator('[data-file-tasks]')).toHaveCount(0);
  // Nothing left to acknowledge: no Agreements row on the Overview or the To-do list.
  await openOverview(page);
  await expect(page.locator('ul.co-todo > li[data-co-agreement]')).toHaveCount(0);
  await openTodoList(page);
  await expect(page.locator('[data-agreements-state="done"]')).toContainText('All agreements acknowledged.');
  expect(freshIssues(issues)).toEqual([]);
});

/* ---------------- MF-107 ---------------- */

test('MF-107 E2E Seller: a task the seller saved themselves shows no "agent filled this in" note', async ({ page, issues }) => {
  test.setTimeout(150000);
  const taskId = await resetSellerTask(file.id, TASK);
  await signIn(page, 'seller');
  const open = async () => {
    await page.evaluate(([id, t]) => { location.hash = `#/deals/${id}/tasks/${t}`; }, [file.id, taskId]);
    await page.locator('#tform').waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-route-loading], [data-loading-note]'));
  };
  const note = () => page.locator('.note-box', { hasText: 'agent filled this in' });

  await open();
  await expect(note(), 'a new task has no note').toHaveCount(0);
  await page.locator('#tform input[name="street"]').fill('12 E2E Seller Lane');
  await page.locator('#tform button[data-mode="save"]').click();
  await expect(toast(page, 'Progress saved')).toBeVisible();
  // The seller saved it, so the database records the seller (not the agent) as the person who saved it.
  const saved = await sellerTask(file.id, TASK);
  expect(saved.saved_by, 'saved by the E2E Seller').toBe(await profileIdOf('seller'));
  await expect(note()).toHaveCount(0);
  await page.reload();
  await page.locator('#tform').waitFor();
  await expect(page.locator('#tform input[name="street"]')).toHaveValue('12 E2E Seller Lane');
  await expect(note(), 'no note after the seller reopens a task they saved').toHaveCount(0);
  await open();
  await expect(note()).toHaveCount(0);
  expect(freshIssues(issues)).toEqual([]);
});

test('MF-107 E2E Seller: a task the seller\'s agent really filled still shows the note, and it goes once the seller saves it', async ({ page, issues }) => {
  test.setTimeout(150000);
  const taskId = await markFilledByAgent(file.id, TASK, { street: '9 E2E Agent Way', city: 'Annapolis' });
  const agent = await profileIdOf('listingAgent');
  expect((await sellerTask(file.id, TASK)).saved_by, 'set up: the E2E Listing Agent saved it').toBe(agent);
  await signIn(page, 'seller');
  await page.evaluate(([id, t]) => { location.hash = `#/deals/${id}/tasks/${t}`; }, [file.id, taskId]);
  await page.locator('#tform').waitFor();
  const note = page.locator('.note-box', { hasText: AGENT_NOTE });
  await expect(note).toHaveCount(1);
  await expect(page.locator('#tform input[name="street"]')).toHaveValue('9 E2E Agent Way');
  // The seller checks the answers and saves: now the seller is the one who saved it, so the note is gone.
  await page.locator('#tform button[data-mode="save"]').click();
  await expect(toast(page, 'Progress saved')).toBeVisible();
  expect((await sellerTask(file.id, TASK)).saved_by).toBe(await profileIdOf('seller'));
  await page.reload();
  await page.locator('#tform').waitFor();
  await expect(page.locator('.note-box', { hasText: 'agent filled this in' })).toHaveCount(0);
  expect(freshIssues(issues)).toEqual([]);
});
