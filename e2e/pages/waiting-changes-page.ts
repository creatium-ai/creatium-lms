import { expect, type Locator, type Page } from '@playwright/test';

/** What assistants asked for in a course: the card on its page, and the dialog of one change. */
export class WaitingChangesPage {
  constructor(private readonly page: Page) {}

  get card(): Locator {
    return this.page.getByRole('main').getByRole('region', { name: /(is|are) waiting$/ });
  }

  get rows(): Locator {
    return this.card.getByRole('listitem');
  }

  get said(): Locator {
    return this.page
      .getByRole('main')
      .getByRole('status')
      .filter({ hasText: /change/ });
  }

  get dialog(): Locator {
    return this.page.getByRole('dialog', { name: /wants to/ });
  }

  button(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  /** The old or the new side of one thing the change is about. */
  side(fact: string, which: 'Now' | 'With this change'): Locator {
    const one = this.dialog.locator('section', {
      has: this.page.getByRole('heading', { name: fact, exact: true }),
    });
    return one.locator('dl > div', { has: this.page.getByText(which, { exact: true }) });
  }

  /** Opens the change that is described so. */
  async see(what: string): Promise<void> {
    const row = this.rows.filter({ hasText: what });
    await row.getByRole('button', { name: 'See what changed' }).click();
    await expect(this.dialog).toBeVisible();
  }
}
