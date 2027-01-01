import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { makeGardens } from './gardens';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who chooses how groups fill a collection', async ({
  page,
  signInAs,
  request,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const groups = courses.dialog.getByRole('combobox', { name: 'Groups', exact: true });
  const token = await signInAs('admin');
  await makeGardens(request, token, COURSES.divided);
  const choose = async (name: string) => {
    await groups.click();
    await courses.option(name).click();
    await expect(page.getByRole('option')).toHaveCount(0);
  };

  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Collection');
  await courses.dialogField('Title').fill('Plants of our gardens');
  await courses.dialogField('Field 1').fill('Plant');
  await expect(groups).toContainText('Everybody together');
  await takePicture(page, 'groups-1-together-admin', groups);

  await groups.click();
  await expect(courses.option('Each group by itself')).toBeVisible();
  await takePicture(page, 'groups-2-choices-admin', groups);
  await courses.option('Each group by itself').click();
  await expect(page.getByRole('option')).toHaveCount(0);
  const none = courses.dialog.getByText(
    '2 people have no group. Each sees only their own entries.',
  );
  await expect(none).toBeVisible();
  await takePicture(page, 'groups-3-apart-admin', none);

  await choose("Groups can look at each other's");
  await expect(none).toBeVisible();
  await takePicture(page, 'groups-4-visible-admin', none);
});
