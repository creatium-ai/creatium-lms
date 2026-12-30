import type { Locator, Page, Response } from '@playwright/test';

const PATH = '/admin/settings/people-fields';

/** Settings > Fields for people: the list, and the form for one field. */
export class PeopleFieldsPage {
  constructor(private readonly page: Page) {}

  open(): Promise<Response | null> {
    return this.page.goto(PATH);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  get heading(): Locator {
    return this.main.getByRole('heading', { level: 1, name: 'Fields for people' });
  }

  get rows(): Locator {
    return this.main.getByRole('list', { name: 'Fields for people' }).getByRole('listitem');
  }

  get addButton(): Locator {
    return this.main.getByRole('button', { name: 'Add a field' });
  }

  form(name = 'Add a field'): Locator {
    return this.page.getByRole('dialog', { name });
  }

  /** What is asked before something goes for good. */
  get question(): Locator {
    return this.page.getByRole('alertdialog');
  }

  actions(name: string): Locator {
    return this.page.getByRole('button', { name: `Actions for ${name}` });
  }

  /** Chooses from the menu of a field, or of a choice in the form. */
  async choose(name: string, item: string): Promise<void> {
    await this.actions(name).click();
    await this.page.getByRole('menuitem', { name: item }).click();
  }
}
