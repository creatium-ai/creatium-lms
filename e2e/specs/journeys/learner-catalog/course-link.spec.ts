import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { COURSES } from '../../../mock-api/courses-data';
import { LearnerPage } from '../../../pages/learner-page';

const TITLE = 'Handling price objections';
const SAVE = 'Save changes';
const CLOSED = 'You are not enrolled in this course';
const SHOWN_CODE = /^[2-9A-Z]{4} [2-9A-Z]{4}$/;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Lets people enroll themselves, with `choose` for how. */
async function offer(page: Page, choose?: () => Promise<void>) {
  await page.goto(`/admin/courses/${COURSES.link}`);
  await page.getByRole('tab', { name: 'Details' }).click();
  await page.getByRole('switch', { name: 'Let people enroll themselves' }).click();
  await choose?.();
  await button(page, SAVE).click();
  await expect(page.getByRole('group', { name: 'How people join' })).toBeVisible();
}

test('a learner enrolls behind the link of a course', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('new-learner');
  await learner.openCourse(COURSES.link);
  await expect(learner.heading(CLOSED)).toBeVisible();
  await expect(learner.main.getByRole('button')).toHaveCount(0);

  await signInAs('admin');
  await offer(page);
  await signInAs('new-learner');
  await learner.openCourse(COURSES.link);
  const enroll = learner.button(`Enroll in ${TITLE}`);
  await atEverySize(page, () => expect(enroll).toBeVisible());
  await enroll.click();
  await expect(learner.heading(TITLE)).toBeVisible();
  await expect(page).toHaveURL(`/courses/${COURSES.link}`);
});

test('a learner asks to join behind the link', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  await offer(page);
  const card = page.getByRole('group', { name: 'How people join' });
  await card.getByRole('radio', { name: 'Ask first' }).click();
  await card.getByRole('button', { name: SAVE }).click();
  await expect(card.getByText('Saved.')).toBeVisible();

  await signInAs('new-learner');
  await learner.openCourse(COURSES.link);
  await learner.button(`Ask to join ${TITLE}`).click();
  await expect(learner.main.getByText(/^You asked to join/)).toBeVisible();
  await expect(learner.main.getByRole('button')).toHaveText('Requested');
  await page.reload();
  await expect(learner.main.getByRole('button')).toHaveText('Requested');
});

test('a learner opens a course that is not listed with its link and its code', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('admin');
  await offer(page, async () => {
    await page.getByRole('radio', { name: 'With a code' }).click();
    await page.getByText('Show the course on the Courses page').click();
  });
  const code = await page
    .getByRole('group', { name: 'Enrollment' })
    .getByText(SHOWN_CODE)
    .innerText();

  await signInAs('new-learner');
  await learner.openCourse(COURSES.link);
  await expect(learner.main).not.toContainText(TITLE);
  await learner.button('Join with a code').click();
  await page.getByLabel('Code', { exact: true }).fill(code);
  await button(page, 'Join').click();
  await expect(learner.heading(TITLE)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
