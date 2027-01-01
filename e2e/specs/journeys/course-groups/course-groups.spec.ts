import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin splits a course into groups, puts people in one, and filters by it', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  const dialog = page.getByRole('dialog');

  await test.step('the split is shown before it is saved', async () => {
    await courses.button('Groups').click();
    await expect(dialog.getByText(/^No groups yet/)).toBeVisible();
    await expectSound(page);
    await dialog.getByRole('button', { name: 'Split evenly' }).click();
    await dialog.getByLabel('How many groups').fill('2');
    await dialog.getByRole('button', { name: 'Preview' }).click();
    await expect(dialog.getByText(/^Group 1, \d+ people$/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('button', { name: /^Group 2/ })).toBeVisible();
  });

  await test.step('two groups can be put in a set', async () => {
    await dialog.getByRole('button', { name: 'New set' }).click();
    await dialog.getByLabel('Name').fill('Both halves');
    await dialog.getByRole('checkbox', { name: 'Group 1' }).check();
    await dialog.getByRole('checkbox', { name: 'Group 2' }).check();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('button', { name: /^Both halves/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(courses.button('Groups')).toBeFocused();
  });

  await test.step('people chosen in the list go into a new group', async () => {
    await courses.main
      .getByRole('checkbox', { name: /^Select (?!all)/ })
      .first()
      .check();
    await courses.button('Add to group').click();
    await dialog.getByRole('button', { name: /^Group/ }).click();
    await page.getByRole('option', { name: 'A new group' }).click();
    await dialog.getByLabel('Name').fill('Morning class');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(courses.main.getByText('1 person added to Morning class.')).toBeVisible();
  });

  await test.step('the list shows only the people of a group', async () => {
    await courses.showPeopleOf('Morning class');
    await expect(page).toHaveURL(/coursegroup=/);
    await expect(
      courses.main.getByText('Only Morning class, a group in this course.'),
    ).toBeVisible();
    await expect(courses.learnerNames).toHaveCount(1);
    await expectSound(page);
  });
});
