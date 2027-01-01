import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { takePicture } from './take-picture';

const PLACE = '/admin/analytics';
const NAME = 'Who is overdue';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of a saved report and its email', async ({ page, signInAs }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await signInAs('manager');
  await page.goto(PLACE);
  const link = page.getByRole('link', { name: 'Saved reports' });
  await expect(link).toBeVisible();
  await takePicture(page, 'reports-1-links-in-analytics', link);

  await link.click();
  await press('New report');
  await page.getByRole('textbox', { name: 'Name' }).fill(NAME);
  await takePicture(page, 'reports-2-form');

  await press('Save');
  await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(page.getByText('Fire safety').filter({ visible: true }).first()).toBeVisible();
  await takePicture(page, 'reports-3-report');

  const choice = page.getByRole('combobox', { name: 'Email it to me' });
  await choice.click();
  await page.getByRole('option', { name: 'Every Monday' }).click();
  await expect(page.getByText('Saved. You get it by email from the next one on.')).toHaveCount(2);
  await takePicture(page, 'reports-4-email-card', choice);

  await page.goto(`${PLACE}/reports`);
  await expect(page.getByRole('link', { name: NAME })).toBeVisible();
  await takePicture(page, 'reports-5-list');
});

test('picture of who may not finish in time', async ({ page, signInAs }) => {
  const list = 'People who may not finish in time';
  await signInAs('admin');
  await page.goto(`${PLACE}/at-risk`);
  const people = page.getByRole('table', { name: list }).or(page.getByRole('list', { name: list }));
  await expect(people.filter({ visible: true }).getByRole('link').first()).toBeVisible();
  await takePicture(page, 'at-risk-1-people');
});

test('picture of the learning log', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`${PLACE}/log`);
  const steps = page.getByRole('region', { name: 'Learning steps' }).getByRole('listitem');
  await expect(steps.first()).toBeVisible();
  await takePicture(page, 'log-1-steps');
});
