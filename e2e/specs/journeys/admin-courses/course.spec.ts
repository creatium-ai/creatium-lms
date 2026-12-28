import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { expectEvenSpace } from '../../../helpers/layout';
import { holdAnswers, loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { PEOPLE } from '../../../mock-api/personas';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin unpublishes a course after being asked', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  // The place for a message is always there, and takes no room until it has one.
  const place = courses.messages;
  await expect(place).toHaveCSS('height', '0px');
  await expect(place).toHaveCSS('margin-bottom', '0px');
  await courses.chooseCourseAction('Unpublish');
  await expectSound(page);
  await courses.confirm('Unpublish').click();
  await expect(courses.more).toBeFocused();
  await expect(
    courses.main.getByText('Unpublished. Learners can no longer open it.'),
  ).toBeVisible();
  await expect(courses.button('Next: review')).toBeVisible();
});

test('Back shows a course as unpublished, also when nothing was answered', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  // The change arrives and is saved. Only its answer is lost.
  const answerAgain = await loseAnswers(page, `${COURSES_PATH}/${COURSES.link}*`);
  await courses.chooseCourseAction('Unpublish');
  await courses.confirm('Unpublish').click();
  await expect(courses.messages.getByRole('alert')).toBeVisible();
  await answerAgain();

  await courses.main.getByRole('link', { name: 'Courses', exact: true }).click();
  await expect(page).toHaveURL(COURSES_PATH);
  await page.goBack();
  await courses.openTab('Details');
  await expect(courses.button('Next: review')).toBeVisible();
  await courses.openMore();
  await expect(courses.courseAction('Unpublish')).toHaveCount(0);
});

test('someone who leaves while a course is published stays where they went', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const course = `${COURSES_PATH}/${COURSES.draft}`;
  await signInAs('admin');
  await courses.openCourse(COURSES.draft);
  await courses.button('Next: review').click();
  await courses.heading('Review and publish').waitFor();
  const { isDone, letGo } = await holdAnswers(page, `${course}/publish`);
  await courses.main.getByRole('heading', { name: 'Curriculum' }).click();
  await courses.button(/^Publish/).click();
  await isDone;
  await page.goBack();
  await expect(page).toHaveURL(course);
  await courses.openTab('Details');

  const answered = page.waitForResponse((answer) => answer.request().method() === 'POST');
  letGo();
  await answered;
  await courses.openMore();
  await expect(courses.courseAction('Unpublish')).toBeVisible();
  await expect(page).toHaveURL(course);

  // Read again, the last step has nothing left to publish and says so.
  await page.goForward();
  await expect(courses.heading('Your course is live')).toBeVisible();
});

test('publish respects an exit link while the selected page is still loading', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const course = `${COURSES_PATH}/${COURSES.draft}`;
  await signInAs('admin');
  await courses.openCourse(COURSES.draft);
  await courses.button('Next: review').click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  const write = await holdAnswers(page, `${course}/publish`);
  await courses.main.getByRole('heading', { name: 'Curriculum' }).click();
  await courses.button(/^Publish/).click();
  await write.isDone;

  let finishExit = (): void => undefined;
  const exiting = new Promise<void>((resolve) => (finishExit = resolve));
  const exit = page.waitForRequest((request) => new URL(request.url()).searchParams.has('added'));
  await page.route(
    (url) => url.pathname === course && url.searchParams.has('added'),
    async (route) => {
      await exiting;
      await route.continue();
    },
  );
  await courses.main.getByRole('link', { name: 'Leave this course' }).click();
  await exit;
  await expect(courses.heading('Review and publish')).toBeVisible();
  const answered = page.waitForResponse((response) => response.request().method() === 'POST');
  write.letGo();
  await (await answered).finished();
  finishExit();
  await expect(page).toHaveURL(course);
  await courses.openMore();
  await expect(courses.courseAction('Unpublish')).toBeVisible();
});

for (const [name, height] of Object.entries({ usual: 844, short: 640 })) {
  test(`that a course is unpublished is brought into view: ${name} height`, async ({
    page,
    signInAs,
    isMobile,
  }) => {
    const courses = new CoursesPage(page);
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height });
    await signInAs('admin');
    await courses.openCourse(COURSES.link);
    await courses.openTab('Details');
    await courses.chooseCourseAction('Unpublish');
    await courses.confirm('Unpublish').click();
    await expect(courses.confirm('Unpublish')).toHaveCount(0);
    await expect(courses.details.getByText('Published', { exact: true })).toHaveCount(0);
    await expectClearOfTabs(
      courses.messages.getByRole('status').filter({ hasText: 'Unpublished' }),
    );
    await expectSound(page);
  });
}

test('the link for learners is copied from the page of a published course only', async ({
  page,
  signInAs,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await expect(courses.more).toBeVisible();
  await courses.button('Copy link').click();
  await expect(courses.button('Link copied')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${new URL(page.url()).origin}/courses/${COURSES.link}`);
  await expectSound(page);

  await courses.openCourse(COURSES.draft);
  await expect(courses.button('Next: review')).toBeVisible();
  await expect(courses.button('Copy link')).toHaveCount(0);
});

test('a course from before courses had content can be given some', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.empty);
  await expect(courses.main.getByText(/has nothing to open yet/)).toBeVisible();
  await courses.link('Add content').click();
  await courses.addPage('https://learn.example.org/induction');
  await courses.button('Next: review').click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await expect(courses.button(/^Publish/)).toBeVisible();
  await expectSound(page);
  await courses.button(/^Save/).click();
  await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
});

test('a coach course is renamed without touching what it opens', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const result = courses.main.getByText('Done when the coach sends back a result');
  await signInAs('admin');
  await courses.openCourse(COURSES.coach);
  await expect(result).toBeVisible();
  await expectSound(page);

  await courses.openTab('Details');
  await courses.editCourseDetails();
  await expect(courses.field('Course name')).toBeVisible();
  await expect(courses.field('Address')).toHaveCount(0);
  await courses.field('Course name').fill('Feedback with a coach');
  await courses.button('Save changes').click();
  await expect(courses.heading('Feedback with a coach')).toBeVisible();
  await expect(result).toBeVisible();
  const trail = courses.main.getByRole('navigation', { name: 'Breadcrumb' });
  const top = trail.locator('..');
  await expectEvenSpace(trail, trail.locator('+ div > *'), top.locator('+ *'));
});

test('the type of a course people have started is kept', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}/${COURSES.link}/edit`);
  await courses.main.getByRole('radio', { name: 'A video' }).check();
  await courses.field('Minutes').fill('5');
  await courses.button('Save changes').click();
  await expect(courses.main.getByRole('alert')).toContainText(/started/i);
  await expect(courses.field('Minutes')).toHaveValue('5');
  await expectSound(page);
});

test('a role taken away meanwhile, and a course deleted meanwhile, are said plainly', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.draft);

  await test.step('publishing is refused, and nothing is claimed', async () => {
    await courses.button('Next: review').click();
    await expect(courses.heading('Review and publish')).toBeVisible();
    await controlCourses(request, token, { op: 'fail', mode: 'forbidden' });
    // The page is touched first: Publish may ignore a press that comes just as it opens.
    await courses.main.getByRole('heading', { name: 'Curriculum' }).click();
    await courses.button(/^Publish/).click();
    await expect(courses.main.getByText(/roles/).first()).toBeVisible();
    await expect(courses.heading('Your course is live')).toHaveCount(0);
    await controlCourses(request, token, { op: 'fail', mode: null });
  });

  await test.step('without the role the whole page is refused', async () => {
    await controlPeople(request, token, {
      op: 'edit',
      id: PEOPLE.admin.id,
      patch: { roles: [{ role: 'manager', sources: ['manual'] }] },
    });
    await page.reload();
    await expect(courses.heading('You do not have access to this page')).toBeVisible();
    await controlPeople(request, token, {
      op: 'edit',
      id: PEOPLE.admin.id,
      patch: { roles: [{ role: 'admin', sources: ['manual'] }] },
    });
  });

  await test.step('a deleted course is said to be gone', async () => {
    await controlCourses(request, token, { op: 'delete', id: COURSES.draft });
    await page.reload();
    await expect(courses.heading('This course does not exist')).toBeVisible();
    await expectSound(page);
  });
  expect((await courseRequests(request, token)).join(' ')).toContain('/publish');
});
