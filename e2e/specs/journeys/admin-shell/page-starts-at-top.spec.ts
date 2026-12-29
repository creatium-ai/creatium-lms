import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a page opened from one that was scrolled a little starts below the bar', async ({
  page,
  signInAs,
}) => {
  const shell = new AdminShellPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('admin');
  await shell.openShell('/admin/courses');
  // Too little for the top of the page to leave the window, so the router leaves it there.
  await page.evaluate(() => window.scrollTo({ top: 50, behavior: 'instant' }));
  // Not a click: that would scroll the card into view first.
  await shell.main
    .getByRole('link', { name: 'Discovery calls, part 1' })
    .evaluate((card: HTMLElement) => card.click());

  await expect(shell.heading('Discovery calls, part 1')).toBeVisible();
  const first = shell.main.getByRole('link', { name: 'Courses', exact: true });
  await expect
    .poll(async () => {
      const bar = await page.getByRole('banner').boundingBox();
      const top = (await first.boundingBox())?.y ?? 0;
      return bar !== null && top >= bar.y + bar.height;
    })
    .toBe(true);
});

test('a page beside the rail keeps no room for a bar it does not have', async ({
  page,
  signInAs,
}) => {
  const shell = new AdminShellPage(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await signInAs('admin');
  await shell.openShell('/admin/courses');
  await expect(shell.layout('rail')).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('scroll-padding-top', 'auto');
});
