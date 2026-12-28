import { expect, type Locator, type Page } from '@playwright/test';

/** The Brand page of the admin area. */
export class BrandPage {
  readonly title: Locator;
  readonly theme: Locator;
  readonly undo: Locator;
  readonly publish: Locator;
  /** What waits to be published, as a screen reader says it. */
  readonly state: Locator;
  /** The sticky title and publishing actions. */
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

  /** The sample picture of a look, and all that belongs to it. */
  tile(name: string): Locator {
    return this.theme.locator('label', {
      has: this.page.getByRole('radio', { name, exact: true }),
    });
  }

  /** Where every card of the page starts, from the top of the page. Keep fractions until after comparing gaps. */
  cardTops(): Promise<number[]> {
    return this.page
      .getByRole('main')
      .locator('section')
      .evaluateAll((cards) =>
        cards.map((card) => card.getBoundingClientRect().top + window.scrollY),
      );
  }

  /** The space from the header to the first card, and from that to the next. */
  async gaps(): Promise<[number, number]> {
    const cards = this.page.getByRole('main').locator('section');
    const [bar, one, two] = await Promise.all(
      [this.bar, cards.nth(0), cards.nth(1)].map((part) => part.boundingBox()),
    );
    const between = (upper: typeof bar, lower: typeof bar) =>
      Math.round((lower?.y ?? 0) - (upper?.y ?? 0) - (upper?.height ?? 0));
    return [between(bar, one), between(one, two)];
  }

  async scrollTo(edge: 'top' | 'foot'): Promise<void> {
    await this.page.evaluate(
      (at) => window.scrollTo(0, at === 'top' ? 0 : document.documentElement.scrollHeight),
      edge,
    );
  }
}
