import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'needs the mock API to create a second LMS');

const LIST = '/account/lms';
const LEARNER = '/learner';
const FIRST = /Example School/;
const SECOND = 'Cedar QA Clinic';
const changed = (page: Page) => page.getByRole('dialog', { name: 'You opened another LMS' });

async function openLearnerHome(page: Page, company: RegExp): Promise<void> {
  await page.goto(LIST);
  await Promise.all([
    page.waitForURL(/\/admin(?:\/setup)?$/, { waitUntil: 'load' }),
    page.getByRole('link', { name: company }).click(),
  ]);
  await page.goto(LEARNER);
  const companyId = await openCompanyId(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lms_open'))).toBe(companyId);
}

function openCompanyId(page: Page): Promise<string | undefined> {
  return page
    .context()
    .cookies()
    .then((cookies) => cookies.find(({ name }) => name === 'lms_company')?.value);
}

test('switching LMSs warns the learner’s other tab and reload follows the selected LMS', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/account/lms/new');
  await page.getByLabel('Company name').fill(SECOND);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible();
  await expect
    .poll(async () =>
      (await context.cookies()).some(({ name }) => name.startsWith('lms_setup_opened_')),
    )
    .toBe(true);

  await openLearnerHome(page, FIRST);
  const original = await openCompanyId(page);
  expect(original).toBeTruthy();
  const other = await context.newPage();
  await openLearnerHome(other, new RegExp(SECOND));
  expect(await openCompanyId(other)).not.toBe(original);
  const stale = changed(page);
  await expect(stale).toBeVisible();
  await expect(stale.getByRole('button', { name: 'Reload this page' })).toBeVisible();
  await expectNoA11yViolations(page);

  await openLearnerHome(page, FIRST);
  const back = changed(other);
  await expect(back).toBeVisible();
  await Promise.all([
    other.waitForEvent('framenavigated', {
      predicate: (frame) =>
        frame === other.mainFrame() && new URL(frame.url()).pathname === LEARNER,
    }),
    back.getByRole('button', { name: 'Reload this page' }).click(),
  ]);
  await expect(other).toHaveURL(LEARNER);
  await expect(
    other.getByRole('main').getByRole('heading', { name: 'Home', level: 1 }),
  ).toBeVisible();
  await expect(back).toHaveCount(0);
  await expect.poll(() => openCompanyId(other)).toBe(original);
  await expectNoHorizontalOverflow(other);
  await other.close();
});
