import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeopleImportPage } from '../../../pages/people-import-page';
import { PeoplePage } from '../../../pages/people-page';

const BEN = 'Ben Carter';
const FILE = [
  'email,name,direct manager,start date',
  'mona.reyes@example.org,Mona Reyes,otto.lang@example.org,2026-12-28',
  'otto.lang@example.org,Otto Lang,,',
  'lea.brandt@example.org,Lea Brandt,nobody.here@example.org,',
].join('\r\n');

test.skip(noMockApi, 'signing in needs the mock API');

test('an admin records who someone reports to and since when they work here', async ({
  page,
  request,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  const work = people.section('Work');
  const manager = people.main.getByRole('button', { name: /^Direct manager/ });
  const start = people.main.getByLabel('Start date', { exact: true });
  const token = await signInAs('admin');
  await people.openPerson(FIXTURES.plain);
  await expect(people.section('Status')).toBeVisible();
  await expect(work).toHaveCount(0);

  await test.step('both are in the form with the other details, at every size', async () => {
    await people.button('Edit details').click();
    await expect(manager).toHaveAccessibleDescription(/This gives no access/);
    await atEverySize(page, async () => {
      await expect(manager).toBeVisible();
      await expect(start).toBeVisible();
    });
  });

  await test.step('a colleague is searched for and chosen', async () => {
    await manager.click();
    await page.getByRole('combobox', { name: 'Search by name or email' }).fill('ben.carter');
    await page.getByRole('option', { name: BEN }).click();
    await start.fill('2026-12-28');
    await people.button('Save').click();
    await expect(work.getByRole('definition')).toHaveText([BEN, '28 Dec 2026']);
  });

  await test.step('two people cannot report to each other', async () => {
    await controlPeople(request, token, {
      op: 'work',
      work: { [FIXTURES.invited]: { directManagerId: FIXTURES.plain } },
    });
    await page.reload();
    await people.button('Edit details').click();
    await manager.click();
    await page.getByRole('combobox', { name: 'Search by name or email' }).fill('ben.carter');
    await page.getByRole('option', { name: BEN }).click();
    await people.button('Save').click();
    await expect(people.main.getByText(/^They already report to this person/)).toBeVisible();
    await people.button('Cancel').click();
  });

  await test.step('someone who left is said to have, and can be taken away', async () => {
    await controlPeople(request, token, {
      op: 'work',
      work: { [FIXTURES.plain]: { directManagerId: FIXTURES.deactivated } },
    });
    await page.reload();
    await expect(work.getByRole('definition')).toHaveText(/Deactivated$/);
    await people.button('Edit details').click();
    await manager.click();
    await page.getByRole('option', { name: 'None' }).click();
    await people.button('Save').click();
    await expect(people.button('Edit details')).toBeFocused();
    await expect(work).toHaveCount(0);
  });
});

test('a file names a manager who is on a later line', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  const file = new PeopleImportPage(page);
  await signInAs('admin');
  await file.open();
  await file.choose(FILE);
  await expect(file.lines("Lines that can't be used")).toHaveText([
    /Lea Brandt.*has the email of the direct manager/,
  ]);
  await file.button(/^Import 2 people/).click();
  await expect(file.heading('2 people added')).toBeVisible();
  await people.openList('?q=mona');
  await people.results.getByRole('link', { name: 'Mona Reyes' }).click();
  await expect(people.section('Work').getByRole('definition')).toHaveText([
    'Otto Lang',
    '28 Dec 2026',
  ]);
});
