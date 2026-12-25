import { expect, type Page } from '@playwright/test';
import { CoursesPage, OWN_PATH } from '../../pages/courses-page';
import { nameOf, type Someone } from './people';

/** Another site on this machine, started by the workflow. */
export const SITE = 'http://localhost:5005';
/** The first course of the install, a page to read. */
export const READING = 'Price talk';

/** A person looks at the preview first. The page ignores a second press within 0.4 seconds. */
export async function toPreview(page: Page): Promise<void> {
  const courses = new CoursesPage(page);
  await courses.button('Next: review').click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await page.waitForTimeout(1000);
}

export async function fillPageCourse(page: Page, title: string): Promise<void> {
  const courses = new CoursesPage(page);
  await courses.startCourse(title);
  await courses.addPage(`${SITE}/price-talk.html`);
  await toPreview(page);
}

export async function openCourse(page: Page, title: string): Promise<void> {
  const courses = new CoursesPage(page);
  await courses.open();
  // Comes with the list: until then the page only says it is loading, and counts as empty.
  await expect(courses.search).toBeVisible();
  if ((await courses.course(title).count()) === 0) {
    // One that opens a single thing of its own is behind the library.
    await courses.open(OWN_PATH);
  }
  await courses.course(title).first().click();
  await expect(courses.heading(title)).toBeVisible();
}

export async function enrol(page: Page, title: string, who: Someone): Promise<void> {
  const courses = new CoursesPage(page);
  await openCourse(page, title);
  await courses.button('Enroll people').first().click();
  await courses.dialog.getByRole('searchbox').fill(who.first);
  await courses.person(nameOf(who)).check();
  await courses.dialogButton('Enroll 1 person').click();
  await expect(courses.dialog.getByText('1 person enrolled.')).toBeVisible();
  await courses.dialogButton('Done').click();
  await courses.openTab('People');
  await expect(courses.learners.getByText(nameOf(who))).toBeVisible();
}

export async function expectCompleted(page: Page, title: string, who: Someone): Promise<void> {
  const courses = new CoursesPage(page);
  await openCourse(page, title);
  await courses.openTab('People');
  const row = courses.learners.getByRole('row').filter({ hasText: nameOf(who) });
  await expect(row).toContainText('Completed');
}
