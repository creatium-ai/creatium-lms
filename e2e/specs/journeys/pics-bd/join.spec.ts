import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { takePicture } from './take-picture';

const DOMAINS = 'Email domains';
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

test.skip(noMockApi, 'uses a code and a company of the mock API');

test('pictures of somebody who joins with a work email', async ({ page }) => {
  await page.goto('/lake-school');
  const way = page.getByRole('link', { name: 'Join with your work email' });
  await expect(way).toBeVisible();
  await takePicture(page, 'join-1-sign-in', way);

  await way.click();
  await expect(heading(page, 'Create your account')).toBeVisible();
  await takePicture(page, 'join-2-email');

  await page.getByLabel('Work email').fill('waits@lake-school.example');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  await takePicture(page, 'join-3-code');

  await page.getByLabel('Code', { exact: true }).fill('015237');
  await expect(heading(page, 'Almost there')).toBeVisible();
  await takePicture(page, 'join-4-waits-for-a-yes');
});

test('pictures of an admin who turns it on and sees who waits', async ({ page, signInAs }) => {
  const open = () => page.getByRole('button', { name: /^Joining by work email/ }).click();
  await signInAs('it-admin');
  await page.goto('/admin/settings/sign-in');
  await open();
  await page.getByRole('switch', { name: 'People can join by themselves' }).click();
  await page.getByLabel(DOMAINS).fill('lake-school.example');
  await takePicture(page, 'join-5-settings', page.getByLabel(DOMAINS));

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const told = page.getByRole('region', { name: 'Joining by work email' }).getByRole('status');
  await expect(told).toHaveText('Saved.');
  // Somebody waits, so the row is open already.
  await page.reload();
  const waiting = page.getByRole('heading', { name: 'Waiting for you' });
  await expect(waiting).toBeVisible();
  await takePicture(page, 'join-6-who-waits', waiting);

  await page.goto('/admin/people');
  await expect(page.getByText('2 people want to join.')).toBeVisible();
  await takePicture(page, 'join-7-people');
});
