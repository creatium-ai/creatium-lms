// An author gives a lesson to a group, and sees it in the list. What others read is in the journey of
// the learner.
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a lesson opens for a group, and for everyone again', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const tour = modules.item(DIVIDED.tour);
  await signInAs('admin');
  await modules.open(COURSES.divided);

  await test.step('only for some people', async () => {
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Lesson settings');
    await button('Only for some people').click();
    await button('Save').click();
    await expect(dialog.getByText('Choose a group or a field.')).toBeVisible();
    await button('Group or field 1: Choose one').click();
    await page.getByRole('option', { name: 'Engineering', exact: true }).click();
    await expectSound(page);
    await button('Save').click();
    await expect(tour.getByText('Opens for Engineering')).toBeVisible();
  });

  await test.step('it is still there once it is saved', async () => {
    await modules.next.click();
    await expect(modules.courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
    await modules.open(COURSES.divided);
    await expect(tour.getByText('Opens for Engineering')).toBeVisible();
  });

  await test.step('for everyone again', async () => {
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Lesson settings');
    await button('Remove group or field 1').click();
    await button('Save').click();
    await expect(tour.getByText(/Opens for/)).toHaveCount(0);
  });
});
