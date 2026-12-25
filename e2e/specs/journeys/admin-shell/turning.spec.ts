import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
// Lower than any laptop window: the rail is at its closest here and still too long.
const LOWEST = { width: 1024, height: 500 };
const LAPTOPS = [
  { width: 960, height: 590 },
  { width: 1366, height: 650 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

test.describe('the admin shell on a short screen', () => {
  test.skip(noMockApi, 'signs in through the mock API');

  test('turning the phone keeps the open menu, and shows every place at once', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    await page.setViewportSize(PORTRAIT);
    await signInAs('it-admin');
    await shell.openShell('/admin/people');
    await shell.openMenuButton.click();
    await expect(shell.menuLink('People')).toBeFocused();

    await page.setViewportSize(LANDSCAPE);
    await expect(shell.drawer).toBeVisible();
    await expect(shell.menuLink('People')).toBeFocused();
    for (const link of await shell.menu.getByRole('link').all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
    }
    await expectNoA11yViolations(page);

    await page.setViewportSize(PORTRAIT);
    await expect(shell.drawer).toBeVisible();
  });

  test('a phone already on its side can see and open the menu', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await page.setViewportSize(PORTRAIT);
    await signInAs('it-admin');
    await shell.openShell('/admin/people');
    await page.setViewportSize(LANDSCAPE);
    await expect(shell.openMenuButton).toBeInViewport({ ratio: 1 });
    const [icon, bar] = await shell.openMenuButton.evaluate((button) => {
      const canvas = document.createElement('canvas').getContext('2d');
      const lightness = (color: string): number => {
        if (canvas === null) {
          return 0;
        }
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        const [red = 0, green = 0, blue = 0] = canvas.getImageData(0, 0, 1, 1).data;
        return (red + green + blue) / 3;
      };
      const page = getComputedStyle(document.body).backgroundColor;
      return [lightness(getComputedStyle(button).color), lightness(page)];
    });
    expect((bar ?? 0) - (icon ?? 0), 'dark lines on the light bar').toBeGreaterThan(120);
    await shell.openMenuButton.click();
    await expect(shell.drawer).toBeVisible();
    await expect(shell.menuLink('People')).toBeFocused();
  });

  test('the bar names the section, and scrolls away when the phone is on its side', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    const bar = page.getByRole('banner');
    await page.setViewportSize(LANDSCAPE);
    await signInAs('it-admin');
    await shell.openShell('/admin');
    await expect(bar).toContainText('Home');
    await shell.section('Recent activity').scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, LANDSCAPE.height);
    await expect(bar).not.toBeInViewport();

    await page.setViewportSize(PORTRAIT);
    await expect(bar).toBeInViewport();
    await shell.open('/admin/settings/audit-log');
    await expect(bar).toContainText('Settings');
  });

  test('the rail of every laptop window shows every place at once', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('it-admin');
    for (const size of LAPTOPS) {
      await test.step(`${size.width} by ${size.height}`, async () => {
        await page.setViewportSize(size);
        await shell.openShell('/admin');
        for (const link of await shell.menu.getByRole('link').all()) {
          await expect(link).toBeInViewport({ ratio: 1 });
          expect(
            (await link.boundingBox())?.height,
            'high enough for a thumb',
          ).toBeGreaterThanOrEqual(44);
        }
        await expect(shell.accountButton('Asha Rao')).toBeInViewport({ ratio: 1 });
        await expect(shell.railArrow('down')).toHaveCount(0);
        const hidden = await shell.menuBox.evaluate((box) => box.scrollHeight - box.clientHeight);
        expect(hidden, 'nothing to scroll to').toBeLessThanOrEqual(1);
        const [box, last] = await Promise.all([
          shell.menuBox.boundingBox(),
          shell.menuLink('Settings').boundingBox(),
        ]);
        const bottomOf = (part: typeof box): number => (part?.y ?? 0) + (part?.height ?? 0);
        expect(bottomOf(box) - bottomOf(last), 'no empty foot').toBeLessThanOrEqual(1);
      });
    }
  });

  test('the rail of a very low window scrolls inside itself', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await page.setViewportSize(LOWEST);
    await signInAs('it-admin');
    await shell.openShell('/admin/settings/connectors');
    await expect(shell.menuLink('Settings'), 'it starts at the current page').toBeInViewport();
    await expect(shell.accountButton('Asha Rao')).toBeInViewport({ ratio: 1 });
    await shell.menuLink('Home').focus();
    await expect(shell.menuLink('Home')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY), 'the page itself stays put').toBe(0);
  });

  test('the rail shows an arrow past the end that hides places, clear of the menu', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    await page.setViewportSize(LOWEST);
    await signInAs('it-admin');
    await shell.openShell('/admin/settings/connectors');

    await test.step('at the end of the menu, only the upper arrow', async () => {
      await expect(shell.railArrow('up')).toBeVisible();
      await expect(shell.railArrow('down')).toHaveCount(0);
    });

    await test.step('at its start, only the lower arrow, drawn under the menu box', async () => {
      await shell.menuLink('Home').focus();
      await expect(shell.railArrow('down')).toBeVisible();
      await expect(shell.railArrow('up')).toHaveCount(0);
      const box = await shell.menuBox.boundingBox();
      const arrow = await shell.railArrow('down').boundingBox();
      expect(arrow?.y ?? 0, 'the arrow starts where the menu box ends').toBeGreaterThanOrEqual(
        Math.floor((box?.y ?? 0) + (box?.height ?? 0)),
      );
      expect(arrow?.height, 'a full target on the lowest window').toBeGreaterThanOrEqual(24);
    });

    await test.step('a click on the arrow brings hidden places up', async () => {
      await shell.railArrow('down').click();
      await expect(shell.railArrow('up')).toBeVisible();
    });
  });
});

// The page asks for its first script early, and a browser without scripts refuses that.
const NO_SCRIPTS = [/^request failed: \S+\/_next\/static\/\S+\.js \(csp\)$/];

// The page as the server sends it, which is what a slow connection shows for seconds.
test.describe('the admin shell before its scripts are there', () => {
  test.skip(noMockApi, 'signs in through the mock API');
  test.use({ javaScriptEnabled: false });

  for (const { menu, size, wrong } of [
    { menu: 'rail', size: PORTRAIT, wrong: 'side menu in a narrow window' },
    { menu: 'phone', size: { width: 1440, height: 900 }, wrong: 'bottom menu in a wide window' },
  ]) {
    test(`never shows the ${wrong}, whatever was remembered`, async ({
      pageExpecting,
      context,
      baseURL,
      signInAs,
    }) => {
      const page = await pageExpecting(NO_SCRIPTS);
      await page.setViewportSize(size);
      await signInAs('it-admin');
      await context.addCookies([{ name: 'lms_shell_layout', value: menu, url: baseURL }]);
      const shell = new AdminShellPage(page);
      await shell.open();
      await expect(page.locator(`[data-layout="${menu}"]`).first()).toBeVisible();
      await expect(shell.main).toBeVisible();
      await expect(shell.menu).toBeHidden();
    });
  }

  test('shows the menu that was remembered when it fits the window', async ({
    pageExpecting,
    context,
    baseURL,
    signInAs,
  }) => {
    const page = await pageExpecting(NO_SCRIPTS);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAs('it-admin');
    await context.addCookies([{ name: 'lms_shell_layout', value: 'rail', url: baseURL }]);
    const shell = new AdminShellPage(page);
    await shell.open();
    await expect(shell.menu).toBeVisible();
  });
});
