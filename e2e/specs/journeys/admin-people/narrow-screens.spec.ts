import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { addPerson } from '../../../helpers/people-api';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { GroupsPage } from '../../../pages/groups-page';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signs in through the mock API');

const HEIGHT = 800;

for (const width of [320, 360, 390]) {
  test(`an email too long to stand beside "Edit details" at ${width} px breaks only after its @`, async ({
    page,
    signInAs,
    request,
  }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    const token = await signInAs('it-admin');
    const email = 'sam@northwindtraders.example';
    const id = await addPerson(request, token, { email, displayName: 'Sam Okafor' });
    const people = new PeoplePage(page);
    await people.openPerson(id);

    const domain = people.main.locator('p', { hasText: 'northwindtraders' });
    const lines = await domain.evaluate((line) => {
      const range = document.createRange();
      range.selectNodeContents(line.lastChild!);
      return range.getClientRects().length;
    });
    expect(lines, 'lines the part after the @ takes').toBe(1);
    await expect(people.button('Edit details')).toBeVisible();
  });
}

test('a long name of a group has the whole width of a phone', async ({ page, signInAs }) => {
  const groups = new GroupsPage(page);
  await signInAs('it-admin');
  await groups.openGroup(GROUP_FIXTURES.longName);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const name = await groups.main.getByRole('heading', { level: 1 }).boundingBox();
    const under = await groups.section('Members').boundingBox();
    expect(Math.round(name!.width), `the name at ${width} px`).toBe(Math.round(under!.width));
  }
});
