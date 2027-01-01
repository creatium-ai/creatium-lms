import { expect, test } from '../../../fixtures/learner';
import { entryWaitsIn } from '../../../helpers/entries-api';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const LESSON = `/courses/${MODULE_COURSES.collection}/items/${itemId('collection', 1)}`;

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of a learner who fills a collection in ${look}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    const plant = main.getByRole('textbox', { name: 'Plant' });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('collection-learner');
    await learner.open(LESSON);
    await expect(main.getByText('Marigold')).toBeVisible();
    await expect(main.getByText('0 of 2 entries added')).toBeVisible();
    await takePicture(page, `collection-1-entries-${look}`, main.getByText('Marigold'));

    await learner.button('Add an entry').click();
    await plant.fill('Lavender');
    await main
      .getByRole('textbox', { name: /^Where to read more/ })
      .fill('https://plants.example.org/purple');
    await main.getByRole('combobox', { name: /^Season/ }).click();
    await page.getByRole('option', { name: 'Summer' }).click();
    await expect(page.getByRole('option')).toHaveCount(0);
    await takePicture(page, `collection-2-form-${look}`, plant);

    await learner.button('Save').click();
    await expect(main.getByText('1 of 2 entries added')).toBeVisible();
    await learner.button('Add an entry').click();
    await plant.fill('Clover');
    await learner.button('Save').click();
    const done = main.getByText('You added 2 entries. This lesson is done.');
    await expect(done).toBeVisible();
    await expect(main.getByText('Lavender', { exact: true })).toBeVisible();
    await takePicture(page, `collection-3-done-${look}`, done);
  });
}

test('pictures of an admin who makes a collection and approves an entry', async ({
  page,
  signInAs,
  request,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('admin');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Collection');
  await courses.dialogField('Title').fill('Plants we know');
  await courses.dialogField('What to add').fill('Add two plants you have seen at work.');
  await courses.dialogField('Field 1').fill('Plant');
  await takePicture(page, 'collection-4-author-form', courses.dialogField('Field 1'));
  const approval = courses.dialog.getByRole('switch', {
    name: 'Approve entries before others see them',
  });
  await approval.click();
  await expect(approval).toBeChecked();
  await takePicture(page, 'collection-5-author-settings', approval);

  await courses.dialogButton('Add collection').click();
  await expect(courses.dialog.getByRole('status').getByText(/Plants we know/)).toBeVisible();
  await courses.dialogButton('Done').click();
  await modules.next.click();
  await expect(courses.link('Edit content')).toBeVisible();
  // A draft lets no entry in.
  await courses.openCourse(COURSES.divided);
  await courses.publishDraft();
  await expect(courses.heading('Your course is live')).toBeVisible();

  await entryWaitsIn(request, token, COURSES.divided);
  await courses.openCourse(COURSES.divided);
  await courses.openTab('People');
  const approve = courses.button('Approve: Ada Lindqvist');
  await expect(approve).toBeVisible();
  await takePicture(page, 'collection-6-entry-waits', approve);

  await approve.click();
  const said = courses.main.getByText('The entry of Ada Lindqvist is in the list.');
  await expect(said).toBeVisible();
  await expect(courses.main.getByText('Nothing waits for approval.')).toBeVisible();
  await takePicture(page, 'collection-7-entry-approved', said);

  await courses.button('In the list').click();
  await expect(courses.main.getByText('Foxglove')).toBeVisible();
  await takePicture(page, 'collection-8-in-the-list', courses.main.getByText('Foxglove'));
});
