import { expect, type Locator } from '@playwright/test';
import { PackagePage } from './package-page';

/** Page object for a course made of modules: its overview, and one item with the list beside it. */
export class LearnerModulesPage extends PackagePage {
  /** The list on an item's page. */
  get outline(): Locator {
    return this.main.getByRole('navigation', { name: 'Course progress' });
  }

  /** Opens the list where it starts closed under its heading: on a phone. */
  async showItems(): Promise<void> {
    await this.outline.getByRole('heading', { name: 'Course progress' }).waitFor();
    const all = this.outline.getByRole('button', { name: 'All items' });
    if ((await all.isVisible()) && (await all.getAttribute('aria-expanded')) === 'false') {
      await all.click();
    }
  }

  get current(): Locator {
    return this.outline.locator('[aria-current="true"]');
  }

  inOutline(title: string): Locator {
    return this.outline.getByRole('link', { name: new RegExp(`^${title}`) });
  }

  module(title: string): Locator {
    return this.outline.getByRole('button', { name: new RegExp(`^${title}`) });
  }

  get next(): Locator {
    return this.main.getByRole('link', { name: /^Next item/ });
  }

  get previous(): Locator {
    return this.main.getByRole('link', { name: /^Previous item/ });
  }

  get itemCompleted(): Locator {
    return this.main.getByRole('status').filter({ hasText: 'Item completed' });
  }

  /** Opens a module on the page of the course, where each starts closed. */
  async openModule(title: string): Promise<void> {
    const module = this.main.getByRole('button', { name: new RegExp(`^${title}`) });
    await module.click();
    await expect(module).toHaveAttribute('aria-expanded', 'true');
  }

  /** What the learner can do after the course. */
  get outcomes(): Locator {
    return this.main.getByRole('region', { name: 'After this course you can' });
  }

  /** Shows all of them where the first three stand for the rest: on a phone. */
  async showOutcomes(): Promise<void> {
    await this.outcomes.waitFor();
    const all = this.outcomes.getByRole('button', { name: 'Show all' });
    if (await all.isVisible()) {
      await expect(this.outcomes.getByRole('listitem')).toHaveCount(3);
      await all.click();
    }
  }

  /** The picture with the facts, above the modules of a course. */
  get details(): Locator {
    return this.main.getByRole('region', { name: 'Course details' });
  }
}
