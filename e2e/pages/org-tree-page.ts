import { type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const ORG_TREE_PATH = '/admin/organisation';
type DialogRole = 'dialog' | 'alertdialog';

/** Page object for the Teams section: the list of teams, the page of the chosen one, and its dialogs. */
export class OrgTreePage {
  constructor(private readonly page: Page) {}

  /** Opens the section, on one unit when given, and waits until it reacts to input. */
  open(unit?: string): Promise<void> {
    const query = unit === undefined ? '' : `?unit=${unit}`;
    return new AdminShellPage(this.page).openShell(`${ORG_TREE_PATH}${query}`);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  // The tree

  get tree(): Locator {
    return this.main.getByRole('tree', { name: 'All teams' });
  }

  get rows(): Locator {
    return this.tree.getByRole('treeitem');
  }

  /** A unit's row, by its whole name. */
  row(name: string): Locator {
    return this.tree.getByRole('treeitem', { name: new RegExp(`^${name} (division|team), `) });
  }

  /** A row that is not a unit: more to load, or a group that could not be loaded. */
  otherRow(name: string | RegExp): Locator {
    return this.tree.getByRole('treeitem', { name });
  }

  /** What a mouse or a thumb opens a unit with. Screen readers and keys use the row itself. */
  toggle(name: string): Locator {
    return this.row(name).locator('[aria-hidden="true"]').first();
  }

  get search(): Locator {
    return this.main.getByRole('searchbox', { name: 'Search teams' });
  }

  get results(): Locator {
    return this.main.getByRole('list', { name: 'Teams found' });
  }

  result(name: string): Locator {
    return this.results.getByRole('button', { name });
  }

  // The chosen unit

  card(name: string): Locator {
    return this.main.getByRole('region', { name, exact: true });
  }

  get people(): Locator {
    return this.main.getByRole('list', { name: 'People in this team' }).getByRole('listitem');
  }

  get peopleList(): Locator {
    return this.main.getByRole('list', { name: 'People in this team' });
  }

  get peopleSearch(): Locator {
    return this.main.getByRole('searchbox', { name: 'Search people in this team' });
  }

  get addPeople(): Locator {
    return this.button('Add people');
  }

  /** Opens the dialog that adds people, finds one by part of their name and chooses them. */
  async pickPerson(text: string, name: string): Promise<void> {
    await this.addPeople.click();
    await this.dialog()
      .getByRole('button', { name: /^Person/ })
      .click();
    await this.page.getByRole('combobox', { name: 'Find a person' }).fill(text);
    await this.page.getByRole('option', { name: new RegExp(name) }).click();
  }

  /** The menu at the end of every row that has one, or of the row of the person named. */
  personMenu(name?: string): Locator {
    return this.main.getByRole('button', {
      name: name === undefined ? /^Options for / : `Options for ${name}`,
    });
  }

  /** Opens a person's menu and asks to remove them; the question follows. */
  async askRemove(name: string): Promise<void> {
    await this.personMenu(name).click();
    await this.entry('Remove from team').click();
  }

  /** The line that says who manages the team. Its arrow opens each of them. */
  get managersLine(): Locator {
    return this.main.getByRole('button', { name: /^Managers/ });
  }

  get toRoles(): Locator {
    return this.main.getByRole('link', { name: 'Change managers on the Roles page' });
  }

  get managers(): Locator {
    return this.main.getByRole('list', { name: 'Managers of this team' }).getByRole('listitem');
  }

  /** The line over the teams inside. A few are open under it, and its arrow opens many. */
  get teamsInsideLine(): Locator {
    return this.main.getByRole('button', { name: /^Teams inside/ });
  }

  get teamsInside(): Locator {
    return this.main.getByRole('list', { name: 'Teams inside' }).getByRole('link');
  }

  teamInside(name: string): Locator {
    return this.main
      .getByRole('list', { name: 'Teams inside' })
      .getByRole('link', { name, exact: true });
  }

  button(name: string): Locator {
    return this.main.getByRole('button', { name, exact: true });
  }

  /** The menu of what is seldom done with the team: Add a team inside, Rename, Move and Delete. */
  get more(): Locator {
    return this.main.getByRole('button', { name: /^More for / });
  }

  /** One change of that menu, while it is open. */
  entry(name: string): Locator {
    return this.page.getByRole('menuitem', { name, exact: true });
  }

  /** Opens the menu and chooses a change from it. */
  async choose(name: string): Promise<void> {
    await this.more.click();
    await this.entry(name).click();
  }

  get back(): Locator {
    return this.button('Back to teams');
  }

  // Dialogs

  dialog(role: DialogRole = 'dialog'): Locator {
    return this.page.getByRole(role);
  }

  dialogButton(name: string, role: DialogRole = 'dialog'): Locator {
    return this.dialog(role).getByRole('button', { name, exact: true });
  }

  get nameField(): Locator {
    return this.dialog().getByRole('textbox', { name: 'Name' });
  }

  place(name: string | RegExp): Locator {
    return this.dialog().getByRole('radio', { name });
  }

  get placeSearch(): Locator {
    return this.dialog().getByRole('searchbox', { name: 'Search for the new place' });
  }

  /** Found by its attributes: the page of a unit hides the tree, which roles do not see through. */
  get chosen(): Locator {
    return this.page.locator('[role="treeitem"][aria-selected="true"]');
  }

  /** What a screen reader is told without moving. */
  said(text: string | RegExp): Locator {
    return this.page.getByRole('status').filter({ hasText: text });
  }
}
