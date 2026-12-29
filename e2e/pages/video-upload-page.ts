import { expect, type Locator, type Page } from '@playwright/test';
import { CoursesPage, COURSES_PATH } from './courses-page';
import { LIBRARY_PATH } from './library-page';

/** Page object for the page that uploads a course's video. */
export class VideoUploadPage {
  readonly courses: CoursesPage;

  constructor(private readonly page: Page) {
    this.courses = new CoursesPage(page);
  }

  open(courseId: string): Promise<void> {
    return this.courses.open(`${COURSES_PATH}/${courseId}/video`);
  }

  /** Names a video that is assigned on its own, from the library, and goes on to its upload. */
  async startWith(name: string): Promise<void> {
    await this.courses.open(LIBRARY_PATH);
    await this.button('Add to library').click();
    await this.page.getByRole('button', { name: 'Upload a video', exact: true }).click();
    await this.courses.field('Course name').fill(name);
    await this.button('Next: choose the file').click();
  }

  /** Opens the picker as a person does. Until the page reacts to input the button does nothing. */
  async choose(path: string): Promise<void> {
    await expect(async () => {
      const picker = this.page.waitForEvent('filechooser', { timeout: 1000 });
      await this.button('Choose a file').click();
      await (await picker).setFiles(path);
    }).toPass();
  }

  /** Goes on with an open upload, which asks for its file again. */
  carryOn(fileName: string): Locator {
    return this.openUploads.getByRole('button', { name: `Carry on: ${fileName}`, exact: true });
  }

  async goOn(fileName: string, path: string): Promise<void> {
    const picker = this.page.waitForEvent('filechooser');
    await this.carryOn(fileName).click();
    await (await picker).setFiles(path);
  }

  get bar(): Locator {
    return this.page.getByRole('progressbar');
  }

  /** What a sighted person reads, not the copy kept for screen readers. */
  text(words: string | RegExp): Locator {
    return this.courses.main.getByText(words).and(this.page.locator(':not([role="status"])'));
  }

  get said(): Locator {
    return this.courses.main.getByRole('status');
  }

  get done(): Locator {
    return this.courses.main.getByRole('heading', { name: 'The video is in the course' });
  }

  /** All is sent, and the page asks whether it goes live. */
  get waiting(): Locator {
    return this.courses.main.getByRole('heading', { name: 'The video is not in the course yet' });
  }

  get openUploads(): Locator {
    return this.courses.main.getByRole('region', { name: 'Not finished yet' });
  }

  button(name: string): Locator {
    return this.courses.button(name);
  }

  get question(): Locator {
    return this.page.getByRole('alertdialog').or(this.page.getByRole('dialog'));
  }
}
