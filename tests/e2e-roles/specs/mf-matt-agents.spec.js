/* Matt Landsberg's Dec 6 2026 agent items, checked as the real Buyer Agent and Listing Agent on TEST:
 * MF-125 (a change that does not save says why), MF-126 (landing page and open-tasks banner), MF-128 (Notes under the
 * commission amounts), MF-129 (FedEx overnight offers the Broker address), MF-132 (Orders hides Type and Closing to),
 * MF-122 (private "My notes" on the agent's task), MF-130 (saved commission wire default; PR 571 is merged and its SQL is on TEST).
 * Fake data only, on the seeded file MD-26-99001. Anything a test changes on the agent profile or the task note is put
 * back in a finally block. Pictures of passing steps are saved by helpers/shots.js. */
import { test, expect, signIn, openMockFile, runId, freshIssues, onTest } from '../fixtures.js';
import { dealId, gotoHash } from '../helpers/portal.js';
import { shot, note } from '../helpers/shots.js';
import { AGENTS, goTo, waitSettled, switchTo, openCommissionTask, openAgentProfile, readOffice, saveOffice } from '../helpers/matt.js';

const run = runId();

test.describe('MF-132: Orders filters', () => {
  for (const [key, label] of AGENTS) {
    test(`MF-132: ${label} sees no Type or Closing to filter, and keeps Closing from`, async ({ page, issues }) => {
      onTest('MF-132');
      await signIn(page, key);
      await goTo(page, '#/orders?s=Open', 'input[name="closingFrom"]');
      await expect(page.locator('input[name="closingFrom"]')).toBeVisible();
      await expect(page.locator('select[name="txType"]')).toHaveCount(0);
      await expect(page.locator('input[name="closingTo"]')).toHaveCount(0);
      note(`${label}: Closing from is shown; Type and Closing to are not on the page`);
      await shot(page, `mf-132-${key}-orders-filters`);
    });
  }
});

test.describe('MF-125: a change that does not save says why', () => {
  for (const [key, label] of AGENTS) {
    test(`MF-125: ${label} My Agent Profile names the missing field and then saves`, async ({ page, issues }) => {
      test.setTimeout(120000);
      await signIn(page, key);
      const form = await openAgentProfile(page);
      const cell = form.locator('input[name="cellPhone"]');
      const brokerage = form.locator('input[name="brokerage"]');
      const license = form.locator('input[name="licenseNumber"]');
      const status = form.locator('[data-autosave-status]');
      const err = form.locator('[data-form-err]');
      const origCell = await cell.inputValue();
      const origBrokerage = await brokerage.inputValue();
      const origLicense = await license.inputValue();
      const goodCell = origCell || '301-555-0100';
      // NG-13 (row 696): Brokerage name and License number are required on My Agent Profile, and the seeded E2E agents
      // on TEST can start with either blank, so the save needs a value in both.
      const goodLicense = origLicense || 'E2E-LIC-0001';
      try {
        await cell.fill('');
        await expect(err).toBeVisible();
        await expect(err).toHaveText('Cell phone is required.');
        await expect(status).not.toHaveText('Saved');
        note(`${label}: with the cell phone blank the page says "${await err.innerText()}" and the label reads "${(await status.innerText()) || '(empty)'}", not Saved`);
        await shot(page, `mf-125-${key}-reason-shown`);

        await cell.fill(goodCell);
        await brokerage.fill(`E2E Brokerage ${run}`);
        await license.fill(goodLicense);
        await expect(status).toHaveText('Saved');
        const errAfterFix = (await err.isVisible()) ? await err.innerText() : '';
        note(`${label}: after the fix the label reads Saved; the old reason line is ${errAfterFix ? `still showing "${errAfterFix}"` : 'gone'}`);
        await page.reload();
        const again = await openAgentProfile(page);
        await expect(again.locator('input[name="brokerage"]')).toHaveValue(`E2E Brokerage ${run}`);
        await shot(page, `mf-125-${key}-saved-after-fix`);
      } finally {
        const f = await openAgentProfile(page).catch(() => null);
        if (f) {
          await f.locator('input[name="cellPhone"]').fill(origCell);
          // NG-13: a blank original cannot be saved back any more, so put a placeholder value there instead.
          await f.locator('input[name="brokerage"]').fill(origBrokerage || 'E2E Brokerage');
          await f.locator('input[name="licenseNumber"]').fill(origLicense || 'E2E-LIC-0001');
          await f.locator('[data-agent-submit]').click().catch(() => {});
          await page.locator('.toast', { hasText: 'Profile saved' }).last().waitFor({ timeout: 10000 }).catch(() => {});
        }
      }
    });
  }
});

test.describe('MF-126: landing page and open-tasks banner', () => {
  for (const [key, label] of AGENTS) {
    test(`MF-126: ${label} lands on their open tasks after sign-in; the banner links and dismisses`, async ({ page, issues }) => {
      onTest('MF-126');
      test.setTimeout(120000);
      await signIn(page, key);
      await expect.poll(() => page.evaluate(() => location.hash), { timeout: 30000, message: 'the agent was not sent to a file or to Open Tasks after sign-in' })
        .toMatch(/#\/(deals\/[^/?#]+\/?$|orders\?view=tasks)/);
      const landing = await page.evaluate(() => location.hash);
      note(`${label}: landed on ${landing}`);
      const banner = page.locator('[data-open-tasks-banner]');
      if (/#\/deals\//.test(landing)) {
        await expect(banner).toBeVisible();
        await expect(banner.locator('[data-open-tasks-complete]')).toHaveText(/Complete open tasks\??/);
        await shot(page, `mf-126-${key}-landing-file-banner`);
      } else {
        await shot(page, `mf-126-${key}-landing-open-tasks`);
      }
      await goTo(page, '#/orders?s=Open', 'input[name="closingFrom"]');
      await expect(banner).toBeVisible();
      const link = banner.locator('[data-open-tasks-complete]');
      await expect(link).toHaveText(/Complete open tasks\??/);
      const href = await link.getAttribute('href');
      expect(href).toMatch(/^#\/(deals\/[^/]+\/tasks|orders\?view=tasks)$/);
      note(`${label}: the banner link goes to ${href}`);
      await shot(page, `mf-126-${key}-banner-on-orders`);
      await link.click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(href);
      await expect(banner).toHaveCount(0);
      await goTo(page, '#/orders?s=Open', 'input[name="closingFrom"]');
      await expect(banner).toBeVisible();
      await banner.locator('[data-open-tasks-dismiss]').click();
      await expect(banner).toHaveCount(0);
      await goTo(page, '#/profile', '[data-agent-form]');
      await goTo(page, '#/orders?s=Open', 'input[name="closingFrom"]');
      await page.waitForTimeout(1500);
      await expect(banner).toHaveCount(0);
      await shot(page, `mf-126-${key}-banner-dismissed`);
    });
  }

  test('MF-126: staff get no banner and no redirect after sign-in', async ({ page, issues }) => {
    await signIn(page, 'processor');
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => location.hash)).not.toMatch(/view=tasks/);
    await expect(page.locator('[data-open-tasks-banner]')).toHaveCount(0);
    await shot(page, 'mf-126-processor-no-banner');
  });
});

test.describe('MF-128 and MF-129: the commission task', () => {
  for (const [key, label] of AGENTS) {
    test(`MF-128: ${label} sees Notes directly under Total commission, above the payout choice`, async ({ page, issues }) => {
      await signIn(page, key);
      await openMockFile(page);
      await openCommissionTask(page);
      const keys = await page.locator('#tform .fld[data-k]').evaluateAll((els) => els.map((el) => el.getAttribute('data-k')));
      note(`${label}: field order is ${keys.join(' > ')}`);
      const total = keys.indexOf('total_commission');
      expect(total, 'Total commission is missing').toBeGreaterThanOrEqual(0);
      expect(keys.indexOf('notes'), 'Notes comes right after Total commission').toBe(total + 1);
      expect(keys.indexOf('payout_method'), 'the payout choice comes after Notes').toBeGreaterThan(total + 1);
      const y = async (sel) => (await page.locator(sel).first().boundingBox()).y;
      const yTotal = await y('#tform [name="total_commission"]');
      const yNotes = await y('#tform [name="notes"]');
      const yPayout = await y('#tform [name="payout_method"]');
      expect(yTotal).toBeLessThan(yNotes);
      expect(yNotes).toBeLessThan(yPayout);
      await shot(page, `mf-128-${key}-notes-under-total`);
    });

    test(`MF-129: ${label} picks FedEx overnight and is offered the Broker address (or told where to add it)`, async ({ page, issues }) => {
      test.setTimeout(180000);
      await signIn(page, key);
      const form = await openAgentProfile(page);
      const original = await readOffice(form);
      const fake = { street: '100 Broker Way', city: 'Rockville', state: 'MD', zip: '20850' };
      try {
        // 1. no office address on the profile: the task points the agent to Profile
        await saveOffice(page, form, { street: '', city: '', state: '', zip: '' });
        await openMockFile(page);
        await openCommissionTask(page);
        const broker = page.locator('#tform [data-broker-mail]');
        await expect(broker).toBeHidden();
        await page.locator('#tform select[name="payout_method"]').selectOption('FedEx overnight');
        await expect(page.locator('#tform input[name="mail_street"]')).toBeVisible();
        await expect(broker).toBeVisible();
        await expect(broker.locator('[data-broker-address-missing]')).toContainText('Add the Broker address on your Profile');
        await expect(broker.locator('a[href="#/profile"]')).toHaveText('Profile');
        await expect(page.locator('#tform [data-use-broker-address]')).toHaveCount(0);
        note(`${label}: FedEx overnight with no office address shows "${(await broker.innerText()).trim()}"`);
        await shot(page, `mf-129-${key}-no-address-hint`);
        await broker.locator('a[href="#/profile"]').click();
        await page.locator('[data-agent-form]').waitFor();

        // 2. office address on the profile: one click fills the mail boxes
        const profile2 = await openAgentProfile(page);
        await saveOffice(page, profile2, fake);
        await openMockFile(page);
        await openCommissionTask(page);
        await page.locator('#tform select[name="payout_method"]').selectOption('FedEx overnight');
        const useBtn = page.locator('#tform [data-use-broker-address]');
        await expect(useBtn).toBeVisible();
        await expect(useBtn).toHaveText('Use the Broker address');
        await expect(page.locator('#tform [data-broker-mail]')).toContainText('100 Broker Way, Rockville, MD 20850');
        await expect(page.locator('#tform input[name="mail_street"]')).toHaveValue('');
        await useBtn.click();
        await expect(page.locator('#tform input[name="mail_street"]')).toHaveValue('100 Broker Way');
        await expect(page.locator('#tform input[name="mail_city"]')).toHaveValue('Rockville');
        await expect(page.locator('#tform [name="mail_state"]')).toHaveValue('MD');
        await expect(page.locator('#tform input[name="mail_zip"]')).toHaveValue('20850');
        note(`${label}: Use the Broker address filled 100 Broker Way, Rockville, MD 20850 into the mail boxes`);
        await shot(page, `mf-129-${key}-broker-address-filled`);

        // 3. a method other than FedEx overnight hides the offer again
        await page.locator('#tform select[name="payout_method"]').selectOption('At settlement');
        await expect(page.locator('#tform [data-broker-mail]')).toBeHidden();
      } finally {
        const f = await openAgentProfile(page).catch(() => null);
        if (f) await saveOffice(page, f, original).catch(() => {});
      }
    });
  }
});

test.describe('MF-122: My notes on the agent task', () => {
  test('MF-122: the agent keeps a private note; staff read it as Agent\'s notes; the other agent and the clients do not see it', async ({ page, issues }) => {
    test.setTimeout(300000);
    const text = `E2E-RUN-${run} MF-122 private note from the buyer agent`;
    const noteBox = 'textarea[name="agent_task_note"]';
    let saved = false;
    try {
      // the Buyer Agent writes it
      await signIn(page, 'buyerAgent');
      await openMockFile(page);
      const taskHash = await openCommissionTask(page);
      const edit = page.locator('#tform [data-agent-note="edit"]');
      await expect(edit, 'no My notes box on the agent task: is the MF-122 SQL applied on TEST?').toBeVisible();
      await expect(edit.locator('strong')).toHaveText('My notes');
      await expect(edit).toContainText('Only you and CLA Title staff can see this note.');
      await page.locator(`#tform ${noteBox}`).fill(text);
      await page.locator('#tform button[data-mode="save"]').click();
      saved = true;
      await expect(page.locator('.toast', { hasText: 'Progress saved' }).last()).toBeVisible();
      await page.reload();
      await waitSettled(page);
      await openCommissionTask(page);
      await expect(page.locator(`#tform ${noteBox}`)).toHaveValue(text);
      note('Buyer Agent: My notes saved and was still there after a reload');
      await shot(page, 'mf-122-buyer-agent-my-notes');

      // CLA staff read it
      await switchTo(page, 'processor');
      await openMockFile(page);
      await gotoHash(page, `#/deals/${dealId(page)}/tasks`);
      const row = page.locator('tr[data-task-row]', { hasText: 'Commission information' }).filter({ has: page.locator('[data-task-who]', { hasText: /Buyeragent/i }) }).first();
      note(`Processor: opening the task row "${((await row.innerText()) || '').replace(/\s+/g, ' ').slice(0, 160)}"`);
      await row.getByRole('link', { name: /Commission information/ }).first().click();
      await page.locator('#tform').waitFor();
      await waitSettled(page);
      await page.waitForTimeout(2500);
      note(`Processor: task page has ${await page.locator('[data-agent-note]').count()} note box(es); form text starts "${((await page.locator('#tform').innerText()) || '').replace(/\s+/g, ' ').slice(0, 200)}"`);
      await shot(page, 'mf-122-processor-task-view');
      const read = page.locator('#tform [data-agent-note="read"]');
      await expect(read).toBeVisible();
      await expect(read.locator('strong')).toHaveText("Agent's notes");
      await expect(read).toContainText(text);
      await expect(page.locator(`#tform ${noteBox}`)).toHaveCount(0);
      note("Processor: sees \"Agent's notes\" with the buyer agent's text, with no box to edit it");
      await shot(page, 'mf-122-processor-agents-notes');

      // nobody else sees it
      const hidden = async (who, key, signedIn = false) => {
        if (!signedIn) await switchTo(page, key);
        await page.evaluate((h) => { location.hash = h; }, taskHash);
        await page.waitForTimeout(4000);
        await waitSettled(page);
        const body = await page.locator('body').innerText();
        expect(body, `${who} can read the buyer agent's note`).not.toContain(text);
        await expect(page.locator('[data-agent-note="read"]')).toHaveCount(0);
        await expect(page.locator(`${noteBox}`)).toHaveCount(0);
        note(`${who}: the buyer agent's note is not on the buyer agent's task page`);
        await shot(page, `mf-122-${key}-cannot-see`);
      };
      // the Listing Agent: their own commission task has an empty My notes, and the buyer agent's task shows nothing
      await switchTo(page, 'listingAgent');
      await openMockFile(page);
      await openCommissionTask(page);
      await expect(page.locator('#tform [data-agent-note="edit"]')).toBeVisible();
      await expect(page.locator(`#tform ${noteBox}`)).not.toHaveValue(text);
      await shot(page, 'mf-122-listing-agent-own-notes-empty');
      await hidden('Listing Agent (opening the buyer agent task)', 'listingAgent', true);
      await hidden('Client-Buyer', 'buyer');
      await hidden('Client-Seller', 'seller');
    } finally {
      if (saved) {
        try {
          await switchTo(page, 'buyerAgent');
          await openMockFile(page);
          await openCommissionTask(page);
          await page.locator(`#tform ${noteBox}`).fill('');
          await page.locator('#tform button[data-mode="save"]').click();
          await page.locator('.toast', { hasText: 'Progress saved' }).last().waitFor({ timeout: 15000 });
        } catch (e) { console.log(`MF-122 cleanup of the note failed: ${e.message}`); }
      }
    }
  });
});

test.describe('MF-130: saved commission wire instructions', () => {
  test('MF-130: the buyer agent saves a wire default on the profile, it shows masked, and the Commission task pre-fills it', async ({ page, issues }) => {
    onTest('MF-130');
    test.setTimeout(300000);
    const bank = `E2E Test Bank ${run}`;
    const fake = { bankName: bank, accountName: 'E2E Buyeragent', routing: '021000021', account: '123456789012' };
    let saved = false;
    const card = () => page.locator('[data-wire-default-card]');
    const openCard = async () => {
      await openAgentProfile(page);
      await expect(card()).toBeVisible();
      await expect(card().locator('[data-wire-default-state]')).not.toHaveText('Loading…');
    };
    const wireCalls = [];
    page.on('response', async (r) => {
      const m = r.url().match(/rpc\/(get_my_wire_default(?:_masked)?)(?:\?|$)/);
      if (m) wireCalls.push(`${m[1]}:${r.status()}:${(await r.text().catch(() => '')).includes('bankName') ? 'has-bank' : 'no-bank'}`);
    });
    try {
      await signIn(page, 'buyerAgent');
      await openCard();
      for (const [k, v] of Object.entries(fake)) await card().locator(`[name="${k}"]`).fill(v);
      saved = true;
      await card().locator('[data-wire-default-save]').click();
      await expect(page.locator('.toast', { hasText: 'Wire instructions saved' }).last()).toBeVisible();
      const state = card().locator('[data-wire-default-state]');
      await expect(state).toContainText(`Saved: ${bank}, account ending 9012`);
      const shown = await card().innerText();
      expect(shown, 'the full account number is on the profile').not.toContain(fake.account);
      expect(shown, 'the full routing number is on the profile').not.toContain(fake.routing);
      for (const k of ['routing', 'account']) await expect(card().locator(`[name="${k}"]`)).toHaveValue('');
      await page.reload();
      await openCard();
      await expect(card().locator('[data-wire-default-state]')).toContainText(`Saved: ${bank}, account ending 9012`);
      expect(await card().innerText()).not.toContain(fake.account);
      note(`Buyer Agent: the profile reads "${(await card().locator('[data-wire-default-state]').innerText()).trim()}", with no full routing or account number on the page`);
      await shot(page, 'mf-130-buyer-agent-profile-masked');

      await openMockFile(page);
      await openCommissionTask(page);
      await page.locator('#tform select[name="payout_method"]').selectOption('Wire');
      const prompt = page.locator('#tform [data-wire-default-prompt]');
      await page.waitForTimeout(2000);
      note(`Buyer Agent: after choosing Wire the task has ${await prompt.count()} wire question box(es), payout reads "${await page.locator('#tform select[name="payout_method"]').inputValue()}", page errors: ${JSON.stringify(freshIssues(issues)).slice(0, 300)}; wire reads: ${wireCalls.join(', ')}`);
      await shot(page, 'mf-130-commission-task-after-wire-choice');
      await expect(prompt).toBeVisible();
      await expect(prompt).toContainText('Send to the wire instructions previously provided?');
      await expect(prompt.locator('input[name="wd_choice"][value="yes"]')).toBeChecked();
      await expect(page.locator('#tform [name="bank_name"]')).toHaveValue(bank);
      await expect(page.locator('#tform [name="account_name"]')).toHaveValue(fake.accountName);
      await expect(page.locator('#tform [name="routing"]')).toHaveValue(fake.routing);
      await expect(page.locator('#tform [name="account"]')).toHaveValue(fake.account);
      note('Buyer Agent: choosing Wire on the Commission task asks the question, Yes is selected, and the four boxes are filled from the saved default');
      await shot(page, 'mf-130-commission-task-prefilled');
      await prompt.locator('input[name="wd_choice"][value="no"]').check();
      for (const k of ['bank_name', 'account_name', 'routing', 'account']) await expect(page.locator(`#tform [name="${k}"]`)).toHaveValue('');
      await prompt.locator('input[name="wd_choice"][value="yes"]').check();
      await expect(page.locator('#tform [name="bank_name"]')).toHaveValue(bank);

      // another agent has no saved default, so no question
      await switchTo(page, 'listingAgent');
      await openMockFile(page);
      await openCommissionTask(page);
      await page.locator('#tform select[name="payout_method"]').selectOption('Wire');
      await expect(page.locator('#tform [name="bank_name"]')).toBeVisible();
      await expect(page.locator('#tform [data-wire-default-prompt]')).toBeHidden();
      await expect(page.locator('#tform [name="bank_name"]')).toHaveValue('');
      await shot(page, 'mf-130-listing-agent-no-prompt');
    } finally {
      if (saved) {
        try {
          await switchTo(page, 'buyerAgent');
          await openCard();
          const clear = card().locator('[data-wire-default-clear]');
          if (await clear.isVisible()) {
            await clear.click();
            await page.locator('.toast', { hasText: 'Saved wire instructions removed' }).last().waitFor({ timeout: 15000 });
          }
        } catch (e) { console.log(`MF-130 cleanup of the saved wire default failed: ${e.message}`); }
      }
    }
  });
});

test.describe('MF-130 fix 2: role checks for the saved wire default on the Commission task', () => {
  const BULLET = '\u2022';
  const card = (page) => page.locator('[data-wire-default-card]');
  const openCard = async (page) => {
    await openAgentProfile(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('[data-wire-default-state]')).not.toHaveText('Loading…');
  };
  /* Save a fake wire default on the signed-in agent's own My Agent Profile. Returns true when this call saved it. */
  const saveDefault = async (page, fake) => {
    await openCard(page);
    for (const [k, v] of Object.entries(fake)) await card(page).locator(`[name="${k}"]`).fill(v);
    await card(page).locator('[data-wire-default-save]').click();
    await expect(page.locator('.toast', { hasText: 'Wire instructions saved' }).last()).toBeVisible();
    await expect(card(page).locator('[data-wire-default-state]')).toContainText(`Saved: ${fake.bankName}, account ending ${fake.account.slice(-4)}`);
  };
  const clearDefault = async (page) => {
    await openCard(page);
    const clear = card(page).locator('[data-wire-default-clear]');
    if (await clear.isVisible()) {
      await clear.click();
      await expect(page.locator('.toast', { hasText: 'Saved wire instructions removed' }).last()).toBeVisible();
      await expect(card(page).locator('[data-wire-default-state]')).toContainText('Nothing saved yet.');
    }
  };
  const chooseWire = async (page) => {
    await openCommissionTask(page);
    await page.locator('#tform select[name="payout_method"]').selectOption('Wire');
    await page.waitForTimeout(2000);
  };
  const trackWireReads = (page) => {
    const calls = [];
    page.on('response', async (r) => {
      const m = r.url().match(/rpc\/(get_my_wire_default(?:_masked)?)(?:\?|$)/);
      if (!m) return;
      const body = await r.text().catch(() => '');
      calls.push(`${m[1]}:${r.status()}:${body.includes('bankName') ? 'has-bank' : 'no-bank'}:${body.includes('"masked"') ? 'masked' : 'full'}`);
    });
    return calls;
  };
  const BANK_BOXES = ['bank_name', 'account_name', 'routing', 'account'];
  /* (c) The hosted commissions template still ends with the old sentence; the Commission task must not show it. */
  const expectNoStaleSentence = async (page, label) => {
    const text = await page.locator('#tform').innerText();
    expect(text, `${label}: the stale sentence is on the Commission task`).not.toContain('not built yet');
    // MF-131 (Matt, Dec 14 2026, PR 643): agents no longer see the Agent fees box, so the Commission task note an agent reads no longer names it.
    // The note is still required: it now tells the agent to type the commission in Commission ($), or that CLA Title enters it.
    expect(text, `${label}: the commission note still points to the Agent fees box`).not.toContain('Agent fees box');
    expect(text, `${label}: the commission note is missing`).toMatch(/Commission \(\$\)|CLA Title enters your commission/);
    note(`${label}: the Commission task does not say "not built yet"`);
  };

  test('MF-130: the Listing Agent has a saved wire default, and the Listing Agent Commission task asks no previously-provided question', async ({ page }) => {
    onTest('MF-130');
    test.setTimeout(300000);
    const fake = { bankName: `E2E Test Bank L ${run}`, accountName: 'E2E Listagent', routing: '021000021', account: '123456785678' };
    const calls = trackWireReads(page);
    let saved = false;
    try {
      await signIn(page, 'listingAgent');
      await saveDefault(page, fake);
      saved = true;
      note('Listing Agent: a fake wire default is saved on the Listing Agent My Agent Profile');
      await openMockFile(page);
      await chooseWire(page);
      await expect(page.locator('#tform [name="bank_name"]')).toBeVisible();
      const prompt = page.locator('#tform [data-wire-default-prompt]');
      expect(await prompt.count(), 'the previously-provided question is on the Listing Agent Commission task').toBe(0);
      const text = await page.locator('#tform').innerText();
      expect(text).not.toContain('previously provided');
      for (const k of BANK_BOXES) {
        const box = page.locator(`#tform [name="${k}"]`);
        await expect(box).toBeVisible();
        expect(await box.inputValue(), `${k} is pre-filled from the saved default`).toBe('');
      }
      note(`Listing Agent: with a saved default on file, after choosing Wire there is no previously-provided question and the four bank boxes are empty; wire reads: ${calls.join(', ')}`);
      await expectNoStaleSentence(page, 'Listing Agent (saved default on file)');
      await shot(page, 'mf-130-fix2-listing-agent-saved-default-no-prompt');
    } finally {
      if (saved) {
        try { await switchTo(page, 'listingAgent'); await clearDefault(page); } catch (e) { console.log(`MF-130 listing cleanup failed: ${e.message}`); }
      }
    }
  });

  test('MF-130: a masked (View as) saved default is not offered or pre-filled on the Buyer Agent Commission task', async ({ page }) => {
    onTest('MF-130');
    test.setTimeout(300000);
    const fake = { bankName: `E2E Test Bank V ${run}`, accountName: 'E2E Buyeragent', routing: '021000021', account: '123456789012' };
    let saved = false;
    let maskedServed = 0;
    try {
      await signIn(page, 'buyerAgent');
      await saveDefault(page, fake);
      saved = true;
      // Real staff View as is not available to the e2e accounts on TEST (it needs the Super admin locked link; Demo mode only shows seeded demo users and
      // cannot save). The database answers get_my_wire_default with masked numbers and "masked": true while staff view as an agent. This answers that one
      // read the same way, in the browser only, and leaves the database alone. The Buyer Agent's own session is signed in.
      await page.route(/\/rpc\/get_my_wire_default(\?|$)/, async (route) => {
        const res = await route.fetch();
        let d = null;
        try { d = await res.json(); } catch (e) { d = null; }
        if (d && d.bankName) {
          maskedServed++;
          d = { ...d, routing: BULLET.repeat(4) + String(d.routing || '').slice(-4), account: BULLET.repeat(4) + String(d.account || '').slice(-4), masked: true };
        }
        await route.fulfill({ response: res, json: d });
      });
      await openMockFile(page);
      await chooseWire(page);
      await expect(page.locator('#tform [name="bank_name"]')).toBeVisible();
      expect(maskedServed, 'the Commission task did not read the saved wire default').toBeGreaterThan(0);
      expect(await page.locator('#tform [data-wire-default-prompt]').count(), 'the previously-provided question is offered for a masked default').toBe(0);
      const text = await page.locator('#tform').innerText();
      expect(text).not.toContain('previously provided');
      expect(text, 'masked bullets are shown on the Commission task').not.toContain(BULLET);
      for (const k of BANK_BOXES) expect(await page.locator(`#tform [name="${k}"]`).inputValue(), `${k} is pre-filled from a masked default`).toBe('');
      note(`Buyer Agent with the saved-default read answered as masked (View as answer): no previously-provided question, no bullets, four bank boxes empty; masked answers served: ${maskedServed}`);
      await expectNoStaleSentence(page, 'Buyer Agent (masked View as answer)');
      await shot(page, 'mf-130-fix2-masked-view-as-no-prompt');
      await page.unroute(/\/rpc\/get_my_wire_default(\?|$)/);
    } finally {
      if (saved) {
        try { await switchTo(page, 'buyerAgent'); await clearDefault(page); } catch (e) { console.log(`MF-130 buyer cleanup failed: ${e.message}`); }
      }
    }
  });

});
