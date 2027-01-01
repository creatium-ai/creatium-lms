import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectWhiteReads } from '../../../helpers/contrast';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { giveWiki } from '../../../helpers/wiki-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const courseId = MODULE_COURSES.grown;
const WORDS = 'Refunds take 30 days.';
const doc = {
  type: 'doc' as const,
  content: [
    {
      type: 'heading' as const,
      attrs: { level: 2 as const },
      content: [{ type: 'text' as const, text: 'Common questions' }],
    },
    { type: 'paragraph' as const, content: [{ type: 'text' as const, text: WORDS }] },
  ],
};

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner reads the wiki of a course in ${theme}`, async ({ page, signInAs, request }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await giveWiki(request, await signInAs('modules-learner'), { courseId, doc });
    await learner.openFinishedCourse(courseId);
    await learner.main.getByRole('link', { name: 'Read the course wiki' }).click();

    await expect(learner.main.getByRole('heading', { level: 1 })).toHaveText('Course wiki');
    await expect(learner.main.getByText(WORDS)).toBeVisible();
    await expect(learner.main.getByRole('textbox')).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test(`the wiki fits every size in ${theme}`, async ({ page, signInAs, request, isMobile }) => {
    test.skip(isMobile, 'sets its own sizes');
    test.setTimeout(240_000);
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await giveWiki(request, await signInAs('modules-learner'), { courseId, doc });
    await page.goto(`/courses/${courseId}/wiki`);
    await atEverySize(page, () => expect(learner.main.getByText(WORDS)).toBeVisible());
  });
}

test('the card under a course in Room is as wide as the course, and dark enough to read', async ({
  page,
  signInAs,
  request,
}) => {
  const learner = new LearnerPage(page);
  await pickTheme(request, await signInAs('it-admin'), 'studio');
  await giveWiki(request, await signInAs('modules-learner'), { courseId, doc });
  await learner.openFinishedCourse(courseId);
  const card = learner.main.getByRole('region', { name: 'Course wiki' });
  const course = learner.main.locator('div:has(> header h1)');
  const edgesOf = async (part: Locator) => {
    const box = await part.boundingBox();
    return box && { left: Math.round(box.x), right: Math.round(box.x + box.width) };
  };
  await expect(course).toBeVisible();
  expect(await edgesOf(card)).toEqual(await edgesOf(course));
  await expectWhiteReads(card);
});

test('a course without a wiki says nothing about one', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(courseId);
  await expect(learner.main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(learner.main.getByText('wiki')).toHaveCount(0);
});
