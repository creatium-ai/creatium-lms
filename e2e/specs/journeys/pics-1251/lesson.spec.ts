import { expect, test } from '../../../fixtures/learner';
import { addonAt } from '../../../helpers/add-on-file';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';
import { install, openTools, QUIZ, QUIZ_HOST } from './add-on';
import { takePicture } from './take-picture';

const LESSON = 'Price quiz';
const PATH = `/courses/${MODULE_COURSES.withAddon}/items/${itemId('withAddon', 2)}`;
/** The name of a look in the file of a picture, and its theme. */
const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who adds a lesson of an add-on', async ({
  page,
  request,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await openTools(page, request, await signInAs('it-admin'));
  await install(page, addonAt(QUIZ_HOST));
  await modules.open(COURSES.divided);
  await courses.askForItem(D.practice);
  const card = courses.dialog.getByRole('button', { name: `${QUIZ} By Example Learning` });
  await expect(card).toBeVisible();
  await takePicture(page, 'lesson-1-card', card);

  await card.click();
  await expect(courses.dialog.getByText('Made by Example Learning.')).toBeVisible();
  await courses.dialogField('Name').fill(LESSON);
  await takePicture(page, 'lesson-2-step');

  await courses.dialogButton('Add lesson').click();
  await courses.dialogButton('Done').click();
  const row = modules.item(LESSON);
  await expect(row).toContainText(QUIZ);
  await takePicture(page, 'lesson-3-in-the-course', row);
});

for (const { look, theme } of LOOKS) {
  test(`pictures of the lesson before it opens in ${look}`, async ({ page, request, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('linked-learner');
    await learner.open(PATH);
    await expect(learner.button('Start the lesson')).toBeVisible();
    const whose = learner.main.getByText(`It opens ${QUIZ}, made by Example Learning.`);
    await expect(whose).toBeVisible();
    await takePicture(page, `lesson-4-before-it-opens-${look}`, whose);
  });
}
