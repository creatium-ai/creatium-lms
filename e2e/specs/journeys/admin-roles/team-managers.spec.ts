import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { UNITS } from '../../../mock-api/org-tree-data';

const GRACE = 'Grace Mbeki';

test.skip(noMockApi, 'the teams people manage come from the mock API');

test('someone who manages one team is counted and listed with the managers', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  await page.goto('/admin/roles?role=manager');
  const main = page.getByRole('main');
  const list = main.getByRole('list', { name: 'People with the Manager role' });
  const row = list.getByRole('listitem').filter({ hasText: GRACE });

  await test.step('the row names the team, at every size, and has nothing to remove', async () => {
    await expect(row).toContainText('Manager of Operations');
    await expect(row.getByRole('button')).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(row.getByText('Manager of Operations')).toBeVisible();
    });
    await expectSound(page);
  });

  await test.step('the card counts everyone in the list', async () => {
    const people = await list.getByRole('listitem').count();
    const card = main.getByRole('navigation', { name: 'Roles' }).getByRole('link');
    await expect(card.filter({ hasText: /^Manager/ })).toHaveText(`Manager${people} people`);
  });

  await test.step('the team leads to where its managers are changed', async () => {
    await row.getByRole('link', { name: 'Operations' }).click();
    await expect(page).toHaveURL(new RegExp(`unit=${UNITS.operations}#managers-over-a-unit$`));
    const units = main.getByRole('region', { name: 'Managers over a unit' });
    await expect(
      units.getByRole('button', { name: `Remove ${GRACE} as a manager of Operations` }),
    ).toBeInViewport();
  });
});
