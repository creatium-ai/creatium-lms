import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { makeGroupSet } from '../../../helpers/course-groups-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { GROUP_LESSON, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an author lets each group fill a collection by itself', async ({
  page,
  signInAs,
  request,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const groups = courses.dialog.getByRole('combobox', { name: 'Groups', exact: true });
  await makeGroupSet(request, await signInAs('admin'), COURSES.divided, 'Classes');

  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Collection');
  await courses.dialogField('Title').fill('Plants we know');
  await courses.dialogField('Field 1').fill('Plant');
  await groups.click();
  await courses.option('Each group by itself').click();
  await expect(
    courses.dialog.getByText('People see only what their own group adds.'),
  ).toBeVisible();
  await expect(courses.dialog.getByText(/no group|has a group/)).toBeVisible();
  await expectNoA11yViolations(page);
  await courses.dialogButton('Add collection').click();
  await courses.dialogButton('Done').click();
  await modules.next.click();
  await expect(courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();

  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu('Plants we know'), 'Change');
  await expect(groups).toContainText('Each group by itself');
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner looks at the entries of another group, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const { main } = learner;
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('collection-learner');
    await learner.open(`/courses/${MODULE_COURSES.collection}/items/${GROUP_LESSON}`);
    await expect(
      main.getByText('You add for North garden. The other groups can read it.'),
    ).toBeVisible();
    await expect(main.getByText('Marigold')).toBeVisible();
    const filter = main.getByRole('combobox', { name: 'Group', exact: true });
    const show = async (group: string) => {
      await filter.click();
      await page.getByRole('option', { name: group, exact: true }).click();
    };
    await show('North garden (your group)');
    await expect(main.getByText('No entries yet')).toBeVisible();
    await show('South garden');
    await expect(main.getByText('Marigold')).toBeVisible();
    // The entries start where the fields above them do, in each theme.
    const first = main.getByRole('listitem').filter({ hasText: 'Marigold' });
    const [entryAt, filterAt] = [await first.boundingBox(), await filter.boundingBox()];
    expect(entryAt?.x).toBeCloseTo(filterAt?.x ?? 0, 0);
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });
}
