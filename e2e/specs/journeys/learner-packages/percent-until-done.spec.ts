import { expect, test } from '../../../fixtures/learner';
import { stored } from '../../../helpers/learning';
import { expectSound } from '../../../helpers/sound';
import { COURSE_IDS } from '../../../mock-api/courses';
import { PackagePage } from '../../../pages/package-page';

const PERCENT = 'aria-valuenow';
/** From the first of its eleven pages to the last. */
const PAGES_LEFT = 10;
/** Where a learner reads how far they are: the start page, My courses and their progress. */
const SCREENS = ['/learner', '/courses', '/analytics'];

test('a package at its last page is at 99% until it says it is finished', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new PackagePage(page);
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
    await expect(learner.progressBar).toHaveAttribute(PERCENT, '99');
    await expect(learner.completed).toHaveCount(0);
    await expectSound(page);
  });

  for (const path of SCREENS) {
    await test.step(`${path} says so too`, async () => {
      await learner.open(path);
      await expect(learner.main.getByText(/99%/).first()).toBeVisible();
      await expect(learner.main.getByText(/100%/)).toHaveCount(0);
      await expectSound(page);
    });
  }

  await test.step('finished, it is all of it', async () => {
    await learner.openCourse(COURSE_IDS.chemicals);
    await learner.start('Continue the course');
    await learner.inLesson('Finish the lesson').click();
    await expect(learner.completed).toBeVisible();
    await expect(learner.progressBar).toHaveAttribute(PERCENT, '100');
  });
});
