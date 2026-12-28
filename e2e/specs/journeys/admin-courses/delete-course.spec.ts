import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, COURSES_PATH, OWN_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const DELETE = 'Delete course';
const DELETED = 'The course was deleted. You can restore it for 30 days.';

test('a course nobody was enrolled in is deleted after a question', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.draft);
  await courses.openTab('Details');
  await courses.openMore();
  if (isMobile) {
    await expectTouchTarget(courses.more, 'More');
    await expectTouchTarget(courses.courseAction(DELETE), DELETE);
  }
  await courses.chooseCourseAction(DELETE);
  const question = page.getByRole('alertdialog', { name: 'Delete Renewal call practice?' });
  await expect(question).toContainText('You can restore it for 30 days');
  await expect(courses.confirm('Cancel')).toBeFocused();
  await expectSound(page);

  await courses.confirm(DELETE).click();
  // It opened one thing of its own, so it was in the list of those.
  await expect(courses.button('On their own')).toHaveAttribute('aria-pressed', 'true');
  await expect(courses.main.getByText(DELETED)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${OWN_PATH}$`));
  await expect(courses.course('Renewal call practice')).toHaveCount(0);
  await expectSound(page);
  const sent = `DELETE /courses/${COURSES.draft}?wasPublished=false`;
  expect(await courseRequests(request, token)).toContain(sent);

  await page.reload();
  await expect(courses.button('On their own')).toHaveAttribute('aria-pressed', 'true');
  await expect(courses.main.getByText(DELETED)).toHaveCount(0);
});

test('a course made of modules leads back to the courses', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.startCourse('Made by mistake');
  await courses.addPage('https://learn.example.org/mistake');
  await courses.toPreview('Made by mistake');
  await courses.button(/^Save/).click();
  await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
  await courses.openTab('Details');
  await courses.chooseCourseAction(DELETE);
  await courses.confirm(DELETE).click();
  await expect(courses.main.getByText(DELETED)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}$`));
  await expect(courses.course('Made by mistake')).toHaveCount(0);
});

test('a course people are enrolled in stays, and the page points to unpublishing', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const refusal = courses.messages.getByText(/This course cannot be deleted/);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');

  await test.step('the refusal says why', async () => {
    await courses.chooseCourseAction(DELETE);
    await courses.confirm(DELETE).click();
    await expect(refusal).toContainText('people are or were enrolled in it');
    await expect(refusal).toContainText('Unpublish it instead');
    await expect(courses.confirm(DELETE)).toHaveCount(0);
    await expect(courses.more).toBeFocused();
    await expectSound(page);
  });

  await test.step('the same menu offers unpublishing', async () => {
    await courses.chooseCourseAction('Unpublish');
    await courses.confirm('Unpublish').click();
    await expect(courses.main.getByText(/^Unpublished\./)).toBeVisible();
    await expect(refusal).toHaveCount(0);
  });

  await test.step('a draft is not told to be unpublished', async () => {
    await courses.chooseCourseAction(DELETE);
    await courses.confirm(DELETE).click();
    await expect(refusal).toContainText('Learners cannot open it');
    await expect(refusal).not.toContainText('Unpublish');
  });
});

for (const [name, height] of Object.entries({ usual: 844, short: 640 })) {
  test(`the reason a course stays is brought into view, clear of the bar: ${name} height`, async ({
    page,
    signInAs,
    isMobile,
  }) => {
    const courses = new CoursesPage(page);
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height });
    await signInAs('admin');
    await courses.openCourse(COURSES.link);
    await courses.openTab('Details');
    await courses.chooseCourseAction(DELETE);
    await courses.confirm(DELETE).click();

    const reason = courses.messages.getByRole('alert').filter({ hasText: 'cannot be deleted' });
    await expect(courses.confirm(DELETE)).toHaveCount(0);
    await expect(courses.more).toBeFocused();
    await expectClearOfTabs(reason);
    await expectSound(page);
  });
}

test('the ways to change a course fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.chooseCourseAction(DELETE);
  await courses.confirm(DELETE).click();
  await expect(courses.messages.getByText(/cannot be deleted/)).toBeVisible();
  await atEverySize(page, async () => {
    await expect(courses.editDetails).toBeVisible();
    await courses.openMore();
    await expect(courses.courseAction('Unpublish')).toBeVisible();
    await expect(courses.courseAction(DELETE)).toBeVisible();
  });
});
