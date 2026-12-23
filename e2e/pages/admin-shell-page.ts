import { type Locator, type Page, type Response } from '@playwright/test';

// Must match LAYOUT_COOKIE in apps/web/app/admin/_ui/shell-model.ts.
const LAYOUT_COOKIE = 'lms_shell_layout';

/** Matched by shape: the time of day, then a first name when it is known, never an email. */
export const HOME_HEADING = /^Good (morning|afternoon|evening)(, [^\s@]+)?$/;

/** The admin's sign-in page. A phone has a shorter heading; sign-up keeps the first one. */
export const ADMIN_SIGN_IN = /^(Run interactive learning that sticks|Sign in to keep learning)$/;

/** Page object for the admin shell: its rail, settings tabs and phone drawer, by role and name. */
/** The places in the menu that hold pages of their own. */
type SectionName = 'People' | 'Settings';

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
    return this.page.getByRole('navigation', { name: 'Admin' });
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

  /** Every place in the menu, by order: links, and the buttons that open a section. */
  get menuPlaces(): Locator {
    return this.menu.locator('li:not(li li) > :is(a, button)');
  }

  menuPlace(name: string): Locator {
    return this.menuPlaces.filter({ hasText: name });
  }

  menuLabels(): Promise<string[]> {
    return this.menuPlaces.allInnerTexts();
  }

  get skipLink(): Locator {
    return this.page.getByRole('link', { name: 'Skip to content' });
  }

  /** Opens a section's panel beside the rail, or its list of pages in the phone's menu. */
  sectionButton(name: SectionName): Locator {
    return this.menu.getByRole('button', { name, exact: true });
  }

  /** The panel beside the rail: a card for each page of the section the person may open. */
  sectionPanel(name: SectionName): Locator {
    return this.page.getByRole('region', { name, exact: true });
  }

  sectionCard(section: SectionName, page: string): Locator {
    return this.sectionPanel(section).getByRole('link').filter({ hasText: page });
  }

  /** Above a settings page's heading: that it is a part of Settings, and which. */
  settingsPlace(name: string): Locator {
    return this.main.getByText(`Settings · ${name}`, { exact: true });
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
