import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';

test.skip(noMockApi, 'signs in through the mock API');

const LOG = '/admin/analytics/log';
const steps = (page: Page) =>
  page.getByRole('region', { name: 'Learning steps' }).getByRole('listitem');

test('an admin finds who completed one course', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto('/admin/analytics');
  await page.getByRole('link', { name: 'Learning log' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Learning log' })).toBeVisible();
  await expect(steps(page).first()).toBeVisible();
  await expectSound(page);

  await page.goto(`${LOG}?course=${COURSES.crowded}`);
  await page.getByRole('combobox', { name: 'What they did' }).click();
  await page.getByRole('option', { name: 'Completed a course' }).click();
  await expect(page).toHaveURL(`${LOG}?course=${COURSES.crowded}&kind=course_completed`);
  await expect(steps(page).first()).toContainText('completed the course Data privacy');
  await expect(steps(page).filter({ hasText: 'started' })).toHaveCount(0);
  await expectSound(page);

  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(LOG);
});

test('a manager of a team reads about its people only', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`${LOG}?size=100`);
  await expect(steps(page).first()).toBeVisible();
  const all = await steps(page).count();
  await signInAs('unit-manager');
  await page.goto(`${LOG}?size=100`);
  await expect(page.getByRole('heading', { level: 1, name: 'Learning log' })).toBeVisible();
  await expect(steps(page).first()).toBeVisible();
  expect(await steps(page).count()).toBeLessThan(all);
});
