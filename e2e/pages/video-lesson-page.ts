import { expect, type Locator, type Page } from '@playwright/test';
import { ModulesPage } from './modules-page';

/** Page object for an uploaded video as a lesson: its dialogs, and what is not finished yet. */
export class VideoLessonPage {
  readonly modules: ModulesPage;

  constructor(private readonly page: Page) {
    this.modules = new ModulesPage(page);
  }

  get dialog(): Locator {
    return this.modules.courses.dialog;
  }

  button(name: string): Locator {
    return this.modules.courses.dialogButton(name);
  }

  /** Opens the dialog for a new lesson of a module, where it asks for the file of a video. */
  async startUpload(module: string): Promise<void> {
    await this.modules.courses.startItem(module, 'Video');
    await this.button('Upload').click();
    await expect(this.button('Choose a file')).toBeVisible();
  }

  /** Link, embed code and upload: each word in its own key, and the keys as wide as the fields. */
  waysFit(): Promise<boolean> {
    return this.button('Upload').evaluate((key) => {
      const keys = key.parentElement!;
      const room = keys.parentElement!.getBoundingClientRect();
      const fits = (one: Element) => one.scrollWidth <= one.clientWidth;
      return keys.getBoundingClientRect().right <= room.right + 1 && [...keys.children].every(fits);
    });
  }

  async choose(path: string): Promise<void> {
    const picker = this.page.waitForEvent('filechooser');
    await this.button('Choose a file').click();
    await (await picker).setFiles(path);
  }

  get bar(): Locator {
    return this.dialog.getByRole('progressbar');
  }

  get done(): Locator {
    return this.dialog.getByRole('heading', { name: 'The video is in the course' });
  }

  /** All of it is sent, and it asks whether it goes into a course that is published by now. */
  get waiting(): Locator {
    return this.dialog.getByRole('heading', { name: 'The video is not in the course yet' });
  }

  async close(): Promise<void> {
    await this.button('Done').click();
    await expect(this.dialog).toHaveCount(0);
  }

  /** The uploads of this course's lessons that stopped before the end. */
  get notFinished(): Locator {
    return this.modules.courses.main.getByRole('region', { name: 'Not finished yet' });
  }

  /** What an open upload can do: "Carry on" or "Cancel upload". */
  open(entry: string, fileName: string): Locator {
    return this.notFinished.getByRole('button', { name: `${entry}: ${fileName}`, exact: true });
  }

  /** A tab that was closed keeps others from its upload until the browser has ended it. */
  async otherTabsEnded(): Promise<void> {
    // Not waitForFunction, which takes the promise of an async check for a yes.
    await expect
      .poll(() => this.page.evaluate(async () => (await navigator.locks.query()).held?.length))
      .toBe(0);
  }

  /** Answers the question that is asked now. */
  answer(name: string): Promise<void> {
    return this.page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click();
  }
}
