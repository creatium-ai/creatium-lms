import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectBelow, expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

/** The search ends where the courses end, and its hint is as readable as the words around it. */
async function expectSearchFits(main: Locator) {
  const right = (one: Locator) => one.evaluate((part) => part.getBoundingClientRect().right);
  const input = main.getByRole('searchbox');
  const label = input.locator('..');
  expect(await right(label)).toBeCloseTo(await right(main.getByRole('list')), 0);
  const words = await label.evaluate((part) => getComputedStyle(part).color);
  const hint = await input.evaluate((part) => getComputedStyle(part, '::placeholder').color);
  expect(hint).toBe(words);
}

test('an admin lists a course and a learner enrolls from the catalog', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  const title = 'Handling price objections';
  const menu = page.getByRole('navigation', { name: 'Main' });
  const catalog = menu.getByRole('link', { name: 'Catalog' });
  await signInAs('new-learner');
  await learner.open();
  await expect(menu).toBeVisible();
  await expect(catalog).toHaveCount(0);

  await signInAs('admin');
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  const toggle = page.getByRole('switch', { name: 'Show in the catalog' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  const save = page.getByRole('button', { name: 'Save changes' });
  const hint = page.getByText('Anyone in your organization can enroll');
  await expectBelow(hint, save);
  await save.click();
  await expect(page.getByText('Catalog setting saved.')).toBeVisible();

  await signInAs('new-learner');
  await learner.open();
  await catalog.click();
  await expect(page).toHaveURL('/learner/catalog');
  await expect(learner.heading('Course catalog')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectSearchFits(learner.main);
  await learner.button(`Enroll in ${title}`).click();
  const open = learner.link('Open course');
  await expect(open).toBeFocused();
  await open.click();
  await expect(learner.heading(title)).toBeVisible();
  await learner.open();
  await expect(learner.row(title)).toHaveCount(1);
  await catalog.click();
  await expect(learner.main).toContainText('No new courses are available.');
});
