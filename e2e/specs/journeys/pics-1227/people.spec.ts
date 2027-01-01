import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { FIXTURES } from '../../../mock-api/people-data';
import { GiveCoursesDialog } from '../../../pages/give-courses-dialog';
import { PeopleImportPage } from '../../../pages/people-import-page';
import { PeoplePage } from '../../../pages/people-page';
import { takePicture } from './take-picture';

const BEN = 'Ben Carter';
const FILE = [
  'email,name,direct manager,start date',
  'mona.reyes@example.org,Mona Reyes,otto.lang@example.org,2026-12-28',
  'otto.lang@example.org,Otto Lang,,',
].join('\r\n');

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of giving several courses', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  const people = new PeoplePage(page);
  await people.openList();
  const ticks = people.results.getByRole('checkbox', { name: /^Select (?!all)/, disabled: false });
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  const bar = page.getByRole('region', { name: 'Chosen people' });
  await expect(bar.getByRole('button', { name: 'Give courses' })).toBeVisible();
  await takePicture(page, 'several-courses-1-people-chosen');

  await bar.getByRole('button', { name: 'Give courses' }).click();
  const dialog = new GiveCoursesDialog(page);
  await dialog.choose('A hard renewal call', 'Handling price objections');
  await expect(dialog.self).toContainText('2 of 20 chosen');
  await takePicture(page, 'several-courses-2-courses-chosen');

  await dialog.count();
  await expect(dialog.self).toContainText('2 people, 2 courses');
  await takePicture(page, 'several-courses-3-count-before-saving');
});

test('pictures of the direct manager and the start date', async ({ page, signInAs }) => {
  await signInAs('admin');
  const people = new PeoplePage(page);
  const manager = people.main.getByRole('button', { name: /^Direct manager/ });
  const work = people.section('Work');
  await people.openPerson(FIXTURES.plain);
  await people.button('Edit details').click();
  await manager.click();
  await page.getByRole('combobox', { name: 'Search by name or email' }).fill('ben.carter');
  await page.getByRole('option', { name: BEN }).click();
  await people.main.getByLabel('Start date', { exact: true }).fill('2026-12-28');
  await expect(manager).toContainText(BEN);
  await takePicture(page, 'manager-1-form', manager);

  await people.button('Save').click();
  await expect(work.getByRole('definition')).toHaveText([BEN, '28 Dec 2026']);
  await takePicture(page, 'manager-2-on-the-person', work);
});

test('a picture of a file with managers and start dates', async ({ page, signInAs }) => {
  await signInAs('admin');
  const people = new PeoplePage(page);
  const file = new PeopleImportPage(page);
  await file.open();
  await file.choose(FILE);
  await file.button(/^Import 2 people/).click();
  await expect(file.heading('2 people added')).toBeVisible();
  await people.openList('?q=mona');
  await people.results.getByRole('link', { name: 'Mona Reyes' }).click();
  const work = people.section('Work');
  await expect(work.getByRole('definition')).toHaveText(['Otto Lang', '28 Dec 2026']);
  await takePicture(page, 'manager-3-from-a-file', work);
});
