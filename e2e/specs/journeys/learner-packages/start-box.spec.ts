// The box a package starts from, where a look shows a lesson in one panel of the screen's height.
import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LAB_ID } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const WHO = [
  {
    who: 'a learner',
    persona: 'modules-learner',
    lesson: `/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', 4)}`,
    line: /^The lesson keeps track of how far you are/,
  },
  {
    who: 'an author in the preview',
    persona: 'author',
    lesson: `/courses/${COURSES.divided}/preview/items/${LAB_ID}`,
    line: /^Learners are done when the lesson says so/,
  },
] as const;
const SIZES = [
  { width: 844, height: 390 },
  { width: 320, height: 640 },
];

test.skip(noMockApi, 'signs in through the mock API');
test.beforeEach(async ({ request, signInAs }) => {
  await pickTheme(request, await signInAs('it-admin'), 'studio');
});

/** Nobody has to guess that the panel scrolls, or what the rest of a label says. */
async function expectWhole(button: Locator): Promise<void> {
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      button.evaluate((one) => {
        let panel = one.parentElement;
        while (panel && getComputedStyle(panel).overflowY !== 'auto') {
          panel = panel.parentElement;
        }
        return panel ? panel.scrollHeight - panel.clientHeight : 'no panel';
      }),
    )
    .toBe(0);
  // Words that are only for a screen reader are 1 px wide.
  const isCut = await button.evaluate((one) =>
    [one, ...one.querySelectorAll('span')].some(
      ({ scrollWidth, clientWidth }) => clientWidth > 1 && scrollWidth > clientWidth,
    ),
  );
  expect(isCut, 'its label is cut').toBe(false);
}

for (const size of SIZES) {
  for (const { who, persona, lesson, line } of WHO) {
    test(`${who} sees all of the start box at ${size.width} x ${size.height}`, async ({
      page,
      signInAs,
    }) => {
      const learner = new LearnerModulesPage(page);
      await signInAs(persona);
      await page.setViewportSize(size);
      await learner.open(lesson);
      await expectWhole(learner.button('Start the lesson'));
      await expect(learner.main.getByText(line)).toBeInViewport({ ratio: 1 });

      await learner.start('Start the lesson');
      await learner.inLesson('Finish the lesson').click();
      await expect(learner.note(/^You have finished/)).toBeVisible();
      await learner.button('Close the lesson').click();
      await expect(learner.note(/^The lesson is closed\./)).toBeInViewport({ ratio: 1 });
      await expectWhole(learner.button('Open the lesson again'));
    });
  }
}

test('all of the box of a course in a tab of its own shows on a phone on its side', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  await signInAs('package-learner');
  await page.setViewportSize(SIZES[0]);
  await learner.open(`/courses/${COURSE_IDS.forklifts}`);
  await learner.button('Start the course').click();
  const link = learner.main.getByRole('link', { name: /^Open the course/ });
  await expectWhole(link);
  const [tab] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await tab.close();
  await expectWhole(learner.button('Open it again'));
});
