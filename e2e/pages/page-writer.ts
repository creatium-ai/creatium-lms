import type { Locator, Page } from '@playwright/test';

/** Page object for the screen a page is written on, over the page it was opened from. */
export class PageWriter {
  constructor(private readonly page: Page) {}

  get screen(): Locator {
    return this.page.getByRole('dialog', { name: 'Write a page' });
  }

  get title(): Locator {
    return this.screen.getByRole('textbox', { name: 'Title' });
  }

  get words(): Locator {
    return this.screen.getByRole('textbox', { name: 'Page' });
  }

  /** Whether the words are kept, or what is in the way of it. */
  get note(): Locator {
    // The chapters panel, a fieldset, tells of its own changes.
    return this.screen.locator('[role="status"]:not(fieldset *)');
  }

  get tools(): Locator {
    return this.screen.getByRole('toolbar', { name: 'Text tools' });
  }

  button(name: string): Locator {
    return this.screen.getByRole('button', { name, exact: true });
  }

  async done(): Promise<void> {
    await this.button('Done').click();
  }
}
