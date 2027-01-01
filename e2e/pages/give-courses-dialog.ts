import type { Locator, Page } from '@playwright/test';

/** The window that gives several courses to several people. */
export class GiveCoursesDialog {
  constructor(private readonly page: Page) {}

  get self(): Locator {
    return this.page.getByRole('dialog', { name: /^Give courses to / });
  }

  button(name: string): Locator {
    return this.self.getByRole('button', { name, exact: true });
  }

  /** Finds each course by name and ticks it. */
  async choose(...titles: string[]): Promise<void> {
    for (const title of titles) {
      await this.self.getByRole('searchbox', { name: 'Search courses by name' }).fill(title);
      await this.self.getByRole('checkbox', { name: title, exact: true }).check();
    }
  }

  async dueOn(day: string): Promise<void> {
    await this.self.getByRole('checkbox', { name: 'Set a due date' }).check();
    await this.self.getByLabel('Due date', { exact: true }).fill(day);
  }

  /** Who has the one course already gets the new date too. */
  get move(): Locator {
    return this.self.getByRole('checkbox', { name: /^Give the new date to / });
  }

  async count(): Promise<void> {
    await this.button('Continue').click();
  }

  async give(): Promise<void> {
    await this.button('Give courses').click();
  }
}
