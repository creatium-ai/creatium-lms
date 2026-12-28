import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { itemId, LESSON_SITE, MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { LibraryPage } from '../../../pages/library-page';
import { ModulesPage } from '../../../pages/modules-page';

const VIDEO = `${LESSON_SITE}/video?embed=true`;
const CODE = `<iframe src="${VIDEO}" title="Questions" width="800" height="450" allow="camera" onload="alert(1)"></iframe>`;
const TITLE = 'The four questions';

test.skip(noMockApi, 'signs in through the mock API');

/** The other site: a page that says it plays. */
async function answerLessons(page: Page): Promise<void> {
  await page.route(`${LESSON_SITE}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Lesson</title><button onclick="this.textContent=`Playing`">Play</button>',
    }),
  );
}

test('an author adds an embed code, and the lesson is listed as a video', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await courses.startCourse('Selling with questions');
  await courses.startItem('Module 1', 'Video');
  await courses.dialogField('Link').fill(CODE);
  await expect(courses.dialogField('Embed code')).toHaveValue(VIDEO);
  await expect(courses.dialog.getByText('Embed code recognized.')).toBeVisible();
  await expect(courses.dialog.getByText(/^Opens inside the course\./)).toBeVisible();
  await courses.dialogField('Name').fill(TITLE);
  await expectSound(page);
  await courses.dialogButton('Add video').click();
  await courses.dialogButton('Done').click();
  await expect(modules.item(TITLE)).toContainText('Video');

  await courses.toPreview('Selling with questions');
  await courses.button('Publish').click();
  await courses.button('Open the course page').click();
  const curriculum = courses.main.getByRole('region', { name: 'Curriculum' });
  await expect(curriculum.getByRole('listitem')).toContainText('Video');
  await courses.openTab('Details');
  await expect(courses.details).toContainText('Video');
});

test('a labelled link of the library is found with its type', async ({ page, signInAs }) => {
  const library = new LibraryPage(page);
  await signInAs('author');
  await library.open();
  await library.startItem('Video');
  await library.field('Link').fill(CODE);
  await library.field('Title').fill(TITLE);
  await library.dialogButton('Add to library').click();
  await expect(library.cards.first()).toContainText('Video, not in a course yet');
  await library.chooseType('Videos');
  // The one card was first before too. Only the address says the filtered list is here.
  await expect(page).toHaveURL(/\?type=video$/);
  await expect(library.cards.first()).toContainText(TITLE);

  const courses = new CoursesPage(page);
  await courses.startCourse('From the library');
  await courses.button('Pick from library').click();
  await expect(courses.dialog.getByRole('listitem').first()).toContainText('Video');
});

async function checkRotation(page: Page, isMobile: boolean): Promise<void> {
  const initial = page.viewportSize();
  if (isMobile || !initial) {
    return;
  }
  const frame = page.locator('main iframe');
  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    const box = await frame.boundingBox();
    if (!box) {
      throw new Error('Video disappeared after rotation');
    }
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    await expect(page.frameLocator('iframe').getByRole('button')).toHaveText('Playing');
  }
  await page.setViewportSize(initial);
}

test('a learner plays it inside the course page, and finishes it', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const learner = new LearnerModulesPage(page);
  await answerLessons(page);
  await signInAs('linked-learner');
  await learner.open(`/courses/${MODULE_COURSES.linked}/items/${itemId('linked', 1)}`);
  await learner.showItems();
  await expect(learner.inOutline('Check what you know')).toContainText('Assessment');
  await learner.button('Start the video').click();

  const frame = learner.main.locator('iframe');
  await expect(frame).toHaveAttribute('src', VIDEO);
  const play = page.frameLocator('iframe').getByRole('button', { name: 'Play' });
  // Chrome loses clicks in a rounded frame of another site while it only imitates a phone's screen
  // density. A real screen of that density takes them, so the phone project presses a key instead.
  await (isMobile ? play.press('Enter') : play.click());
  await expect(page.frameLocator('iframe').getByRole('button')).toHaveText('Playing');
  await expect(learner.main.getByRole('link', { name: 'Open it in a new tab.' })).toBeVisible();
  const box = await frame.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(16 / 9, 1);
  await checkRotation(page, isMobile);
  await expectSound(page);
  await expectNoA11yViolations(page);

  await learner.button('I have finished').click();
  await expect(learner.itemCompleted).toBeVisible();
  await expect(frame).toBeVisible();
});

test('an interactive lesson uses the available tablet height', async ({ page, signInAs }) => {
  const learner = new LearnerModulesPage(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  await answerLessons(page);
  await signInAs('linked-learner');
  await learner.open(`/courses/${MODULE_COURSES.linked}/items/${itemId('linked', 2)}`);
  await learner.button('Start the assessment').click();
  const frame = learner.main.locator('iframe');
  await expect(frame).toBeVisible();
  const bounds = await frame.boundingBox();
  expect(bounds?.height).toBeGreaterThan(760);
  expect(bounds?.height).toBeLessThanOrEqual(1024);
  await page.setViewportSize({ width: 390, height: 844 });
  const next = learner.main.locator('[data-in-reach]');
  await expect(next).toHaveCSS('position', 'static');
  const fallback = learner.main.getByRole('link', { name: 'Open it in a new tab.' });
  const linkBox = await fallback.boundingBox();
  const actions = await next.boundingBox();
  if (!linkBox || !actions) {
    throw new Error('Missing lesson actions');
  }
  expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(actions.y);
});

test('a labelled link for a new tab still opens there', async ({ page, context, signInAs }) => {
  const learner = new LearnerModulesPage(page);
  await signInAs('linked-learner');
  await learner.open(`/courses/${MODULE_COURSES.linked}/items/${itemId('linked', 5)}`);
  await expect(learner.main).toContainText('Simulation');
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.button(/^Open the page/).click(),
  ]);
  await tab.waitForLoadState();
  expect(tab.url()).toContain('/__pages/log-a-call');
  await expect(learner.main.locator('iframe')).toHaveCount(0);
  await expect(learner.button('I have finished')).toBeVisible();
});
