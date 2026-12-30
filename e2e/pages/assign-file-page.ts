import { expect, type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const ASSIGN_PATH = '/admin/courses/assign';

/** Page object for assigning courses to people from a CSV file. */
export class AssignFilePage {
  private readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  /** From the list of courses, as a person gets here. A phone has the way in a menu. */
  async openFromCourses(isMobile: boolean): Promise<void> {
    await this.shell.openShell('/admin/courses');
    if (isMobile) {
      await this.button('More for courses').click();
      await this.page.getByRole('menuitem', { name: 'Assign from a spreadsheet' }).click();
    } else {
      await this.button('Assign from a spreadsheet').click();
    }
    await this.page.waitForURL(`**${ASSIGN_PATH}`);
  }

  open(): Promise<void> {
    return this.shell.openShell(ASSIGN_PATH);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  heading(name: string | RegExp): Locator {
    return this.main.getByRole('heading', { name });
  }

  button(name: string | RegExp): Locator {
    return this.main.getByRole('button', { name });
  }

  /**
   * The file a person would pick in the browser's own window. The page starts to react a moment after
   * the shell around it, and a file that is picked before that is not seen. One that is refused leads
   * back to where files are chosen, with an alert.
   */
  async choose(lines: readonly string[], name = 'assign.csv'): Promise<void> {
    const buffer = Buffer.from(['email,course,due date,access ends', ...lines].join('\r\n'));
    const input = this.main.locator('input[type="file"]');
    await expect(async () => {
      await input.setInputFiles({ name, mimeType: 'text/csv', buffer }, { timeout: 5_000 });
      const isSeen = async (): Promise<boolean> =>
        (await this.heading('Choose your file').count()) === 0 ||
        (await this.main.getByRole('alert').count()) > 0;
      await expect.poll(isSeen, { timeout: 1_000 }).toBe(true);
    }).toPass();
  }

  lines(title: string): Locator {
    return this.main.getByRole('list', { name: title }).getByRole('listitem');
  }

  get counts(): Locator {
    return this.lines('What is in the file');
  }
}
