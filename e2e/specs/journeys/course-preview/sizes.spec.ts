// The preview at every size, and in each look that a company can give its learners.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { changeElsewhere } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED, LAB_ID } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const PREVIEW = `/courses/${COURSES.divided}/preview`;
const LOCKED = `${PREVIEW}/items/${LAB_ID}`;
const NOTHING_SAVED = 'Preview. Nothing is saved.';
// The page of a course in Studio. The other looks give it more.
const NARROWEST = 720;

/** The frame of a look centers its pages: one that says no width gets as narrow as its words. */
async function expectFullWidth({ main }: LearnerModulesPage): Promise<void> {
  const parts = [main, main.locator(':scope > *').first(), main.locator(':scope > *').last()];
  const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
  const [room, note, course] = boxes.map((box) => box!.width);
  expect(course, 'width of the course').toBeGreaterThanOrEqual(Math.min(room, NARROWEST) - 1);
  expect(Math.abs(note - course), `note ${note} px, course ${course} px`).toBeLessThanOrEqual(1);
}

/** Side by side, and not one a little higher than the other. */
async function expectLevel(page: Page, ...parts: Locator[]): Promise<void> {
  const nodes = await Promise.all(parts.map((part) => part.elementHandle()));
  // All in one moment: one after the other, a page that still moves looks like a crooked row.
  const middles = await page.evaluate(
    (all) =>
      all.map((node) => {
        const { top, height } = node!.getBoundingClientRect();
        return top + height / 2;
      }),
    nodes,
  );
  const apart = Math.max(...middles) - Math.min(...middles);
  expect(apart, `${middles.join(', ')} at ${page.viewportSize()?.width} px`).toBeLessThanOrEqual(1);
}

test.skip(noMockApi, 'signs in through the mock API');

for (const look of ['studio', 'paper', 'atlas'] as const) {
  test(`${look}: the course, and a lesson that waits for another`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), look);
    const token = await signInAs('author');
    await changeElsewhere(request, token, COURSES.divided, { inOrder: true });
    const note = learner.main.getByText(NOTHING_SAVED);
    const anyway = learner.button('Open it anyway');

    await learner.open(PREVIEW);
    await atEverySize(page, async () => {
      await expect(note).toBeVisible();
      await expectFullWidth(learner);
    });
    for (const width of [768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expectLevel(page, note, learner.link('Back to the course'));
    }
    await learner.open(LOCKED);
    await atEverySize(page, async () => {
      await expect(note).toBeVisible();
      await expect(anyway).toBeVisible();
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await expectNoHorizontalOverflow(page);
    if (isMobile) {
      await expectTouchTarget(anyway, 'Open it anyway');
      await expectTouchTarget(learner.link('Back to the course'), 'Back to the course');
      await expectTouchTarget(learner.link(`Go to ${DIVIDED.welcome}`), 'Go to the open lesson');
    }
  });
}

test('studio leaves room for a package on a phone on its side', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  await pickTheme(request, await signInAs('it-admin'), 'studio');
  await signInAs('author');
  await page.setViewportSize({ width: 844, height: 390 });
  await learner.open(LOCKED);
  await learner.start('Start the lesson');
  await learner.inLesson('Finish the lesson').click();
  await expect(learner.main.getByText(/^You have finished in the lesson\./)).toBeVisible();
  const note = learner.main.getByText(NOTHING_SAVED, { exact: true });
  await expectLevel(page, note, learner.link('Back to the course'));
  const lesson = await learner.main.locator('iframe').boundingBox();
  expect(lesson!.height, 'height of the package').toBeGreaterThanOrEqual(100);
});

test('the buttons of a course stay in one row beside its picture', async ({ page, signInAs }) => {
  await signInAs('author');
  await page.goto(`/admin/courses/${COURSES.divided}`);
  const main = page.getByRole('main');
  const look = main.getByRole('link', { name: 'See it as a learner' });
  await expect(look).toBeVisible();
  for (const [width, height] of [
    [844, 390],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    const next = main.getByRole('button', { name: 'Next: review' });
    await expectLevel(page, next, look, main.getByRole('button', { name: /^More: / }));
  }
});
