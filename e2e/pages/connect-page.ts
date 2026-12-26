import { type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const CONNECT_PATH = '/admin/connect';

/** The card that connects an assistant, the groups of tools under it, and the way there. */
export class ConnectPage {
  readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  card(name: string): Locator {
    return this.shell.main.getByRole('region', { name, exact: true });
  }

  /** The item in the menu of the person's picture, whichever assistants it names. */
  get way(): Locator {
    return this.page.getByRole('menuitem', { name: /^Connect/ });
  }

  /** Every item of that menu, opened from the picture of `person`. */
  async menuOf(person: string): Promise<Locator> {
    await this.shell.accountButton(person).click();
    return this.page.getByRole('menuitem');
  }

  /** The numbered steps on the page. */
  get steps(): Locator {
    return this.shell.main.locator('ol > li');
  }

  /** The button that opens a group's list, such as "5 tools". */
  group(name: string): Locator {
    return this.shell.main.getByRole('button', { name: new RegExp(`^\\d+ tools? ${name}$`) });
  }

  toolsOf(group: string): Locator {
    return this.shell.main.getByRole('list', { name: group, exact: true }).getByRole('listitem');
  }
}
