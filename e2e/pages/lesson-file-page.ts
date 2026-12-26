import { expect, type Locator, type Page } from '@playwright/test';

/** Page object for the part of a dialog where the file of a lesson is chosen and sent. */
export class LessonFilePage {
  constructor(private readonly page: Page) {}

  get dialog(): Locator {
    return this.page.getByRole('dialog');
  }

  /** Opens the picker as a person does. */
  async choose(path: string, button = 'Choose a file'): Promise<void> {
    await expect(async () => {
      const picker = this.page.waitForEvent('filechooser', { timeout: 1000 });
      await this.button(button).click();
      await (await picker).setFiles(path);
    }).toPass();
  }

  button(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  field(name: string): Locator {
    return this.dialog.getByRole('textbox', { name });
  }

  get bar(): Locator {
    return this.dialog.getByRole('progressbar');
  }

  /** What is said about a file that was not taken. */
  refused(fileName: string): Locator {
    return this.dialog.getByRole('heading', { name: `${fileName} was not added`, exact: true });
  }

  /** The question before a file on its way is given up. */
  get question(): Locator {
    return this.page.getByRole('alertdialog');
  }
}
