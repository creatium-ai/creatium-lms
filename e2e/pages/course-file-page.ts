import type { Locator, Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const COURSE_FILE_PATH = '/admin/courses/new/from-file';

/** Page object for making a course from the file of one. */
export class CourseFilePage {
  private readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  /** From the first step of a new course, as a person gets here. */
  async openFromNewCourse(): Promise<void> {
    await this.shell.openShell('/admin/courses/new');
    await this.main.getByRole('link', { name: 'From a file' }).click();
    await this.page.waitForURL(`**${COURSE_FILE_PATH}`);
  }

  open(): Promise<void> {
    return this.shell.openShell(COURSE_FILE_PATH);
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
  async choose(path: string): Promise<void> {
    await this.main.locator('input[type="file"]').setInputFiles(path);
  }

  /** Makes the draft of a file that was chosen and is good. */
  async make(): Promise<void> {
    await this.button('Make a draft').click();
  }
}
