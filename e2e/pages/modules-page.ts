import { expect, type Locator, type Page } from '@playwright/test';
import { CoursesPage, COURSES_PATH } from './courses-page';

/** On a phone, the library's step is left by the cross of the dialog alone. */
const CROSS_ALONE_BELOW = 560;

/** Page object for the modules of a course and their items, in New course and on their own page. */
export class ModulesPage {
  readonly courses: CoursesPage;

  constructor(private readonly page: Page) {
    this.courses = new CoursesPage(page);
  }

  open(courseId: string): Promise<void> {
    return this.courses.open(`${COURSES_PATH}/${courseId}/content`);
  }

  /** The field with a module's name. Its number starts at 1. */
  name(place: number): Locator {
    return this.courses.main.getByRole('textbox', {
      name: `Name of module ${place}`,
      exact: true,
    });
  }

  moduleRow(place: number): Locator {
    return this.courses.main.locator('[data-module]').nth(place - 1);
  }

  /** One item, as a row of its module. */
  item(title: string): Locator {
    return this.courses.main.locator('[data-item]').filter({ has: this.itemMenu(title) });
  }

  itemMenu(title: string): Locator {
    return this.page.getByRole('button', { name: `Actions for ${title}`, exact: true });
  }

  moduleMenu(place: number, title?: string): Locator {
    return this.courses.button(`Actions for module ${place}${title ? `, ${title}` : ''}`);
  }

  /** Each module with its items, in the order they are in. */
  async expectOutline(outline: readonly (readonly [string, ...string[]])[]): Promise<void> {
    await expect(this.courses.main.locator('[data-module]')).toHaveCount(outline.length);
    for (const [at, [title, ...items]] of outline.entries()) {
      await expect(this.name(at + 1)).toHaveValue(title);
      const menus = this.moduleRow(at + 1)
        .locator('[data-item]')
        .getByRole('button');
      await expect(menus).toHaveCount(items.length);
      for (const [index, item] of items.entries()) {
        await expect(menus.nth(index)).toHaveAccessibleName(`Actions for ${item}`);
      }
    }
  }

  async choose(menu: Locator, entry: string): Promise<void> {
    await menu.click();
    await this.page.getByRole('menuitem', { name: entry, exact: true }).click();
  }

  addItemTo(module: string): Locator {
    return this.courses.addItemTo(module);
  }

  /** Opens the dialog where a package for a module is chosen. */
  async startPackage(module: string): Promise<void> {
    await this.courses.startItem(module, 'SCORM, cmi5 or H5P');
  }

  /** Adds an item of the library to a module, and closes the dialog. */
  async addFromLibrary(title: string, module = 'Module 1'): Promise<void> {
    const { dialog } = this.courses;
    await this.courses.startItem(module, 'From the library');
    await dialog.getByRole('searchbox', { name: 'Search the library' }).fill(title);
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await this.courses.libraryItem(title).click();
    await this.courses.dialogButton('Add lesson').click();
    await expect(dialog.getByText(`${title} added to ${module}.`)).toBeVisible();
    await this.leaveLibrary('Done').click();
  }

  /** What closes the dialog at the library's step: "Done" once something was added. */
  leaveLibrary(name: 'Cancel' | 'Done'): Locator {
    const width = this.page.viewportSize()?.width ?? 0;
    return this.courses.dialogButton(width < CROSS_ALONE_BELOW ? 'Close' : name);
  }

  /** The six dots a module or an item is dragged by, on a wide page. */
  grip(row: Locator, of: 'module' | 'item'): Locator {
    return row.locator(`[data-of="${of}"]`);
  }

  /** Saves what was changed in a draft and goes on to its last step. */
  get next(): Locator {
    return this.courses.button('Next: review');
  }
}
