import { expect, type Locator, type Page } from '@playwright/test';

/** The dialog that leads to a person's own assistant, and the link on a course that opens it. */
export class ConnectAssistantDialog {
  constructor(private readonly page: Page) {}

  /** The way to it, whichever assistants it names. */
  get way(): Locator {
    return this.page.getByRole('main').getByRole('button', { name: /^Edit with/ });
  }

  get dialog(): Locator {
    return this.page.getByRole('dialog', { name: /^Edit with/ });
  }

  get steps(): Locator {
    return this.dialog.getByRole('listitem');
  }

  button(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  async open(): Promise<void> {
    await this.way.click();
    await expect(this.dialog).toBeVisible();
  }

  /** How far the middle of each number is from the middle of the first line of its title. */
  numbersOffLine(): Promise<number[]> {
    return this.steps.evaluateAll((steps) =>
      steps.map((step) => {
        const title = step.querySelector('strong');
        const words = document.createRange();
        words.selectNodeContents(title as HTMLElement);
        const line = words.getClientRects()[0] as DOMRect;
        const circle = (step.firstElementChild as Element).getBoundingClientRect();
        return Math.abs(circle.top + circle.height / 2 - (line.top + line.height / 2));
      }),
    );
  }
}
