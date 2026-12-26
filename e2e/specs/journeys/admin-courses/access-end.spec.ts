import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin sets the day access ends, and is told when it was changed meanwhile', async ({
  page,
  signInAs,
  isMobile,
}) => {
  // Two windows, one after the other.
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  const fillEnd = async (dates: CoursesPage, day: string) => {
    const end = dates.dialog.getByRole('checkbox', { name: 'Access ends' });
    if (!(await end.isChecked())) {
      await end.click();
    }
    await dates.dialog.getByLabel('Last day of access').fill(day);
  };
  const change = async (dates: CoursesPage, day: string) => {
    await dates.dialogButton('Change dates').click();
    await fillEnd(dates, day);
  };
  const expectSameWidth = async () => {
    const frame = (label: string) =>
      courses.dialog.getByLabel(label, { exact: true }).locator('xpath=..').boundingBox();
    const [due, end] = [await frame('Due date'), await frame('Last day of access')];
    expect(due!.width, 'both date fields').toBe(end!.width);
  };

  await test.step('set beside the due date, and shown in the list', async () => {
    await courses.openLearner('Grace Mbeki');
    await change(courses, '2999-01-14');
    await expect(courses.dialog.getByRole('checkbox', { name: 'Set a due date' })).toBeVisible();
    await expectSound(page);
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    await courses.dialog.getByLabel('Due date', { exact: true }).fill('2998-12-31');
    await expectSameWidth();
    // One of them with an error under it.
    await fillEnd(courses, '2000-01-14');
    await courses.dialogButton('Save').click();
    await expect(courses.dialog.getByLabel('Last day of access')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expectSameWidth();
    await fillEnd(courses, '2999-01-14');
    if (isMobile) {
      await expectTouchTarget(courses.dialogButton('Save'), 'save the dates');
    }
    await courses.dialogButton('Save').click();
    await expect(courses.dialog).toHaveCount(0);
    await expect(courses.learners).toContainText('Access ends 14 Jan 2999');
  });

  await test.step('a change made elsewhere is not written over', async () => {
    await courses.openLearner('Grace Mbeki');
    await change(courses, '2999-03-14');
    const elsewhere = new CoursesPage(await page.context().newPage());
    await elsewhere.openCourse(COURSES.watched);
    await elsewhere.openTab('People');
    await elsewhere.openLearner('Grace Mbeki');
    await change(elsewhere, '2999-02-14');
    await elsewhere.dialogButton('Save').click();
    await expect(elsewhere.dialog).toHaveCount(0);

    await courses.dialogButton('Save').click();
    await expect(courses.dialog).toContainText('Someone else changed when access ends');
    await expectSound(page);
    await expect(courses.learners).toContainText('Access ends 14 Feb 2999');
  });
});
