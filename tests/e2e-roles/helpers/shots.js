import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';

/* Passing screenshots for the Matt-queue specs (Test Bot read-back).
 * Playwright only keeps a screenshot when a test fails. Each shot here is written to
 * tests/e2e-roles/artifacts/matt-queue/<name>.png and also attached to the test, and the workflow uploads that folder
 * as the e2e-roles-screenshots artifact on every run, pass or fail. Fake data only. No sign-in page is ever shot. */
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'artifacts', 'matt-queue');

export async function shot(page, name) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name.replace(/[^a-z0-9._-]+/gi, '-')}.png`);
  const body = await page.screenshot({ path: file, fullPage: true });
  await test.info().attach(name, { body, contentType: 'image/png' });
  return file;
}

/* A plain-words line that lands in the run log, so the PASS reason is readable without opening a picture. */
export function note(line) {
  console.log(`MATT-QUEUE ${test.info().title.split(':')[0]} | ${line}`);
  test.info().annotations.push({ type: 'observed', description: String(line).slice(0, 300) });
}
