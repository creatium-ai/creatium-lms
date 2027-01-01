import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { entryWaitsIn } from '../../../helpers/entries-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { COURSES_PATH } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const LESSON = `/courses/${MODULE_COURSES.collection}/items/${itemId('collection', 1)}`;

test('an admin makes a collection, lets an entry in and takes it out', async ({
  page,
  signInAs,
  request,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('admin');

  await test.step('the form has the fields that were typed', async () => {
    await modules.open(COURSES.divided);
    await courses.startItem(D.practice, 'Collection');
    await expect(courses.dialog).toHaveAccessibleName('Add a collection');
    await courses.dialogButton('Add collection').click();
    await expect(courses.dialog.getByText('Give a title of up to 200 characters.')).toBeVisible();
    await courses.dialogField('Title').fill('Plants we know');
    await courses.dialogField('Field 1').fill('Plant');
    await courses.dialogButton('Add a field').click();
    await courses.dialogField('Field 2').fill('Where it grows');
    await expectNoA11yViolations(page);
    await courses.dialogButton('Add collection').click();
    await expect(courses.dialog.getByRole('status').getByText(/Plants we know/)).toBeVisible();
    await courses.dialogButton('Done').click();
  });

  await test.step('a field that was saved is hidden, not deleted', async () => {
    await modules.next.click();
    await expect(courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
    await modules.open(COURSES.divided);
    await modules.choose(modules.itemMenu('Plants we know'), 'Change');
    await courses.dialogButton('Remove field 2').click();
    await expect(courses.dialog.getByText(/What people wrote in them is kept/)).toBeVisible();
    await courses.dialogButton('Bring back: Where it grows').click();
    await expect(courses.dialogField('Field 2')).toHaveValue('Where it grows');
    await page.keyboard.press('Escape');
  });

  await test.step('the course is published, as a draft lets no entry in', async () => {
    await courses.openCourse(COURSES.divided);
    await courses.publishDraft();
    await expect(courses.heading('Your course is live')).toBeVisible();
  });

  await test.step('an entry waits until it is approved', async () => {
    await entryWaitsIn(request, token, COURSES.divided);
    await courses.open(`${COURSES_PATH}/${COURSES.divided}`);
    await courses.openTab('People');
    await expect(courses.main.getByText('Foxglove')).toBeVisible();
    await courses.button('Approve: Ada Lindqvist').click();
    await expect(
      courses.main.getByText('The entry of Ada Lindqvist is in the list.'),
    ).toBeVisible();
    await expect(courses.main.getByText('Nothing waits for approval.')).toBeVisible();
    await courses.button('In the list').click();
    await courses.button('Remove: Ada Lindqvist').click();
    await courses.confirm('Remove').click();
    await expect(courses.main.getByText('Nobody has added an entry yet.')).toBeVisible();
  });
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner adds, changes and finds entries, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    const add = async (plant: string) => {
      await learner.button('Add an entry').click();
      await main.getByRole('textbox', { name: 'Plant' }).fill(plant);
      await learner.button('Save').click();
      await expect(main.getByText(plant, { exact: true })).toBeVisible();
    };
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('collection-learner');
    await learner.open(LESSON);
    await expect(main.getByText('Marigold')).toBeVisible();
    await expect(main.getByText('0 of 2 entries added')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);

    await add('Lavender');
    await add('Clover');
    await expect(main.getByText('You added 2 entries. This lesson is done.')).toBeVisible();

    await learner.button('Change: Clover').click();
    await main.getByRole('textbox', { name: 'Plant' }).fill('White clover');
    await learner.button('Save').click();
    await expect(main.getByText('White clover')).toBeVisible();

    await main.getByRole('searchbox', { name: 'Search entries' }).fill('mari');
    await expect(main.getByText('Lavender')).toHaveCount(0);
    await expect(main.getByText('Marigold')).toBeVisible();
    await expect(learner.button('Remove: Marigold')).toHaveCount(0);
  });
}
