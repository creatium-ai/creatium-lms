import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

const TITLE = 'Handling price objections';
const SHOWN_CODE = /^[2-9A-Z]{4} [2-9A-Z]{4}$/;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Turns it on for a course that is not listed, and replaces the first code. Answers both. */
async function makeCodes(page: Page) {
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  await page.getByRole('switch', { name: 'Let people enroll themselves' }).click();
  await page.getByRole('radio', { name: 'With a code' }).click();
  await page.getByText('Show the course on the Courses page').click();
  await button(page, 'Save changes').click();
  const shown = page.getByRole('group', { name: 'Enrollment' }).getByText(SHOWN_CODE);
  await expect(shown).toBeVisible();
  const old = await shown.innerText();
  await button(page, 'New code').click();
  await button(page, 'Make a new code').click();
  await expect(page.getByText('The new code is ready.')).toBeVisible();
  return { old, now: await shown.innerText() };
}

test('a learner joins a course that is not listed with its code', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  const { old, now } = await makeCodes(page);
  expect(now).not.toBe(old);

  await signInAs('new-learner');
  await learner.open();
  await expect(learner.message('No courses yet')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await learner.button('I have a code').click();
  const field = page.getByLabel('Code', { exact: true });
  await expect(field).toBeFocused();
  await field.fill(old);
  await field.press('Enter');
  await expect(page.getByText('This code does not open a course.')).toBeVisible();

  await field.fill(now.toLowerCase());
  await button(page, 'Join').click();
  await expect(page).toHaveURL(`/courses/${COURSES.link}`);
  await expect(learner.heading(TITLE)).toBeVisible();

  await learner.open();
  await expect(learner.row(TITLE)).toHaveCount(1);
});

test('a code for a course that asks first sends a request', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  const { now } = await makeCodes(page);
  const card = page.getByRole('group', { name: 'How people join' });
  await card.getByRole('radio', { name: 'Ask first' }).click();
  await button(page, 'Save changes').click();
  await expect(card.getByText('Saved.')).toBeVisible();

  await signInAs('new-learner');
  await learner.open();
  await learner.button('I have a code').click();
  await page.getByLabel('Code', { exact: true }).fill(now);
  await button(page, 'Join').click();
  await expect(page.getByRole('dialog', { name: 'Request sent' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // The one with the word: the cross above has the same name.
  await button(page, 'Close').filter({ hasText: 'Close' }).click();
  await expect(learner.row(TITLE).getByRole('button')).toHaveText('Requested');
});
