import { expect, type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const LIST_PATH = '/admin/courses/assign/list';

/** Page object for the list another system keeps of who is in which course. */
export class EnrolmentListPage {
  constructor(private readonly page: Page) {}

  /** From the page for a spreadsheet, as a person gets here. */
  async openFromAssign(): Promise<void> {
    await new AdminShellPage(this.page).openShell('/admin/courses/assign');
    await this.main.getByRole('link', { name: 'Use a list from another system' }).click();
    await this.page.waitForURL(`**${LIST_PATH}`);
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

  /** A file that is picked before the page reacts is not seen, so it is picked until it is. */
  async choose(lines: readonly string[], name = 'list.csv'): Promise<void> {
    const buffer = Buffer.from(['email,course,change', ...lines].join('\r\n'));
    const input = this.main.locator('input[type="file"]');
    await expect(async () => {
      await input.setInputFiles({ name, mimeType: 'text/csv', buffer }, { timeout: 5_000 });
      await expect(this.heading(`Check ${name}`)).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }

  lines(title: string): Locator {
    return this.main.getByRole('list', { name: title }).getByRole('listitem');
  }

  get counts(): Locator {
    return this.lines('What is in the file');
  }
}
