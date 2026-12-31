import { expect, type Locator, type Page } from '@playwright/test';
import { LearnerModulesPage as LearnerModules } from '../../pages/learner-modules-page';
import { ModulesPage } from '../../pages/modules-page';
import { PackageUploadPage } from '../../pages/package-upload-page';
import { SITE, toPreview } from './courses';
import { courseOn, openFromMyCourses, showFinished, upToDateAfter } from './lessons';
import { inLesson, zipOf, type Standard } from './packages';
import { bothSizes, picture } from './pictures';

export const SAFETY = 'Safety week';
const FIRST = 'The basics';
const SECOND = 'Practice';
const PAGE = 'The rules';
const VIDEO = 'The tour';
const PACKAGES = { scorm: 'Ladders in SCORM', cmi5: 'Ladders in cmi5' } as const;
const SAVED_WITHIN = { timeout: 60_000 };

async function addVideo(page: Page): Promise<void> {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await courses.startItem(FIRST, 'Video');
  await courses.dialogField('Link').fill(`${SITE}/tour.webm`);
  await courses.dialogField('Name').fill(VIDEO);
  await courses.dialogField('Minutes').fill('0');
  await courses.dialogField('Seconds').fill('20');
  await courses.dialogButton('Change').click();
  await courses.dialogField('Done when they have watched').fill('50');
  await courses.dialogButton('Add video').click();
  await courses.dialogButton('Done').click();
}

/** Uploads a package as the last item of the second module and gives it a name of its own. */
async function addPackage(page: Page, standard: Standard): Promise<void> {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const upload = new PackageUploadPage(page, 'dialog');
  await modules.startPackage(SECOND);
  await upload.choose(zipOf(standard));
  await expect(upload.done).toBeVisible({ timeout: 120_000 });
  await picture(page, `safety-${standard}-added`);
  await courses.dialogButton('Done').click();
  const last = modules.moduleRow(2).locator('[data-item]').last();
  await modules.choose(last.getByRole('button', { name: /^Actions for/ }), 'Change');
  await courses.dialogField('Title').fill(PACKAGES[standard]);
  await courses.dialogButton('Save').click();
  await expect(modules.item(PACKAGES[standard])).toBeVisible();
}

/** A page and a video in one module, a SCORM and a cmi5 package in the other. */
export async function makeSafetyCourse(page: Page): Promise<void> {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await courses.startCourse(SAFETY);
  await courses.addPage(`${SITE}/price-talk.html`, 'Module 1', PAGE);
  await modules.name(1).fill(FIRST);
  await addVideo(page);
  await courses.button('New module').click();
  await modules.name(2).fill(SECOND);
  await addPackage(page, 'scorm');
  await addPackage(page, 'cmi5');
  await bothSizes(page, 'safety-content');
  await toPreview(page);
  await bothSizes(page, 'safety-preview');
  await courses.button('Publish').click();
  await expect(courses.heading('Your course is live')).toBeVisible();
  await bothSizes(page, 'safety-live');
  const id = /courses\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  await modules.open(id);
  await modules.expectOutline([
    [FIRST, PAGE, VIDEO],
    [SECOND, PACKAGES.scorm, PACKAGES.cmi5],
  ]);
}

/** One learner's way through the course, on a wide window or on a phone. */
export class SafetyLearner {
  private readonly learner: LearnerModules;

  constructor(
    private readonly page: Page,
    private readonly name: string,
    private readonly isPhone: boolean,
  ) {
    this.learner = new LearnerModules(page);
  }

  private show(what: string): Promise<void> {
    const name = `${this.name}-${what}`;
    return this.isPhone ? picture(this.page, name) : bothSizes(this.page, name);
  }

  /** Opens an item from the course or from the list beside another item. */
  private async open(link: Locator, module: string, title: string): Promise<void> {
    const opener = this.learner.main.getByRole('button', { name: new RegExp(`^${module}`) });
    await expect(async () => {
      if (!(await link.isVisible())) {
        await opener.last().click({ timeout: 2_000 });
      }
      await expect(link).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await link.click();
    await expect(this.learner.heading(title)).toBeVisible();
  }

  private async goTo(module: string, title: string): Promise<void> {
    await this.learner.showItems();
    return this.open(this.learner.inOutline(title), module, title);
  }

  private done(count: number): Promise<void> {
    return expect(this.learner.outline).toContainText(`${count} of 4 done`, SAVED_WITHIN);
  }

  private progress(count: number): Promise<void> {
    const text = `${count} of 4 lessons`;
    return expect(this.learner.details).toContainText(this.isPhone ? text : `${text} done`);
  }

  async startsWithScorm(): Promise<void> {
    await openFromMyCourses(this.page, SAFETY);
    await expect(this.learner.details).toContainText('4 lessons');
    await this.show('overview');
    const title = PACKAGES.scorm;
    const prefix = this.isPhone ? '' : '(Start|Open) ';
    const link = this.learner.link(new RegExp(`^${prefix}${title}`));
    await this.open(link, SECOND, title);
    await this.learner.button('Start the lesson').click();
    await (await inLesson(this.page, 'button', 'Read on')).click();
    await inLesson(this.page, 'heading', 'Page 2 of 2');
    await this.page.waitForTimeout(3000);
    await picture(this.page, `${this.name}-half-way`, false);
  }

  /** Away from the lesson while it is still open. */
  async readsThePage(): Promise<void> {
    await this.goTo(FIRST, PAGE);
    await expect(this.page.locator('iframe')).toHaveCount(0);
    const [tab] = await Promise.all([
      this.page.context().waitForEvent('page'),
      this.learner.button(/^Open the page/).click(),
    ]);
    await expect(tab.getByRole('heading', { name: 'Price talk, the reading' })).toBeVisible();
    await tab.close();
    await this.learner.button('I have finished').click();
    await expect(this.learner.itemCompleted).toBeVisible(SAVED_WITHIN);
    await this.done(1);
  }

  async comesBackToScorm(): Promise<void> {
    await this.goTo(SECOND, PACKAGES.scorm);
    await this.learner.button('Continue the lesson').click();
    await inLesson(this.page, 'heading', 'Page 2 of 2');
    await (await inLesson(this.page, 'button', 'Finish the lesson')).click();
    await expect(this.learner.itemCompleted).toBeVisible(SAVED_WITHIN);
    await this.done(2);
  }

  async doesCmi5(): Promise<void> {
    await this.goTo(SECOND, PACKAGES.cmi5);
    await this.learner.button('Start the lesson').click();
    await (await inLesson(this.page, 'button', 'Read on')).click();
    await (await inLesson(this.page, 'button', 'Finish the lesson')).click();
    await expect(this.learner.itemCompleted).toBeVisible(SAVED_WITHIN);
    await this.done(3);
    await this.show('one-to-go');
  }

  private async inFinished(): Promise<Locator> {
    await showFinished(this.page);
    await expect(this.learner.main.locator('button[aria-pressed=true]')).toHaveText('Completed');
    return this.learner.row(SAFETY);
  }

  async isNotDoneYet(): Promise<void> {
    await expect(this.learner.completed).toHaveCount(0);
    await this.learner.open();
    await expect(courseOn(this.page, SAFETY)).toBeVisible();
    await expect(await this.inFinished()).toHaveCount(0);
  }

  async watchesTheVideo(): Promise<void> {
    await openFromMyCourses(this.page, SAFETY);
    await this.progress(3);
    await this.learner.details.getByRole('link', { name: 'Continue' }).click();
    await expect(this.learner.heading(VIDEO)).toBeVisible();
    await upToDateAfter(this.page, () => this.learner.button('Play video').click());
    await upToDateAfter(this.page, () =>
      this.learner.video.evaluate((v: HTMLVideoElement) => (v.paused ? v.play() : undefined)),
    );
    await expect(this.learner.completed).toBeVisible(SAVED_WITHIN);
    await this.done(4);
  }

  async isDone(): Promise<void> {
    await this.page.reload();
    await expect(this.learner.completed).toBeVisible();
    await this.show('last-item-done');
    await this.learner.open();
    const finished = await this.inFinished();
    await expect(courseOn(this.page, SAFETY)).toHaveCount(1);
    await finished.getByRole('link').first().click();
    await this.progress(4);
    await expect(this.learner.details).toContainText('Completed');
    await this.show('course-done');
  }
}
