import { expect, test } from '../../../fixtures/test';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test('choose outside content, review the link and save a lesson', async ({ page, signInAs }) => {
  await signInAs('admin');
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  const { courses } = modules;
  await courses.startItem(D.practice, 'Outside tool');
  const popup = page.context().waitForEvent('page');
  await courses.dialogButton('Choose content').click();
  await (await popup).getByRole('button', { name: 'Reading maps' }).click();
  await expect(courses.dialogField('Name')).toHaveValue('Reading maps');
  await expect(courses.dialogField('Link in the tool')).toHaveValue(
    'https://coach.example.org/lti/launch/maps',
  );
  await courses.dialogButton('Add tool').click();
  await courses.dialogButton('Done').click();
  await modules.next.click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await modules.open(COURSES.divided);
  await expect(modules.item('Reading maps')).toContainText('Outside tool');
});
