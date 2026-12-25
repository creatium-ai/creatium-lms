import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PAGES = [
  '/admin/people',
  '/admin/people/groups',
  '/admin/analytics',
  '/admin/settings/brand',
  '/admin/settings',
  '/admin/settings/connectors',
  '/admin/settings/mcp',
  '/admin/settings/audit-log',
];
const SIZES = [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
];
const MOST_STOPS = 80;

/** The focused control in the page, when a bar lies over all of it; null when it can be seen. */
function hiddenFocus(): string | null {
  const control = document.activeElement;
  const main = document.querySelector('main');
  if (!control || !main?.contains(control)) {
    return null;
  }
  const box = control.getBoundingClientRect();
  const bars = [
    document.querySelector('header')?.getBoundingClientRect(),
    document.querySelector('[data-phone-tabs]')?.getBoundingClientRect(),
  ];
  const covered = bars.some((bar) => bar && box.top >= bar.top && box.bottom <= bar.bottom);
  const outside = box.bottom <= 0 || box.top >= window.innerHeight;
  return covered || outside ? `${control.textContent || control.getAttribute('aria-label')}` : null;
}

test.describe('the keyboard on a phone', () => {
  test.skip(noMockApi, 'signs in through the mock API');
  test.skip(({ isMobile }) => !isMobile, 'a wide screen has no bar at the bottom');

  for (const path of PAGES) {
    test(`never stops behind a bar on ${path}`, async ({ page, signInAs }) => {
      const shell = new AdminShellPage(page);
      await signInAs('admin');
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await shell.openShell(path);
        // The page can still be loading, with nothing in it to stop at.
        const controls = shell.main.locator('a[href], button, input').filter({ visible: true });
        await expect(controls.first()).toBeVisible();
        await shell.main.focus();
        for (const key of ['Tab', 'Shift+Tab']) {
          let inside = 0;
          for (let stop = 0; stop < MOST_STOPS; stop += 1) {
            await page.keyboard.press(key);
            const isInside = await shell.main.evaluate((main) =>
              main.contains(document.activeElement),
            );
            if (!isInside) {
              break;
            }
            inside += 1;
            expect(await page.evaluate(hiddenFocus), `${key} at ${size.width}`).toBeNull();
          }
          expect(inside, `${key} reached the controls`).toBeGreaterThan(0);
        }
      }
    });
  }

  test('Back from a new course leaves a page that scrolls', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('admin');
    await shell.openShell('/admin/courses/new');
    await shell.main.getByRole('button', { name: 'Leave this course' }).click();
    await expect(page).toHaveURL(/\/admin\/courses$/);
    await shell.openMenuButton.click();
    await expect(shell.drawer).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/courses\/new$/);
    await expect(shell.drawer).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  });
});
