import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const FIRST = 'Data privacy';
const NEXT = 'Handling price objections';
const FINISHERS = 'People who finish a course';

test.skip(noMockApi, 'signs in through the mock API');

/** Opens the assign popup of a course. */
async function openAssign(courses: CoursesPage, id: string): Promise<void> {
  await courses.openCourse(id);
  await courses.openTab('Details');
  await courses.assigned.getByRole('button', { name: 'Assign', exact: true }).click();
}

const firstCourse = (dialog: Locator): Locator =>
  dialog.getByRole('button', { name: /^The course to finish first/ });

/** In the assign popup: whoever finishes the course with this in its name. */
async function chooseFinishersOf(page: Page, title: string): Promise<void> {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: FINISHERS }).click();
  await firstCourse(dialog).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill(title);
  // The list first opens unfiltered and still moves, so a click then can miss.
  await expect(page.getByRole('option').first()).toContainText(title);
  await page.getByRole('option', { name: title }).click();
}

test('an admin gives a course to whoever finishes another one, and takes that back', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await openAssign(courses, COURSES.link);

  await test.step('the popup says who has finished it before anything is saved', async () => {
    const choice = courses.dialog.getByRole('radio', { name: FINISHERS });
    if (isMobile) {
      await expectTouchTarget(choice, 'the choice of who gets it');
    }
    await courses.dialog.getByRole('radio', { name: 'A group or team' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(choice).toBeChecked();
    await chooseFinishersOf(page, 'Warehouse safety');
    await expect(courses.dialog.getByText(/^Nobody has finished Warehouse safety/)).toBeVisible();
    await chooseFinishersOf(page, FIRST);
    await expect(
      courses.dialog.getByText(
        /^55 people have finished Data privacy\. All of them get this course now\./,
      ),
    ).toBeVisible();
    await choice.press('Space');
    await expect(courses.dialog.getByText(/^55 people have finished/)).toBeVisible();
    await expectSound(page);
    const sent = await courseRequests(request, token);
    expect(sent.filter((line) => /^POST .*-rules$/.test(line))).toEqual([]);
  });

  await test.step('saved, it is in the list by the name of the first course', async () => {
    await courses.dialogButton('Assign').click();
    await expect(
      courses.assigned.getByText(`Everyone who finishes ${FIRST} now gets this course.`),
    ).toBeVisible();
    await expect(courses.assigned.getByText('People who finish it', { exact: true })).toBeVisible();
    await expectSound(page);
  });

  await test.step('the first course cannot come after this one', async () => {
    await openAssign(courses, COURSES.crowded);
    await chooseFinishersOf(page, NEXT);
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

test('a very long title stays inside the popup at every size', async ({ page, signInAs }) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await openAssign(courses, COURSES.link);
  await chooseFinishersOf(page, 'Handling Donau');
  const count = courses.dialog.getByText(/^Nobody has finished Handling Donau/);
  await expect(count).toBeVisible();

  await atEverySize(page, async () => {
    const popup = (await courses.dialog.boundingBox())!;
    for (const part of [firstCourse(courses.dialog), count]) {
      const { x, width } = (await part.boundingBox())!;
      expect(x + width, 'its right end').toBeLessThan(popup.x + popup.width);
    }
  });
});
