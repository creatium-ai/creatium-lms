import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectInlineTargets, expectTouchTarget } from '../../../helpers/targets';

const AUDIT_PATH = '/admin/settings/audit-log';
const CAPTION = 'Audit records';

/** Narrower than any phone the foot is drawn for; there it may take a second line. */
const TWO_LINES_BELOW = 360;

/** The range, the size, the page and the arrows stand on one line. */
async function expectOneLine(pages: Locator): Promise<void> {
  const tops = await pages.evaluate((nav) => {
    const parts = [...nav.querySelectorAll('[data-pager-range], [aria-live], button')];
    return parts.map((part) => {
      const { top, height } = part.getBoundingClientRect();
      return Math.round(top + height / 2);
    });
  });
  expect(Math.max(...tops) - Math.min(...tops), 'one line').toBeLessThanOrEqual(2);
}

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
    const next = main.getByRole('button', { name: 'Next page' });
    const pages = main.getByRole('navigation', { name: 'Pages of the audit log' });
    await atEverySize(page, async () => {
      await expect(main.getByRole('region', { name: CAPTION })).toBeVisible();
      await expect(main.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(filters).toHaveCount(2);
      await next.scrollIntoViewIfNeeded();
      await expect(next).toBeInViewport({ ratio: 0.98 });
      if ((page.viewportSize()?.width ?? 0) >= TWO_LINES_BELOW) {
        await expectOneLine(pages);
      }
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
    await expect(names.first()).toBeVisible();
    await expectInlineTargets(names);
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
