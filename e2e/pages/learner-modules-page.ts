import type { Locator } from '@playwright/test';
import { PackagePage } from './package-page';

/** Page object for a course made of modules: its overview, and one item with the list beside it. */
export class LearnerModulesPage extends PackagePage {
  /** The list on an item's page. */
  get outline(): Locator {
    return this.main.getByRole('navigation', { name: 'Course progress' });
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

  /** The picture with the facts, above the modules of a course. */
  get details(): Locator {
    return this.main.getByRole('region', { name: 'Course details' });
  }
}
