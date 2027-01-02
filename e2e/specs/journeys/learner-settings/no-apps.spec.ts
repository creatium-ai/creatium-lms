import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { change } from '../../../helpers/learning';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';

test.skip(noMockApi, 'signs in through the mock API');

/** From here on the person's card stands upright when something is beside it. */
const BESIDE = 900;

for (const look of ['paper', 'atlas'] as const) {
  test(`Settings has no card for apps the company has not turned on, in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('learner');
    await change(request, token, { action: 'no-connectors' });
    await change(request, token, { action: 'no-coach-memory' });
    await page.goto('/settings');
    const main = page.getByRole('main');
    const card = page.getByRole('region', { name: 'Your profile' });
    await openRow(page, 'Your details', look);
    await expect(card).toBeVisible();
    // The page, the person, their calendar, their emails and what they learned elsewhere. On a phone
    // Atlas keeps the last three in closed rows, and the open one repeats the name.
    const isRows = look === 'atlas' && (page.viewportSize()?.width ?? 0) < 700;
    await expect(main.getByRole('heading')).toHaveCount(isRows ? 3 : 5);
    await expect(main.getByText(/apps|connectors/i)).toHaveCount(0);
    await atEverySize(page, async () => {
      await openRow(page, 'Your details', look);
      const name = await card.getByRole('heading').boundingBox();
      const edit = await card.getByRole('button', { name: 'Edit your name' }).boundingBox();
      // One row: the name on the left, and the button beside it at the right end.
      expect(edit?.x).toBeGreaterThan((name?.x ?? 0) + (name?.width ?? 0));
    });
  });
}

test('the card is there with an app to connect, beside the person', async ({
  page,
  request,
  signInAs,
}) => {
  await pickTheme(request, await signInAs('it-admin'), 'paper');
  await signInAs('learner');
  await page.goto('/settings');
  const apps = page.getByRole('region', { name: 'Your apps' });
  const person = page.getByRole('region', { name: 'Your profile' });
  await atEverySize(page, async () => {
    const [card, own] = [await apps.boundingBox(), await person.boundingBox()];
    const isBeside = (page.viewportSize()?.width ?? 0) >= BESIDE;
    expect((card?.x ?? 0) > (own?.x ?? 0) + (own?.width ?? 0)).toBe(isBeside);
  });
});
