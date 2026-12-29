import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { toolCourses } from '../../../helpers/tool-course-api';
import { COURSES } from '../../../mock-api/courses-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { CoursesPage } from '../../../pages/courses-page';

const CHANGE = 'Change tool';
const OLD = 'Quiz tool';
const NEW = 'Practice coach';
const EFFECT = 'Scores from the old tool will no longer be shown.';
const DONE = 'The course now opens what you chose.';

test.skip(noMockApi, 'the tools and the courses that open them are made in the mock API');

const form = (page: Page) => page.getByRole('dialog', { name: 'Change the outside tool' });
const question = (page: Page) => page.getByRole('alertdialog', { name: `Open ${NEW} instead?` });
const tool = (page: Page) => form(page).getByRole('combobox', { name: 'Outside tool' });
const link = (page: Page) => form(page).getByRole('textbox', { name: 'Link for this course' });
const save = (page: Page) => form(page).getByRole('button', { name: 'Save' });

async function chooseNew(page: Page): Promise<void> {
  await tool(page).click();
  await page.getByRole('option', { name: NEW }).click();
}

/** Opens the details of a new course that opens the old tool. */
async function opened(
  {
    page,
    request,
    token,
  }: { page: Page; request: Parameters<typeof toolCourses>[0]; token: string },
  userIds: readonly string[] = [],
) {
  const { addTool, addCourse } = toolCourses(request, token);
  const id = await addCourse((await addTool(OLD)).id, 'Practice call', userIds);
  const courses = new CoursesPage(page);
  await courses.openCourse(id);
  await courses.openTab('Details');
  return { courses, id };
}

test('a course people are enrolled in gets another tool after a question', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const token = await signInAs('it-admin');
  const { courses, id } = await opened({ page, request, token }, [FIXTURES.plain]);
  const opens = courses.details.locator('dt:text-is("Outside tool") + dd');
  await expect(opens).toHaveText(OLD);
  const patches = async () =>
    (await courseRequests(request, token)).filter((line) => line === `PATCH /courses/${id}`);
  await courses.openMore();
  if (isMobile) {
    await expectTouchTarget(courses.more, 'More');
    await expectTouchTarget(courses.courseAction(CHANGE), CHANGE);
  }
  await courses.chooseCourseAction(CHANGE);
  await expect(tool(page)).toContainText(OLD);
  await chooseNew(page);
  await expect(link(page)).toHaveValue('');
  await save(page).click();

  await expect(question(page)).toContainText(EFFECT);
  await expect(question(page)).toContainText('Completed courses stay completed.');
  await expectSound(page);
  await question(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(tool(page)).toContainText(NEW);
  expect(await patches()).toEqual([]);

  await save(page).click();
  await question(page).getByRole('button', { name: CHANGE }).click();
  await expectClearOfTabs(courses.messages.getByRole('status').filter({ hasText: DONE }));
  await expect(opens).toHaveText(NEW);
  expect(await patches()).toHaveLength(1);
  await expectSound(page);

  await page.reload();
  await courses.openTab('Details');
  await courses.chooseCourseAction(CHANGE);
  await expect(tool(page)).toContainText(NEW);
});

/** The page reads itself again after a save. A reload before that would cancel the request. */
const nextRead = (page: Page) =>
  page.waitForEvent('requestfinished', (request) => /[?&]_rsc=/.test(request.url()));

test('nothing is asked for a draft without people, or for another link in the same tool', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('it-admin');
  const { courses } = await opened({ page, request, token });
  await courses.chooseCourseAction(CHANGE);
  await chooseNew(page);
  const isRead = nextRead(page);
  await save(page).click();
  await expect(courses.main.getByText(DONE)).toBeVisible();
  await isRead;

  const enrolled = await opened({ page, request, token }, [FIXTURES.plain]);
  await enrolled.courses.chooseCourseAction(CHANGE);
  await link(page).fill('part two');
  await save(page).click();
  await expect(form(page)).toContainText('Enter a full web address that starts with https://.');
  await expectSound(page);
  await link(page).fill('https://quiz.example.org/part-2');
  const isReadAgain = nextRead(page);
  await save(page).click();
  await expect(courses.main.getByText(DONE)).toBeVisible();
  await isReadAgain;
  await page.reload();
  await courses.openTab('Details');
  await courses.chooseCourseAction(CHANGE);
  await expect(tool(page)).toContainText(OLD);
  await expect(link(page)).toHaveValue('https://quiz.example.org/part-2');
});

test('a copy made without an answer is not opened as the copy of what the course is by now', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('it-admin');
  const { courses } = await opened({ page, request, token });
  const opens = courses.details.locator('dt:text-is("Outside tool") + dd');
  const answerAgain = await loseAnswers(page, new URL(page.url()).pathname);
  await courses.chooseCourseAction('Copy course');
  await expect(courses.main.getByText(/could not be reached/)).toBeVisible();
  await answerAgain();

  await courses.chooseCourseAction(CHANGE);
  await chooseNew(page);
  await save(page).click();
  await expect(opens).toHaveText(NEW);
  await courses.chooseCourseAction('Copy course');
  await expect(courses.heading('Copy of Practice call')).toBeVisible();
  await expect(courses.main.getByText(/This is your copy/)).toBeVisible();
  await courses.openTab('Details');
  await expect(opens).toHaveText(NEW);
});

test('a course that opens something else has no tool to change', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.openMore();
  await expect(courses.courseAction('Delete course')).toBeVisible();
  await expect(courses.courseAction(CHANGE)).toHaveCount(0);
});

test('the form and the question fit every size', async ({ page, signInAs, request }) => {
  test.slow();
  const token = await signInAs('it-admin');
  const { courses } = await opened({ page, request, token }, [FIXTURES.plain]);
  await atEverySize(page, async () => {
    await courses.openMore();
    await expect(courses.courseAction(CHANGE)).toBeVisible();
  });
  await courses.chooseCourseAction(CHANGE);
  await atEverySize(page, async () => {
    await expect(link(page)).toBeInViewport({ ratio: 1 });
    await expect(save(page)).toBeInViewport({ ratio: 1 });
  });
  await chooseNew(page);
  await save(page).click();
  await atEverySize(page, async () => {
    await expect(question(page).getByRole('button', { name: CHANGE })).toBeInViewport({ ratio: 1 });
  });
});
