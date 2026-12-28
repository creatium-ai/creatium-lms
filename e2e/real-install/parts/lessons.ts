import { expect, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { inLesson } from './packages';
import { playing } from './pictures';

export const SCORM = 'Ladders, SCORM';
export const CMI5 = 'Ladders, cmi5';

/** A new install has the Atlas theme, so these are its words. */
export const coursesHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 1, name: 'Courses', exact: true });

/** Only the courses they have finished. */
export const showFinished = (page: Page): Promise<void> =>
  page.getByRole('main').getByRole('button', { name: 'Completed', exact: true }).click();

/** One course on My courses: the active one at the top, or a line of the list. */
export const courseOn = (page: Page, title: string): Locator =>
  page.locator('[data-course]').filter({ hasText: title });

export async function openFromMyCourses(page: Page, title: string): Promise<void> {
  await page.goto('/courses');
  await expect(courseOn(page, title)).toBeVisible();
  await courseOn(page, title).getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

/** Away with the lesson still open, as people do. */
export async function leaveByMenu(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Courses' })
    .click();
  await expect(coursesHeading(page)).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
}

export async function readHalf(page: Page, title: string, name: string): Promise<void> {
  await openFromMyCourses(page, title);
  await page.getByRole('button', { name: 'Start the course' }).click();
  await (await inLesson(page, 'button', 'Read on')).click();
  await inLesson(page, 'heading', 'Page 2 of 2');
  // Long enough for the lesson to be drawn, and for some time to be spent in it.
  await page.waitForTimeout(3000);
  await playing(page, `${name}-playing`);
}

export async function carryOnAndFinish(
  page: Page,
  title: string,
  finish = finishBy,
): Promise<void> {
  await openFromMyCourses(page, title);
  await page.getByRole('button', { name: 'Continue the course' }).click();
  await inLesson(page, 'heading', 'Page 2 of 2');
  const last = await inLesson(page, 'button', 'Finish the lesson');
  await finish(page, () => last.click());
}

/**
 * Does what changes how far the learner is, and waits until the page is up to date: it then asks
 * the server for itself again. A reload before the answer and that request cut each other off.
 */
export async function upToDateAfter(page: Page, act: () => Promise<unknown>): Promise<void> {
  const isForItself = (request: Request): boolean => {
    const { rsc, 'next-router-prefetch': early } = request.headers();
    const { pathname } = new URL(request.url());
    return rsc === '1' && early === undefined && pathname === new URL(page.url()).pathname;
  };
  const asked = page.waitForRequest(isForItself, { timeout: 60_000 });
  const [request] = await Promise.all([asked, act()]);
  await (await request.response())?.finished();
}

/** Takes the last step, then looks at the page as it is, and once more from the server. */
export async function finishBy(page: Page, lastStep: () => Promise<void>): Promise<void> {
  await upToDateAfter(page, lastStep);
  await expect(page.getByText('Course completed')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Course completed')).toBeVisible();
}

const savesCompleted = (response: Response): boolean => {
  const request = response.request();
  return (
    request.method() === 'POST' &&
    new URL(request.url()).pathname.endsWith('/statements') &&
    (request.postData() ?? '').includes('/verbs/completed')
  );
};

/**
 * Finishes a cmi5 lesson, which tells the course page nothing, and leaves the page alone: it has
 * to show by itself, and soon, what the lesson saved. Prints how long that took.
 */
export async function finishUntouched(page: Page, lastStep: () => Promise<void>): Promise<void> {
  // Coming back to the page makes it look at once, which would prove nothing.
  await page.evaluate(() => {
    const cameBack = () => document.body.setAttribute('data-came-back', '');
    window.addEventListener('focus', cameBack);
    document.addEventListener('visibilitychange', cameBack);
  });
  await finishBy(page, async () => {
    const saved = page.waitForResponse(savesCompleted);
    await lastStep();
    expect((await saved).ok()).toBe(true);
    const savedAt = Date.now();
    await page.getByText('Course completed').waitFor({ timeout: 15_000 });
    const seconds = ((Date.now() - savedAt) / 1000).toFixed(1);
    console.info(
      `The course page showed the completed cmi5 lesson ${seconds} s after it was saved`,
    );
    await expect(page.locator('body')).not.toHaveAttribute('data-came-back');
  });
}

/** Reads the page the course opens in a tab of its own, and says so. */
export async function readPage(page: Page): Promise<void> {
  const opening = page.context().waitForEvent('page');
  await page.getByRole('button', { name: /^Open the page/ }).click();
  const tab = await opening;
  await expect(tab.getByRole('heading', { name: 'Price talk, the reading' })).toBeVisible();
  await tab.close();
  await finishBy(page, () => page.getByRole('button', { name: 'I have finished' }).click());
}
