// An author goes through a course as its learners will, before it goes live.
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses, changeElsewhere } from '../../../helpers/courses-api';
import { stored } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { packagesInOwnTab } from '../../../helpers/preview-package';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED, LAB_ID } from '../../../mock-api/modules-data';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const ID = COURSES.divided;
const PREVIEW = `/courses/${ID}/preview`;
const NOTHING_SAVED = 'Preview. Nothing is saved.';
const OPENS_A_LESSON = new RegExp(`^/learner-api${PREVIEW}/items/[^/]+/(open|open-page)$`);

test.skip(noMockApi, 'signs in through the mock API');

/** Everything the pages send to the server, other than what they only read. */
function followSent(page: Page): string[] {
  const sent: string[] = [];
  page.context().on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== 'GET' && pathname.startsWith('/learner-api/')) {
      sent.push(pathname);
    }
  });
  return sent;
}

test('an author goes through the lessons of a draft, and nothing is saved', async ({
  page,
  context,
  request,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  const courses = new CoursesPage(page);
  const sent = followSent(page);
  const token = await signInAs('author');
  await changeElsewhere(request, token, ID, { inOrder: true });

  await test.step('the page of the draft leads to the course as learners see it', async () => {
    await courses.openCourse(ID);
    await courses.main.getByRole('link', { name: 'See it as a learner' }).click();
    await expect(page).toHaveURL(new RegExp(`${PREVIEW}$`));
    await expect(learner.heading('Joining the team')).toBeVisible();
    await expect(learner.main.getByText(NOTHING_SAVED)).toBeVisible();
  });

  await test.step('its first lesson opens', async () => {
    const lesson = learner.link(new RegExp(DIVIDED.welcome));
    if ((await lesson.count()) === 0) {
      await learner.button(new RegExp(DIVIDED.basics)).click();
    }
    await lesson.first().click();
    await expect(learner.heading(DIVIDED.welcome)).toBeVisible();
    await expect(learner.main.getByText(NOTHING_SAVED)).toBeVisible();
  });

  await test.step('a lesson whose turn has not come opens anyway', async () => {
    await expect(learner.next).toHaveCount(0);
    await learner.link(`Skip to ${DIVIDED.tour}`).click();
    await expect(learner.main.getByText('This lesson is not open yet')).toBeVisible();
    await learner.button('Open it anyway').click();
    await expect(learner.button('Play video')).toBeVisible();
  });

  await test.step('finishing the first lesson opens the next one, as for a learner', async () => {
    await learner.previous.click();
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      learner.button(/^Open the page/).click(),
    ]);
    await expect(tab.getByRole('main')).toContainText('A page outside the LMS');
    await tab.close();
    await learner.button('I have finished').click();
    await expect(learner.itemCompleted).toBeVisible();
    await expect(learner.next).toHaveAccessibleName(`Next lesson: ${DIVIDED.tour}`);
  });

  await test.step('the video plays', async () => {
    await learner.next.click();
    await learner.button('Play video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(1.5);
  });

  await test.step('a package plays, and says that nothing of it is saved', async () => {
    await learner.link(`Skip to ${DIVIDED.lab}`).click();
    await learner.button('Open it anyway').click();
    await learner.start('Start the lesson');
    await learner.inLesson('Finish the lesson').click();
    await expect(learner.main.getByText(/^You have finished in the lesson\./)).toBeVisible();
    await learner.button('Close the lesson').click();
    await expect(
      learner.main.getByText('The lesson is closed. This is a preview, so nothing was saved here.'),
    ).toBeVisible();
    await expect(learner.itemCompleted).toBeVisible();
  });

  await test.step('no attempt was started, and no progress was sent', async () => {
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((path) => !OPENS_A_LESSON.test(path))).toEqual([]);
    const { calls } = await stored(request, token, ID);
    expect([calls.launch, calls.progress, calls.complete]).toEqual([0, 0, 0]);
  });

  await test.step('it leads back to the draft', async () => {
    await learner.link('Back to the course').click();
    await expect(page).toHaveURL(new RegExp(`/admin/courses/${ID}$`));
  });
});

test('a cmi5 package that needs a tab of its own is done once it was opened', async ({
  page,
  context,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  await signInAs('author');
  await packagesInOwnTab(page);
  await learner.open(`${PREVIEW}/items/${LAB_ID}`);
  await learner.button('Start the lesson').click();
  await expect(
    learner.main.getByText('This is a preview, so nothing is saved here.'),
  ).toBeVisible();
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.main.getByRole('link', { name: /^Open the lesson/ }).click(),
  ]);
  await expect(tab.getByRole('heading', { name: 'The lesson itself' })).toBeVisible();
  await tab.close();
  await expect(
    learner.main.getByText(/In this preview it is done once you opened it/),
  ).toBeVisible();
  await expect(learner.itemCompleted).toBeVisible();
});

test('a course of one lesson opens as that lesson', async ({ page, signInAs }) => {
  const learner = new LearnerModulesPage(page);
  await signInAs('author');
  await learner.open(`/courses/${COURSES.draft}/preview`);
  await expect(learner.heading('Renewal call practice')).toBeVisible();
  await expect(learner.main.getByText(NOTHING_SAVED)).toBeVisible();
  await expect(learner.button('Play video')).toBeVisible();
});

test('a learner gets no preview', async ({ page, signInAs }) => {
  const learner = new LearnerModulesPage(page);
  await signInAs('modules-learner');
  await learner.open(PREVIEW);
  await expect(learner.message('This course does not exist')).toBeVisible();
});

test('a course that was deleted meanwhile says so', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([
    /^HTTP 404: \S+\/preview\/(?:items\/[^/]+\/open|outline)$/,
    /^console error: Failed to load resource: .*404/,
  ]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('author');
  await learner.open(`/courses/${COURSES.draft}/preview`);
  await expect(learner.button('Play video')).toBeVisible();
  await controlCourses(request, token, { op: 'delete', id: COURSES.draft });

  await learner.button('Play video').click();
  await expect(learner.message('This course does not exist')).toBeVisible();
  await expect(learner.link('Back to Courses')).toHaveAttribute('href', '/admin/courses');
  await page.reload();
  await expect(learner.message('This course does not exist')).toBeVisible();
  await expect(learner.link('Back to Courses')).toHaveAttribute('href', '/admin/courses');
});
