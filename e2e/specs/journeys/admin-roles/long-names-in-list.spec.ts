import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectInside } from '../../../helpers/inside';
import { noMockApi } from '../../../helpers/mock-api';
import { LONG_UNIT_NAME, UNITS } from '../../../mock-api/org-tree-data';

test.skip(noMockApi, 'signs in through the mock API');

test('a long name in a full list of choices covers no other row', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('admin');
  await page.goto(`/admin/roles?role=manager&unit=${UNITS.longName}`);
  const picker = page.getByRole('main').getByRole('button', { name: /^Choose a unit/ });
  const search = page.getByRole('combobox', { name: 'Choose a unit' });
  const chosen = page.getByRole('option', { selected: true });
  await atEverySize(page, async () => {
    await picker.click();
    // More units than the list has room for.
    await search.fill('er');
    await expect(chosen).toContainText(LONG_UNIT_NAME);
    await expectInside(chosen.getByText(LONG_UNIT_NAME), chosen);
    await page.keyboard.press('Escape');
    await expect(chosen).toHaveCount(0);
  });
});
