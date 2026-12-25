import { expect, type Locator, type Page } from '@playwright/test';

/** The Brand page of the admin area. */
export class BrandPage {
  readonly title: Locator;
  readonly theme: Locator;
  readonly undo: Locator;
  readonly publish: Locator;
  /** What waits to be published, as a screen reader says it. */
  readonly state: Locator;
  /** The bar and its place, also while there is no bar. */
  readonly bar: Locator;

  constructor(private readonly page: Page) {
    this.title = page.getByRole('heading', { level: 1, name: 'Brand' });
    this.theme = page.getByRole('radiogroup', { name: 'Learner theme' });
    this.undo = page.getByRole('button', { name: 'Undo', exact: true });
    this.publish = page.getByRole('button', { name: 'Publish', exact: true });
    this.state = page.getByRole('status', { name: 'What is live' });
    this.bar = page.locator('[data-live-state]');
  }

  async open(): Promise<void> {
    await this.page.goto('/admin/brand');
    await expect(this.title).toBeVisible();
  }

  /** What came of Undo or Publish. */
  said(words: string): Locator {
    return this.page.getByRole('status').filter({ hasText: words });
  }

  look(name: string): Locator {
    return this.theme.getByRole('radio', { name, exact: true });
  }

  /** Where every card of the page starts, from the top of the page. */
  cardTops(): Promise<number[]> {
    return this.page
      .getByRole('main')
      .locator('section')
      .evaluateAll((cards) =>
        cards.map((card) => Math.round(card.getBoundingClientRect().top + window.scrollY)),
      );
  }

  async scrollTo(edge: 'top' | 'foot'): Promise<void> {
    await this.page.evaluate(
      (at) => window.scrollTo(0, at === 'top' ? 0 : document.documentElement.scrollHeight),
      edge,
    );
  }
}
