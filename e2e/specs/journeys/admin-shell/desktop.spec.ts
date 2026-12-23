import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { meCalls, noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage, HOME_HEADING } from '../../../pages/admin-shell-page';

const MENU = ['Home', 'People', 'Courses', 'Analytics', 'Brand', 'Settings'];
const SETTINGS = [
  'Connectors',
  'MCP',
  'Outside tools',
  'Sign-in',
  'AI provider',
  'AI coach',
  'Audit log',
];
const PANEL_WINDOWS = [
  [768, 1024],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
] as const;
/** The page's edge above and below the rail. */
const RAIL_FRAME = 16;
const MAX_TABS = 12;
const HOME_COURSES = 4;

test.describe('the admin shell on a desktop', () => {
  test.skip(noMockApi, 'signs in through the mock API');
  test.skip(({ isMobile }) => isMobile, 'the phone layout has its own journey');

  test('an IT admin moves through the menu by keyboard', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('it-admin');
    await shell.openShell();
    await expect(shell.heading(HOME_HEADING)).toBeVisible();
    await expect(page).toHaveTitle('Home · Open LMS admin');

    await test.step('the first Tab stop is the skip link, and it leads to the content', async () => {
      await page.keyboard.press('Tab');
      await expect(shell.skipLink).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(shell.main).toBeFocused();
    });

    await test.step('Tab walks the menu in its order', async () => {
      await shell.openShell();
      for (let presses = 0; presses < MAX_TABS; presses += 1) {
        await page.keyboard.press('Tab');
        if (await shell.menuLink('Home').evaluate((link) => link === document.activeElement)) {
          break;
        }
      }
      await expect(shell.menuLink('Home')).toBeFocused();
      for (const label of MENU.slice(1)) {
        await page.keyboard.press('Tab');
        await expect(shell.menuPlace(label)).toBeFocused();
      }
    });

    await test.step('Enter opens the focused page and focus moves to its content', async () => {
      await page.keyboard.press('Shift+Tab');
      await expect(shell.menuLink('Brand')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/admin\/brand$/);
      await expect(shell.heading('Your logo, your colors')).toBeVisible();
      await expect(shell.main).toBeFocused();
      await expect(page).toHaveTitle('Brand · Open LMS admin');
      await expect(shell.menuLink('Brand')).toHaveAttribute('aria-current', 'page');
      await expect(shell.menu.locator('[aria-current="page"]')).toHaveCount(1);
    });
  });

  test('Home says how many learn a course and how far they are, to who may know', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    const course = shell.section('Your courses').getByRole('link', { name: /^Data privacy/ });
    await signInAs('admin');
    await shell.openShell();
    await expect(course).toContainText(/\d+\slearners • \d+%\sdone/);
    await expect(shell.section('Your courses')).toContainText('No learners yet');

    await signInAs('author');
    await shell.openShell();
    await expect(course).toContainText('Published');
    await expect(shell.section('Your courses')).not.toContainText('learner');
  });

  test('Home greets the person and says plainly what is not there yet', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    await signInAs('admin');
    await shell.openShell();
    await expect(shell.heading(HOME_HEADING)).toBeVisible();
    await expect(shell.section('Your courses').getByRole('listitem')).toHaveCount(HOME_COURSES);
    await expect(shell.section('Recent activity')).toContainText(
      'Priya Shah gave Daniel Okafor the Manager role',
    );
    await expect(shell.section('Recent activity').getByRole('listitem').first()).toContainText(
      '12 min ago',
    );
    await expect(shell.section('Recent activity').getByRole('listitem')).toHaveCount(5);

    await test.step('the logo is a picture that loads, not a broken one', async () => {
      const width = await shell.logoImage.evaluate((image: HTMLImageElement) => image.naturalWidth);
      expect(width).toBeGreaterThan(0);
    });

    await test.step('"New course" and "Audit log" lead to real pages', async () => {
      await shell.main.getByRole('button', { name: 'New course' }).click();
      await expect(shell.heading('Name your course')).toBeVisible();
      await shell.menuLink('Home').click();
      await shell.main.getByRole('link', { name: 'Audit log' }).click();
      await expect(shell.heading('Every change, newest first')).toBeVisible();
    });
  });

  test('Settings opens a panel of its pages, only those the person may open', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);

    for (const persona of ['it-admin', 'admin'] as const) {
      await test.step(`${persona} can move between all settings pages`, async () => {
        await signInAs(persona);
        await shell.openShell();
        await shell.sectionButton('Settings').click();
        const cards = shell.sectionPanel('Settings').getByRole('link');
        expect(await cards.locator('b').allInnerTexts()).toEqual(SETTINGS);
        await expectNoA11yViolations(page);
        await shell.sectionCard('Settings', 'Audit log').click();
        await expect(shell.heading('Every change, newest first')).toBeVisible();
        await expect(shell.settingsPlace('Audit log')).toBeVisible();
        await expect(shell.sectionPanel('Settings')).toHaveCount(0);
        await expect(shell.main).toBeFocused();
      });
    }

    await test.step('it opens at the page the person is on, and Escape puts it away', async () => {
      await shell.sectionButton('Settings').click();
      await expect(shell.sectionCard('Settings', 'Audit log')).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(shell.sectionCard('Settings', 'Audit log')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(shell.sectionPanel('Settings')).toHaveCount(0);
      await expect(shell.sectionButton('Settings')).toBeFocused();
    });

    await test.step('a creator has none of them', async () => {
      await signInAs('author');
      await shell.open('/admin/settings/mcp');
      await expect(shell.heading('You do not have access to this page')).toBeVisible();
    });
  });

  test('the Settings panel is as tall as the rail, and every card can be reached', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    await signInAs('admin');
    await shell.openShell('/admin/settings/mcp');
    for (const [width, height] of PANEL_WINDOWS) {
      await test.step(`${width} by ${height}`, async () => {
        await page.setViewportSize({ width, height });
        await shell.sectionButton('Settings').click();
        await shell.sectionCard('Settings', 'Audit log').focus();
        await expect(shell.sectionCard('Settings', 'Audit log')).toBeInViewport({ ratio: 0.98 });
        await expect(shell.sectionPanel('Settings').getByRole('heading')).toBeInViewport({
          ratio: 1,
        });
        expect((await shell.sectionPanel('Settings').boundingBox())?.height).toBe(
          height - 2 * RAIL_FRAME,
        );
        await expectNoHorizontalOverflow(page);
        await page.keyboard.press('Escape');
      });
    }
  });

  test('a manager sees only the sections a manager can open', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('manager');
    await shell.open();
    await expect(shell.heading(HOME_HEADING)).toBeVisible();
    expect(await shell.menuLabels()).toEqual(['Home', 'People', 'Analytics']);
    await expect(shell.section('Recent activity')).toHaveCount(0);
    await expect(shell.section('Your courses')).toHaveCount(0);
    const results = shell.section('How learning is going');
    await expect(results.getByRole('listitem')).toHaveCount(HOME_COURSES);
    await results.getByRole('link', { name: /^Data privacy/ }).click();
    await expect(shell.heading('Data privacy')).toBeVisible();
  });

  test('the account menu shows the person and their roles', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('it-admin');
    await shell.openShell();
    await shell.accountButton('Asha Rao').click();
    const menu = page.getByRole('menu');
    await expect(page.getByText('asha.rao@example.org')).toBeVisible();
    await expect(menu).toContainText('Roles: Admin, Creator');
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await expectNoA11yViolations(page);
    await menu.getByRole('menuitem', { name: 'My learning' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  });

  test('each page load asks the API who is signed in exactly once', async ({
    page,
    request,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    const token = await signInAs('it-admin');
    await shell.open();
    await expect(shell.heading(HOME_HEADING)).toBeVisible();
    expect(await meCalls(request, token)).toBe(1);

    await shell.sectionButton('People').click();
    await shell.sectionCard('People', 'Members').click();
    await expect(shell.heading('Your people')).toBeVisible();
    expect(await meCalls(request, token)).toBe(2);
  });
});
