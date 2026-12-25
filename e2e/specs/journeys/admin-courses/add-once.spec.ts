import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a double click on Add puts one lesson in, and asks for nothing', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice);
  await courses.dialogField('Address').fill('https://learn.example.org/role-plays');
  await courses.dialogField('Title').fill('Role plays');
  await courses.dialogButton('Add').dblclick();

  await expect(courses.dialog.getByText(`Role plays added to ${D.practice}.`)).toBeVisible();
  await expect(courses.dialogField('Address')).toHaveValue('');
  await expect(courses.dialogField('Address')).toBeFocused();
  await expect(courses.dialog.getByText(/Give a full address/)).toHaveCount(0);
  await expectSound(page);

  await courses.dialogButton('Done').click();
  await expect(modules.item('Role plays')).toHaveCount(1);
});
