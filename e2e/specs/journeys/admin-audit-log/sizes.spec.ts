import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoSharedTaps, expectTouchTarget } from '../../../helpers/targets';

const AUDIT_PATH = '/admin/settings/audit-log';
const CAPTION = 'Audit records';

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${AUDIT_PATH}${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}

test.describe('the audit log at every size', () => {
  test('the records, the filters and the way to older ones', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page);
    const main = page.getByRole('main');
    const filters = main.getByRole('button', { name: /^(Who made the change|Changes made to)/ });
    const next = main.getByRole('button', { name: 'Next' });
    await atEverySize(page, async () => {
      await expect(main.getByRole('region', { name: CAPTION })).toBeVisible();
      await expect(main.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(filters).toHaveCount(2);
      await next.scrollIntoViewIfNeeded();
      await expect(next).toBeInViewport({ ratio: 0.98 });
      if (isMobile) {
        await expectTouchTarget(next, 'the way to older records');
        await expectTouchTarget(filters.first(), 'a filter');
      }
    });
  });

  test('a row on a phone has names a thumb can hit', async ({ page, signInAs, isMobile }) => {
    test.skip(!isMobile, 'a mouse needs less room');
    await signInAs('it-admin');
    await open(page);
    const names = page.getByRole('region', { name: CAPTION }).getByRole('link');
    // Names inside a sentence: 24 px is the least WCAG AA asks for, and none may share a spot.
    for (const name of (await names.all()).slice(0, 12)) {
      const heights = await name.evaluate((link) =>
        [...link.getClientRects()].map((line) => line.height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(24);
    }
    await expectNoSharedTaps(names);
  });

  test('what a change was made to is said once, whatever the width', async ({ page, signInAs }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page);
    const removed = page
      .getByRole('main')
      .getByText('removed by directory')
      .filter({ visible: true });
    await atEverySize(page, async () => {
      await expect(removed).toHaveCount(1);
    });
  });

  test('the search that takes too long keeps its way out on screen', async ({ page, signInAs }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page, '?from=2000-01-01T00:00:00.000Z');
    const shorter = page.getByRole('button', { name: 'Show the last 7 days' });
    await atEverySize(page, async () => {
      await shorter.scrollIntoViewIfNeeded();
      await expect(shorter).toBeInViewport({ ratio: 0.98 });
    });
  });
});
