import { type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const LIBRARY_PATH = '/admin/courses/library';

/** Page object for the library: the list, and the popup that adds to it. */
export class LibraryPage {
  private readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  /** Opens an address and waits until the page reacts to input. */
  open(path = LIBRARY_PATH): Promise<void> {
    return this.shell.openShell(path);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  get heading(): Locator {
    return this.main.getByRole('heading', { level: 1, name: 'Library' });
  }

  get search(): Locator {
    return this.main.getByRole('searchbox', { name: 'Search the library' });
  }

  get type(): Locator {
    return this.main.getByRole('group', { name: 'Type' });
  }

  get cards(): Locator {
    return this.main.getByRole('list', { name: 'Library' }).getByRole('listitem');
  }

  /** The menu of an item, by the item's title. */
  itemMenu(title: string): Locator {
    return this.button(`Actions for ${title}`);
  }

  async chooseAction(title: string, action: string): Promise<void> {
    await this.itemMenu(title).click();
    await this.page.getByRole('menuitem', { name: action, exact: true }).click();
  }

  /** The form that changes an item. */
  get editDialog(): Locator {
    return this.page.getByRole('dialog', { name: /^Edit / });
  }

  /** The question before an item is archived. */
  get question(): Locator {
    return this.page.getByRole('alertdialog');
  }

  /** Chooses between what is offered and what was archived. */
  async show(name: 'Available' | 'Archived'): Promise<void> {
    await this.main.getByRole('combobox', { name: 'Show' }).click();
    await this.page.getByRole('option', { name, exact: true }).click();
  }

  button(name: string): Locator {
    return this.main.getByRole('button', { name, exact: true });
  }

  get dialog(): Locator {
    return this.page.getByRole('dialog', { name: /^Add a / });
  }

  /** The popup that asks what to add. */
  get chooser(): Locator {
    return this.page.getByRole('dialog', { name: 'What do you want to add?' });
  }

  choice(name: string): Locator {
    return this.chooser.getByRole('button', { name, exact: true });
  }

  /** Opens the form for an item of that type. */
  async startItem(kind = 'Web page'): Promise<void> {
    await this.button('Add to library').click();
    await this.choice(kind).click();
  }

  dialogButton(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  field(name: string): Locator {
    return this.dialog.getByRole('textbox', { name });
  }

  async chooseType(name: string): Promise<void> {
    await this.type.getByRole('button', { name, exact: true }).click();
  }
}
