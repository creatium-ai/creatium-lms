import { expect, test } from '../../../fixtures/test';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { cutOff } from '../../../helpers/table-fit';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';

const LONG_WORD = 'Donaudampfschifffahrtsgesellschaft';
const LONG_NAME = LONG_WORD.repeat(5);
const OPEN = { name: 'Assign', exact: true } as const;

test.skip(noMockApi, 'signs in through the mock API');

test('an admin assigns a course to a group and a team, then takes it from the group', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  // Many short steps and five accessibility checks: 23 to 45 s on a busy machine.
  test.slow();
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  const saved = async (): Promise<number> =>
    (await courseRequests(request, token)).filter((line) => /^POST .*-rules$/.test(line)).length;
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await expect(courses.assigned.getByText('No group or team has this course yet.')).toBeVisible();

  await test.step('the popup says how many people get it before anything is saved', async () => {
    await courses.assigned.getByRole('button', OPEN).click();
    await courses.chooseAudience('Book club');
    // Grace is one of the three, and is enrolled already.
    await expect(
      courses.dialog.getByText('2 people will get this course. 1 more has it already.'),
    ).toBeVisible();
    await expectSound(page);
    const due = courses.dialog.getByRole('checkbox', { name: 'Set a due date' });
    const also = courses.dialog.getByText(
      'People who have it already get this due date too, unless theirs is earlier.',
    );
    await due.check();
    await expect(also).toHaveCount(0);
    await courses.dialog.getByLabel('Due date', { exact: true }).fill('2999-01-12');
    await expect(also).toBeVisible();
    await expectSound(page);
    await due.uncheck();
    await expect(also).toHaveCount(0);
    expect(await saved()).toBe(0);
    await courses.dialogButton('Assign').click();
    await expect(courses.assigned.getByText('Book club now has this course.')).toBeVisible();
    await expect(courses.dialog).toHaveCount(0);
    expect(await saved()).toBe(1);
    await courses.openTab('People');
    await expect(courses.learners.getByText('Farid Haddad')).toBeVisible();
    await courses.openTab('Details');
  });

  await test.step('a team counts with or without the teams below it', async () => {
    await courses.assigned.getByRole('button', OPEN).click();
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    const group = courses.dialog.getByRole('button', { name: /^Group or team/ });
    const date = courses.dialog.getByLabel('Due date', { exact: true });
    const [dateBox, groupBox] = [await date.boundingBox(), await group.boundingBox()];
    expect(dateBox?.width, 'as wide as the field above it').toBeGreaterThan(
      (groupBox?.width ?? Infinity) - 40,
    );
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).uncheck();
    await courses.chooseAudience('Sales');
    await expect(courses.dialog.getByText('23 people will get this course.')).toBeVisible();
    await courses.dialog.getByRole('checkbox', { name: 'Include the teams below it' }).uncheck();
    await expect(courses.dialog.getByText(/^Nobody is in it yet/)).toBeVisible();
    await courses.dialog.getByRole('checkbox', { name: 'Include the teams below it' }).check();
    await expect(courses.dialog.getByText('23 people will get this course.')).toBeVisible();
    await courses.dialogButton('Assign').click();
    await expect(courses.assigned.getByText('Team, with the teams below it')).toBeVisible();
    await expectSound(page);
  });

  await test.step('its due date is set from its row, and shown there', async () => {
    await courses.assigned.getByRole('button', { name: 'Actions for Book club' }).click();
    await page.getByRole('menuitem', { name: 'Change due date' }).click();
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    await courses.dialog.getByLabel('Due date', { exact: true }).fill('2999-01-12');
    await expectSound(page);
    await courses.dialogButton('Save').click();
    await expect(courses.assigned.getByText('Group • Due 12 Jan 2999')).toBeVisible();
    await courses.openTab('People');
    const farid = await courses.openLearner('Farid Haddad');
    await expect(farid.getByText('12 Jan 2999')).toBeVisible();
    await courses.dialogButton('Close').click();
    await courses.openTab('Details');
  });

  await test.step('it is taken from the group only after a question', async () => {
    const actions = courses.assigned.getByRole('button', { name: 'Actions for Book club' });
    if (isMobile) {
      await expectTouchTarget(actions, 'actions for a group');
    }
    await actions.click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await expectSound(page);
    await courses.confirm('Remove').click();
    await expect(courses.assigned.getByText('Book club no longer has this course.')).toBeVisible();
    await expect(actions).toHaveCount(0);
    await expect(courses.assigned.getByRole('listitem')).toHaveCount(1);
  });

  await test.step('a refusal is said in the popup, which stays open', async () => {
    await courses.assigned.getByRole('button', OPEN).click();
    await courses.chooseAudience('Empty group');
    await expect(courses.dialog.getByText(/^Nobody is in it yet/)).toBeVisible();
    await controlCourses(request, token, { op: 'fail', mode: 'forbidden' });
    await courses.dialogButton('Assign').click();
    await expect(courses.dialog.getByText(/You can no longer do this/)).toBeVisible();
    await expectSound(page);
  });
});

test('Back and Forward show who has the course, also when the popup got no answer', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.main.getByRole('link', { name: 'Courses', exact: true }).click();
  await expect(page).toHaveURL(COURSES_PATH);
  await page.goBack();
  await courses.openTab('Details');
  await courses.assigned.getByRole('button', OPEN).click();
  await courses.chooseAudience('Book club');
  await expect(courses.dialog.getByText(/^2 people will get this course/)).toBeVisible();
  // The rule arrives and is saved. Only its answer is lost.
  const answerAgain = await loseAnswers(page, `${COURSES_PATH}/${COURSES.link}*`);
  await courses.dialogButton('Assign').click();
  await expect(
    courses.dialog.getByRole('alert').getByText(/^The assignment may have been saved/),
  ).toBeVisible();
  await answerAgain();

  await page.goForward();
  await expect(page).toHaveURL(COURSES_PATH);
  await page.goBack();
  await courses.openTab('Details');
  await expect(courses.assigned.getByText('Book club')).toBeVisible();
});

test('a very long name is whole in the messages at every size', async ({ page, signInAs }) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const expectWhole = async (text: string): Promise<void> => {
    const message = courses.assigned.getByText(text);
    await expect(message).toBeVisible();
    await atEverySize(page, async () => {
      expect(await cutOff(message), 'pixels of the message cut off').toBeLessThanOrEqual(0);
    });
  };

  await courses.assigned.getByRole('button', OPEN).click();
  await courses.chooseAudience(LONG_NAME, LONG_WORD);
  await courses.dialogButton('Assign').click();
  await expectWhole(`${LONG_NAME} now has this course.`);

  await courses.assigned.getByRole('button', { name: `Actions for ${LONG_NAME}` }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await courses.confirm('Remove').click();
  await expectWhole(`${LONG_NAME} no longer has this course.`);
});
