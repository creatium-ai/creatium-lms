import type { Locator, Page } from '@playwright/test';

const C = {
  title: 'The LMS was updated',
  body: 'What you just did was not saved. What you typed is still on this page. Copy what you need, then reload.',
  bar: 'The LMS was updated, and your last step was not saved. Reload this page before you go on.',
};

/** What a page from before an update says: a question first, and a bar once that is closed. */
export class UpdateNotice {
  constructor(private readonly page: Page) {}

  get question(): Locator {
    return this.page.getByRole('dialog', { name: C.title });
  }

  get words(): Locator {
    return this.question.getByText(C.body);
  }

  get bar(): Locator {
    return this.page.locator('[data-shown]', { hasText: C.bar });
  }

  /** The bar's own, which is in sight while a dialog is open too. */
  get reload(): Locator {
    return this.bar.locator('button', { hasText: 'Reload' });
  }

  async close(): Promise<void> {
    await this.question.getByRole('button', { name: 'Close' }).last().click();
  }
}
