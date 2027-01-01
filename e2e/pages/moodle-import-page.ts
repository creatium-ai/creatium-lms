import type { Locator, Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

/** Page object for making a course from the backup of one in Moodle. */
export class MoodleImportPage {
  constructor(private readonly page: Page) {}

  /** From the first step of a new course, as a person gets here. */
  async openFromNewCourse(): Promise<void> {
    await new AdminShellPage(this.page).openShell('/admin/courses/new');
    await this.main.getByRole('link', { name: 'From Moodle' }).click();
    await this.page.waitForURL('**/admin/courses/new/from-moodle');
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  heading(name: string | RegExp): Locator {
    return this.main.getByRole('heading', { name });
  }

  /** The file a person would pick in the browser's own window. */
  async choose(name: string, bytes: Buffer): Promise<void> {
    const file = { name, mimeType: 'application/octet-stream', buffer: bytes };
    await this.main.locator('input[type="file"]').setInputFiles(file);
  }
}
