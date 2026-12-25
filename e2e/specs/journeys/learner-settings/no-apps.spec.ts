import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { change } from '../../../helpers/learning';
import { pickTheme } from '../../../helpers/learner-theme';
import { controlMcp } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

for (const look of ['paper', 'atlas'] as const) {
  test(`Settings has no card for apps the company has not turned on, in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('learner');
    await change(request, token, { action: 'no-connectors' });
    await controlMcp(request, token, { serverEnabled: false });
    await page.goto('/settings');
    const main = page.getByRole('main');
    const card = page.getByRole('region', { name: 'Your profile' });
    await expect(card).toBeVisible();
    await expect(main.getByRole('button', { name: 'MCP connections' })).toHaveCount(0);
    await expect(main.getByText(/apps|connectors/i)).toHaveCount(0);
    await atEverySize(page, async () => {
      const name = await card.getByRole('heading').boundingBox();
      const edit = await card.getByRole('button').boundingBox();
      // One row: the name on the left, and the button beside it at the right end.
      expect(edit?.x).toBeGreaterThan((name?.x ?? 0) + (name?.width ?? 0));
    });
  });

  test(`Settings shows only available panels in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('learner');
    const apps = page.getByRole('button', { name: 'Your apps' });
    const mcp = page.getByRole('button', { name: 'MCP connections' });
    const profile = page.getByRole('region', { name: 'Your profile' });
    await page.goto('/settings');
    await expect(apps).toHaveAttribute('aria-expanded', 'false');
    await expect(mcp).toHaveAttribute('aria-expanded', 'false');
    await expect(profile).toHaveCount(0);
    await controlMcp(request, token, { serverEnabled: false });
    await page.reload();
    await expect(apps).toBeVisible();
    await expect(mcp).toHaveCount(0);
    await expect(profile).toHaveCount(0);
    await controlMcp(request, token, { serverEnabled: true });
    await change(request, token, { action: 'no-connectors' });
    await page.reload();
    await expect(mcp).toBeVisible();
    await expect(apps).toHaveCount(0);
    await expect(profile).toHaveCount(0);
  });
}
