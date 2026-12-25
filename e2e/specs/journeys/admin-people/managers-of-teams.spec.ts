import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { LONG_UNIT_NAME, UNITS } from '../../../mock-api/org-tree-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

const GRACE = 'Grace Mbeki';
const LEARNER = 'Li Wei';
const EVERYTHING = 'Daniel Okafor';

test.skip(noMockApi, 'the teams people manage come from the mock API');

test('the people list finds who manages a team, and says which', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  await signInAs('admin');
  await people.openList();

  await test.step('Managers holds those of one team beside those of everything', async () => {
    await people.roleChoice('Managers').click();
    await expect(page).toHaveURL(/role=manager/);
    await expect(people.row(GRACE).getByText('Manager over Operations')).toBeVisible();
    await expect(people.row(EVERYTHING).getByText('Manager', { exact: true })).toBeVisible();
    await expect(people.row(EVERYTHING).getByText(/ over /)).toHaveCount(0);
    await expect(people.person(LEARNER)).toHaveCount(0);
  });

  await test.step('their tag says Manager at every size, not Learner', async () => {
    await atEverySize(page, async () => {
      const row = people.row(GRACE);
      await expect(row.getByText('Manager', { exact: true })).toBeVisible();
      await expect(row.getByText('Manager over Operations')).toBeVisible();
      await expect(row.getByText('Learner')).toHaveCount(0);
    });
  });
});

test('a person over many teams, one with the longest name, still has a row that fits', async ({
  page,
  signInAs,
  request,
}) => {
  const people = new PeoplePage(page);
  const token = await signInAs('admin');
  const units = [UNITS.sales, UNITS.support, UNITS.longName, UNITS.finance];
  await controlPeople(request, token, { op: 'manages', id: FIXTURES.plain, units });
  await people.openList('?q=grace.mbeki');
  await atEverySize(page, async () => {
    const line = people.row(GRACE).getByText(/^Manager over /);
    await expect(line).toHaveText(`Manager over ${LONG_UNIT_NAME}, Finance, Operations and 2 more`);
    const name = await people.row(GRACE).getByRole('link').boundingBox();
    const said = await line.boundingBox();
    expect(said?.width, 'the line has room').toBeGreaterThan(100);
    expect(name?.width, 'the name is not squeezed').toBeGreaterThan(70);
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
  const rows = people.results.getByRole('listitem');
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

  await expect(rows.nth(0)).toContainText('Manager over Web');
  await expect(rows.nth(1)).toContainText('Learner');
  await expect(people.results.getByText('Operations')).toHaveCount(0);

  await people.roleChoice('Managers').click();
  await expect(page).toHaveURL(/role=manager/);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Manager over Web');

  await people.roleChoice('Learners').click();
  await expect(page).toHaveURL(/role=none/);
  await expect(people.results.locator(`a[href$="${elsewhere}"]`)).toBeVisible();
  await expect(people.results.locator(`a[href$="${here}"]`)).toHaveCount(0);
});
