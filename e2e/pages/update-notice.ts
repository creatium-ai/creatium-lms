import { expect, type Locator, type Page } from '@playwright/test';

const C = {
  title: 'The LMS was updated',
  body: 'Your last step did not go through. What you typed is still on this page. Copy what you need, then reload.',
  bar: 'The LMS was updated, and a step you took did not go through. Reload this page before you go on.',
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
  /** The room between the bar and what stands under it. */
  private async roomTo(other: Locator): Promise<number> {
    const [bar, below] = await Promise.all([this.bar.boundingBox(), other.boundingBox()]);
    return below!.y - bar!.y - bar!.height;
  }

  async expectAbove(other: Locator): Promise<void> {
    await expect.poll(() => this.roomTo(other)).toBeGreaterThanOrEqual(-0.5);
  }

  /** No further away than without the bar: what moved down twice is too low. */
  async expectJustAbove(other: Locator): Promise<void> {
    await this.expectAbove(other);
    expect(await this.roomTo(other)).toBeLessThanOrEqual(24);
  }
}
