import { type Locator, type Page, type Response } from '@playwright/test';

// Must match LAYOUT_COOKIE in apps/web/app/admin/_ui/shell-model.ts.
const LAYOUT_COOKIE = 'lms_shell_layout';

/** Matched by shape: the time of day, then a first name when it is known, never an email. */
export const HOME_HEADING = /^Good (morning|afternoon|evening)(, [^\s@]+)?$/;

/** The heading of the page that leads the first admin to the setup. */
export const ADMIN_SIGN_UP = 'Set up your LMS';

/** The heading of the admin sign-in page. */
export const ADMIN_SIGN_IN = /^Welcome back$/;

/** Page object for the admin shell: its rail, settings tabs and phone drawer, by role and name. */
export class AdminShellPage {
  constructor(private readonly page: Page) {}

  open(path = '/admin'): Promise<Response | null> {
    return this.page.goto(path);
  }

  /**
   * Opens a page of the shell and waits until it reacts to input. The shell writes its layout
   * cookie once it has mounted; the cookie is cleared first, so only this page can have set it.
   */
  async openShell(path = '/admin'): Promise<void> {
    await this.page.context().clearCookies({ name: LAYOUT_COOKIE });
    await this.page.goto(path);
    await this.page.waitForFunction(
      (name) => document.cookie.split('; ').some((pair) => pair.startsWith(`${name}=`)),
      LAYOUT_COOKIE,
    );
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  heading(name: string | RegExp): Locator {
    return this.main.getByRole('heading', { level: 1, name, exact: true });
  }

  /** The shell as drawn: the phone bar and drawer, or the rail. */
  layout(kind: 'phone' | 'rail'): Locator {
    return this.page.locator(`[data-layout="${kind}"]`).first();
  }

  get menu(): Locator {
    return this.page.getByRole('navigation', { name: 'Admin', exact: true });
  }

  menuLink(name: string): Locator {
    return this.menu.getByRole('link', { name, exact: true });
  }

  /** The box the rail's menu scrolls in when the window is too low for it. */
  get menuBox(): Locator {
    return this.menu.locator('xpath=..');
  }

  /** The rail's arrow past one end of its menu, drawn only while that end hides a place. */
  railArrow(direction: 'up' | 'down'): Locator {
    return this.layout('rail').locator(`button[data-direction="${direction}"]`);
  }

  menuLabels(): Promise<string[]> {
    return this.menu.getByRole('link').allInnerTexts();
  }

  get skipLink(): Locator {
    return this.page.getByRole('link', { name: 'Skip to content' });
  }

  /** The four tabs of Settings. */
  get settingsTabs(): Locator {
    return this.page.getByRole('tablist', { name: 'Settings' });
  }

  /** A row of a Settings tab, which opens a page. Its name may be followed by how it stands. */
  settingsRow(name: string): Locator {
    return this.main.getByRole('listitem').getByRole('link', { name: new RegExp(`^${name}`) });
  }

  /** From an opened page of Settings to the tab that lists it. */
  settingsBack(tab: string): Locator {
    return this.main.getByRole('link', { name: tab, exact: true });
  }

  accountButton(name: string): Locator {
    return this.page.getByRole('button', { name });
  }

  get openMenuButton(): Locator {
    return this.page.getByRole('button', { name: 'Open menu' });
  }

  get closeMenuButton(): Locator {
    return this.page.getByRole('button', { name: 'Close menu' });
  }

  get drawer(): Locator {
    return this.page.getByRole('dialog');
  }

  get bar(): Locator {
    return this.page.getByRole('banner');
  }

  get barLogo(): Locator {
    return this.bar.getByRole('link', { name: 'Admin home' });
  }

  get drawerLogo(): Locator {
    return this.drawer.getByRole('link', { name: 'Admin home' });
  }

  get logoImage(): Locator {
    return this.page.getByRole('link', { name: 'Admin home' }).locator('img');
  }

  /** A part of Home, such as "Your courses". */
  section(name: string): Locator {
    return this.main.getByRole('region', { name });
  }
}
