import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { UNITS } from '../../../mock-api/org-tree-data';
import { PeoplePage } from '../../../pages/people-page';

const GRACE = 'Grace Mbeki';
const LEARNER = 'Li Wei';
const EVERYTHING = 'Daniel Okafor';

test.skip(noMockApi, 'the teams people manage come from the mock API');

test('the people list finds who manages a team, and their page says which', async ({
  page,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  await signInAs('admin');
  await people.openList();

  await test.step('Managers holds those of one team beside those of everything', async () => {
    await people.showOnly('Managers');
    await expect(page).toHaveURL(/role=manager/);
    await expect(people.row(GRACE)).toContainText('Manager');
    await expect(people.row(EVERYTHING)).toContainText('Manager');
    await expect(people.person(LEARNER)).toHaveCount(0);
  });

  await test.step('the row says Manager at every size, not Learner', async () => {
    await atEverySize(page, async () => {
      const row = people.row(GRACE);
      await expect(row.getByText('Manager', { exact: true })).toBeVisible();
      await expect(row.getByText('Learner')).toHaveCount(0);
    });
  });

  await test.step('the page it opens says over which team', async () => {
    await people.person(GRACE).click();
    const over = people.section('Roles').getByRole('list', { name: 'Manager over' });
    await expect(over).toContainText('Operations');
  });
});

test('a manager of one team is told of no role over another', async ({
  page,
  signInAs,
  request,
}) => {
  const people = new PeoplePage(page);
  const token = await signInAs('unit-manager');
  await people.openList();
  const { rows } = people;
  // Reading the links does not wait for the list, which can come after the page.
  await expect(rows.nth(1)).toBeVisible();
  const [here, elsewhere] = await rows
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')?.split('/').at(-1) ?? ''),
    );
  await controlPeople(request, token, {
    op: 'manages',
    id: here,
    units: [UNITS.web, UNITS.operations],
  });
  await controlPeople(request, token, { op: 'manages', id: elsewhere, units: [UNITS.operations] });
  await people.openList();

  await expect(rows.nth(0)).toContainText('Manager');
  await expect(rows.nth(1)).toContainText('Learner');
  await expect(people.results.getByText('Operations')).toHaveCount(0);

  await people.showOnly('Managers');
  await expect(page).toHaveURL(/role=manager/);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Manager');

  await people.showOnly('Learners');
  await expect(page).toHaveURL(/role=none/);
  // The table and the phone's list are both in the page, and one of them is drawn.
  const theirs = people.results.locator(`a[href$="${elsewhere}"]`).filter({ visible: true });
  await expect(theirs).toHaveCount(1);
  await expect(people.results.locator(`a[href$="${here}"]`)).toHaveCount(0);
});
