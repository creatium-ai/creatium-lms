import type { Locator, Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const SPREADSHEET_PATH = '/admin/courses/new/from-spreadsheet';

/** Page object for making many courses from a CSV file. */
export class CourseSpreadsheetPage {
  private readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  /** From the first step of a new course, as a person gets here. */
  async openFromNewCourse(): Promise<void> {
    await this.shell.openShell('/admin/courses/new');
    await this.main.getByRole('link', { name: 'From a spreadsheet' }).click();
    await this.page.waitForURL(`**${SPREADSHEET_PATH}`);
  }

  open(): Promise<void> {
    return this.shell.openShell(SPREADSHEET_PATH);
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

  /** The file a person would pick in the browser's own window. */
  async choose(text: string, name = 'courses.csv'): Promise<void> {
    await this.main
      .locator('input[type="file"]')
      .setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  }

  lines(title: string): Locator {
    return this.main.getByRole('list', { name: title }).getByRole('listitem');
  }

  get counts(): Locator {
    return this.lines('What is in the file');
  }
}
