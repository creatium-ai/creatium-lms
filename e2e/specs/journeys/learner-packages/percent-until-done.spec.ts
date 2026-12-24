import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { stored } from '../../../helpers/learning';
import { expectSound } from '../../../helpers/sound';
import { COURSE_IDS } from '../../../mock-api/courses';
import { PackagePage } from '../../../pages/package-page';

/** From the first of its eleven pages to the last. */
const PAGES_LEFT = 10;
/** Where a learner reads how far they are: the start page, My courses and their progress. */
const SCREENS = ['/learner', '/courses', '/analytics'];

async function publishTheme(page: Page, name: string): Promise<void> {
  await page.goto('/admin/brand');
  await page.getByRole('radio', { name }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published. People see it')).toBeVisible();
}

/** Paper draws a bar with its figure, the Room says it in one line. */
const LOOKS = [
  { look: 'Paper', soFar: /^99%$/ },
  { look: 'Room', soFar: '99% done' },
] as const;

for (const { look, soFar } of LOOKS) {
  test(`in ${look}, a package at its last page is at 99% until it says it is finished`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new PackagePage(page);
    if (look === 'Room') {
      await signInAs('it-admin');
      await publishTheme(page, look);
    }
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE_IDS.chemicals);
    await learner.start();

    await test.step('every page read, but not finished', async () => {
      for (let read = 1; read < PAGES_LEFT; read += 1) {
        await learner.inLesson('Read on').click();
      }
      await learner.inLesson('Read on and save').click();
      await expect
        .poll(async () => (await stored(request, token, COURSE_IDS.chemicals)).attempt?.progress)
        .toBe(1);
      await learner.button('Close the course').click();
      await expect(learner.note(soFar)).toBeVisible();
      await expect(learner.note(/100%/)).toHaveCount(0);
      await expect(learner.note(/^Completed|Course completed/)).toHaveCount(0);
      await expectSound(page);
    });

    for (const path of SCREENS) {
      await test.step(`${path} says so too`, async () => {
        await learner.open(path);
        await expect(learner.note(/99%/).first()).toBeVisible();
        await expect(learner.note(/100%/)).toHaveCount(0);
        await expectSound(page);
      });
    }

    await test.step('finished, it is done', async () => {
      await learner.openCourse(COURSE_IDS.chemicals);
      await learner.start('Continue the course');
      await learner.inLesson('Finish the lesson').click();
      await expect(learner.note(/^Completed on|Course completed/)).toBeVisible();
      await expect(learner.note(/99%/)).toHaveCount(0);
    });
  });
}
