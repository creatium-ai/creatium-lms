import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who gives lessons to a group', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const forTheGroup = async (lesson: string) => {
    await modules.choose(modules.itemMenu(lesson), 'Change');
    await button('Only for some people').click();
    await button('Group or field 1: Choose one').click();
    await page.getByRole('option', { name: 'Engineering', exact: true }).click();
  };
  const save = async () => {
    await button('Save').click();
    await expect(dialog).toBeHidden();
  };
  await signInAs('admin');
  await modules.open(COURSES.divided);

  await forTheGroup(DIVIDED.tour);
  const more = button('Add another group or field');
  await takePicture(page, 'people-1-setting', more);
  await save();
  const line = modules.item(DIVIDED.tour).getByText('Opens for Engineering');
  await expect(line).toBeVisible();
  await takePicture(page, 'people-2-list', line);

  // The last lesson that is for everyone: its settings warn that none is left.
  await forTheGroup(DIVIDED.welcome);
  await save();
  await forTheGroup(DIVIDED.lab);
  const warning = dialog.getByText(/^No lesson is left that everyone has to do/);
  await expect(warning).toBeVisible();
  await takePicture(page, 'people-3-none-for-everyone', warning);
});

const LOOKS = [
  { look: 'paper', theme: 'paper' },
  { look: 'room', theme: 'studio' },
  { look: 'atlas', theme: 'atlas' },
] as const;
const COURSE = MODULE_COURSES.onboarding;
const LESSON = itemId('onboarding', 3);

for (const { look, theme } of LOOKS) {
  test(`pictures of a lesson for other people in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await change(request, token, { action: 'for-others', courseId: COURSE, itemId: LESSON });
    const learner = new LearnerModulesPage(page);

    await page.goto(`/courses/${COURSE}`);
    if (look !== 'room') {
      await learner.openModule('The basics');
    }
    const row = learner.main.getByText(/Opens for some people/).first();
    await expect(row).toBeVisible();
    await takePicture(page, `people-4-course-${look}`, row);

    await page.goto(`/courses/${COURSE}/items/${LESSON}`);
    await expect(
      learner.main.getByText(/This lesson is closed\s*Opens for some people/),
    ).toBeVisible();
    await takePicture(page, `people-5-closed-lesson-${look}`);
  });
}
