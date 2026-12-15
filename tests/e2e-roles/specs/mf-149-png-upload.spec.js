/* MF-149 (Matt Landsberg, Dec 14 2026, Gmail 1a27659a51e4f60c; confirmed Gmail 1a2769b722dc05be): a .png (Mac screenshot) uploads to Documents.
 * PR 644 fixed it for every role; this proves it per role with the real role logins (the repo's GitHub secrets). Seller, buyer, listing agent. */
import { test, expect, signIn, openMockFile, freshIssues, runId } from '../fixtures.js';
import { gotoHash, dealId, uploadMacScreenshotPng } from '../helpers/portal.js';

for (const [key, label] of [['seller', 'seller'], ['buyer', 'buyer'], ['listingAgent', 'listing agent']]) {
  test(`${label} can upload a Mac screenshot .png to Documents (MF-149)`, async ({ page, issues }) => {
    test.setTimeout(120000);
    await signIn(page, key);
    await openMockFile(page);
    await gotoHash(page, `#/deals/${dealId(page)}/documents`);
    const result = await uploadMacScreenshotPng(page, runId());
    expect(result.offered, `${label} is offered Upload here`).toBeTruthy();
    expect(freshIssues(issues)).toEqual([]);
  });
}
