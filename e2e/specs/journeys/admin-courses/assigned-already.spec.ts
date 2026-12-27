import { expect, test } from '../../../fixtures/test';
import { assignElsewhere } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { cutOff } from '../../../helpers/table-fit';
import { COURSES } from '../../../mock-api/courses-data';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { CoursesPage } from '../../../pages/courses-page';

const JAN = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' } as const;
const BOOK_CLUB = { kind: 'group', groupId: GROUP_FIXTURES.byHand } as const;
const HAS_IT = 'This group or team has this course already, due 12 Jan 2999.';

test.skip(noMockApi, 'signs in through the mock API');

const openAssign = async (courses: CoursesPage): Promise<void> => {
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.assigned.getByRole('button', { name: 'Assign', exact: true }).click();
};

test('a course a group has already says so before it is assigned again', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await assignElsewhere(request, token, { course: COURSES.link, target: BOOK_CLUB, due: JAN });
  const date = courses.dialog.getByLabel('Due date', { exact: true });
  const refusal = courses.dialog.getByText(
    /^This group or team has this course already with another due date\. To change that date/,
  );

  await test.step('on the page of the course, with where to change the date', async () => {
    await openAssign(courses);
    await courses.chooseAudience('Book club');
    await expect(courses.dialog.getByText(HAS_IT)).toBeVisible();
    await expect(courses.dialog.getByText(/open the Details tab/)).toBeVisible();
    await expect(courses.dialogButton('Assign')).toBeEnabled();
    await expectSound(page);
  });

  await test.step('another date cannot be saved, and the same one changes nothing', async () => {
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    await date.fill('2999-05-12');
    await expect(refusal).toBeVisible();
    await expect(courses.dialogButton('Assign')).toBeDisabled();
    await expectSound(page);
    await date.fill('2999-01-12');
    await expect(courses.dialog.getByText('Assigning it again changes nothing.')).toBeVisible();
    await courses.dialogButton('Assign').click();
    await expect(
      courses.assigned.getByText('Book club had this course already, so nothing changed.'),
    ).toBeVisible();
  });

  await test.step('from Enroll people too', async () => {
    await courses.button('Enroll people').click();
    await courses.dialogButton('Assign to a group or team').click();
    await courses.chooseAudience('Book club');
    await expect(courses.dialog.getByText(HAS_IT)).toBeVisible();
  });
});

test('so does one that finishing another course gives', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  const target = { kind: 'course', afterCourseId: COURSES.crowded } as const;
  const due = { kind: 'relative', days: 14 } as const;
  await assignElsewhere(request, token, { course: COURSES.link, target, due });
  await openAssign(courses);
  await courses.dialog.getByRole('radio', { name: 'People who finish a course' }).click();
  await courses.dialog.getByRole('button', { name: /^The course to finish first/ }).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill('Data privacy');
  // The list first opens unfiltered and still moves, so a click then can miss.
  await expect(page.getByRole('option').first()).toContainText('Data privacy');
  await page.getByRole('option', { name: 'Data privacy' }).click();
  await expect(
    courses.dialog.getByText(
      'That course gives this one already, due 14 days after each person gets it.',
    ),
  ).toBeVisible();
  await expectSound(page);
});

test('a date somebody else gave meanwhile is still refused by the save', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await openAssign(courses);
  await courses.chooseAudience('Book club');
  await expect(courses.dialog.getByText(/^2 people will get this course/)).toBeVisible();
  await assignElsewhere(request, token, { course: COURSES.link, target: BOOK_CLUB, due: JAN });
  await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
  await courses.dialog.getByLabel('Due date', { exact: true }).fill('2999-05-12');
  await courses.dialogButton('Assign').click();
  await expect(
    courses.dialog.getByText(
      /^Another change was being made, or this group or team has this course already with another/,
    ),
  ).toBeVisible();
});

test('the words fit the popup at every size', async ({ page, signInAs, request }) => {
  test.slow();
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await assignElsewhere(request, token, { course: COURSES.link, target: BOOK_CLUB, due: JAN });
  await openAssign(courses);
  await courses.chooseAudience('Book club');
  await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
  await courses.dialog.getByLabel('Due date', { exact: true }).fill('2999-05-12');
  const refusal = courses.dialog.getByText(/already with another due date/);
  await atEverySize(page, async () => {
    expect(await cutOff(refusal), 'pixels of the reason cut off').toBeLessThanOrEqual(0);
    await refusal.scrollIntoViewIfNeeded();
    // Scrolling stops at a whole pixel, so a hair of the last line may stay outside.
    await expect(refusal).toBeInViewport({ ratio: 0.98 });
    await courses.dialogButton('Assign').scrollIntoViewIfNeeded();
    await expect(courses.dialogButton('Assign')).toBeInViewport({ ratio: 1 });
  });
});
