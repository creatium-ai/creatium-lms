import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { addPerson } from '../../../helpers/people-api';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an email too long to stand beside "Edit details" at 360 px breaks only after its @', async ({
  page,
  signInAs,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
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
