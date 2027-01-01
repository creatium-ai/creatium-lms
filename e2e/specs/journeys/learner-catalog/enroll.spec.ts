import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectBelow, expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

const TITLE = 'Handling price objections';

async function offerCourse(page: Page) {
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  const toggle = page.getByRole('switch', { name: 'Let people enroll themselves' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  const save = page.getByRole('button', { name: 'Save changes' });
  const hint = page.getByText('only people who have never been enrolled');
  await expectBelow(hint, save);
  await save.click();
  await expect(page.getByText('Enrollment setting saved.')).toBeVisible();
}

test('an admin offers a course and a learner enrolls on the Courses page', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  const notEnrolled = learner.button('Not enrolled');
  await signInAs('new-learner');
  await learner.open();
  await expect(learner.message('No courses yet')).toBeVisible();
  await expect(notEnrolled).toHaveCount(0);

  await signInAs('admin');
  await offerCourse(page);

  await signInAs('new-learner');
  await page.goto('/learner');
  // By role: while Home loads, the browser can hold a hidden copy of the text.
  const offer = page.getByRole('paragraph').filter({ hasText: 'There are courses you can join.' });
  await expect(offer).toBeVisible();
  await page.getByRole('link', { name: 'See courses' }).click();
  await expect(notEnrolled).toBeVisible();
  // The address the courses to join had before.
  await page.goto('/learner/catalog');
  await expect(page).toHaveURL('/courses');
  await notEnrolled.click();
  await expect(learner.row(TITLE)).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await learner.button(`Enroll in ${TITLE}`).click();
  const open = learner.courseLink(TITLE);
  await expect(open).toBeFocused();
  await expect(learner.row(TITLE)).toContainText('Not started');
  await open.click();
  await expect(learner.heading(TITLE)).toBeVisible();

  // The list the browser kept says the same as a new one.
  await page.goBack();
  await expect(learner.row(TITLE)).toHaveCount(1);
  await expect(learner.button(`Enroll in ${TITLE}`)).toHaveCount(0);
  await learner.open();
  await expect(learner.row(TITLE)).toHaveCount(1);
  await expect(notEnrolled).toHaveCount(0);
});
