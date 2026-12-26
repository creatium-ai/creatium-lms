import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const FIRST = 'Data privacy';
const NEXT = 'Handling price objections';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin gives a course to whoever finishes another one, and takes that back', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  const openAssign = async (id: string) => {
    await courses.openCourse(id);
    await courses.openTab('Details');
    await courses.assigned.getByRole('button', { name: 'Assign', exact: true }).click();
  };
  await openAssign(COURSES.link);

  await test.step('the popup says who has finished it before anything is saved', async () => {
    const choice = courses.dialog.getByRole('radio', { name: 'People who finish a course' });
    if (isMobile) {
      await expectTouchTarget(choice, 'the choice of who gets it');
    }
    await courses.dialog.getByRole('radio', { name: 'A group or team' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(choice).toBeChecked();
    await courses.chooseFinishersOf('Warehouse safety');
    await expect(courses.dialog.getByText(/^Nobody has finished Warehouse safety/)).toBeVisible();
    await courses.chooseFinishersOf(FIRST);
    await expect(
      courses.dialog.getByText(/^55 people have finished Data privacy\. All of them get this course now\./),
    ).toBeVisible();
    await expectSound(page);
    const sent = await courseRequests(request, token);
    expect(sent.filter((line) => /^POST .*-rules$/.test(line))).toEqual([]);
  });

  await test.step('saved, it is in the list by the name of the first course', async () => {
    await courses.dialogButton('Assign').click();
    await expect(
      courses.assigned.getByText(`Everyone who finishes ${FIRST} now gets this course.`),
    ).toBeVisible();
    await expect(courses.assigned.getByText('People who finish this course')).toBeVisible();
    await expectSound(page);
  });

  await test.step('the first course cannot come after this one', async () => {
    await openAssign(COURSES.crowded);
    await courses.chooseFinishersOf(NEXT);
    await expect(
      courses.dialog.getByText(
        `This would go in a circle: ${FIRST}, ${NEXT}, ${FIRST}. Choose another course.`,
      ),
    ).toBeVisible();
    await expect(courses.dialogButton('Assign')).toBeDisabled();
    await expectSound(page);
    await courses.dialogButton('Cancel').click();
  });

  await test.step('it goes only after a question', async () => {
    await courses.openCourse(COURSES.link);
    await courses.openTab('Details');
    await courses.assigned.getByRole('button', { name: `Actions for ${FIRST}` }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await expect(page.getByText(/^People who got this course only from this rule/)).toBeVisible();
    await expectSound(page);
    await courses.confirm('Remove').click();
    await expect(
      courses.assigned.getByText(`Finishing ${FIRST} no longer gives this course.`),
    ).toBeVisible();
    await expect(courses.assigned.getByRole('listitem')).toHaveCount(0);
  });
});
