import { expect, test } from '../../../fixtures/learner';
import { change, launchElsewhere, stored } from '../../../helpers/learning';
import { COURSE_IDS } from '../../../mock-api/courses';
import { atEverySize } from '../../../helpers/every-size';
import { PackagePage } from '../../../pages/package-page';

const COURSE = COURSE_IDS.chemicals;
const NOT_SAVING = /nothing is being saved right now/;
const MAYBE_LOST = /Your latest work here may not have been saved\./;
const SAVE = String.raw`/__packages/[^/]+/save`;
const LAUNCH = String.raw`/learner-api/me/courses/[^/]+/launch`;
const failed = (status: number, address: string): RegExp[] => [
  new RegExp(`HTTP ${status}: .*${address}`),
  new RegExp(`status of ${status}`),
];

test.describe('a package course when things go wrong', () => {
  test('offline and back: says nothing is saved, then saves by itself', async ({
    context,
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting([/ERR_INTERNET_DISCONNECTED/, /request failed: /]);
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await learner.start();
    await context.setOffline(true);
    await learner.inLesson('Read on and save').click();
    await expect(learner.note(NOT_SAVING)).toBeVisible();
    await expect(learner.frame).toBeVisible();
    await context.setOffline(false);
    await expect(learner.note(NOT_SAVING)).toHaveCount(0);
    await expect
      .poll(async () => (await stored(request, token, COURSE)).attempt?.progress)
      .toBe(0.1);
  });

  test('a server that fails for a while: the note goes once a save is through', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(500, SAVE));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await learner.start();
    await change(request, token, { action: 'fail-saves', count: 3 });
    await learner.inLesson('Read on and save').click();
    await expect(learner.note(NOT_SAVING)).toBeVisible();
    await expect(learner.note(NOT_SAVING)).toHaveCount(0, { timeout: 10_000 });
  });

  test('closing while the latest work waits: asks first, then says what may be missing', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(500, SAVE));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await learner.start();
    await change(request, token, { action: 'fail-saves', count: 1000 });
    await learner.inLesson('Read on and save').click();
    await expect(learner.note(NOT_SAVING)).toBeVisible();
    const question = page.getByRole('alertdialog', { name: 'Close the course now?' });
    await learner.button('Close the course').click();
    await atEverySize(page, () =>
      expect(question.getByText(/Your latest work is not saved yet/)).toBeInViewport({ ratio: 1 }),
    );
    await question.getByRole('button', { name: 'Keep it open' }).click();
    await expect(question).toHaveCount(0);
    await expect(learner.frame).toBeVisible();
    await learner.button('Close the course').click();
    await question.getByRole('button', { name: 'Close anyway' }).click();
    await expect(learner.note(MAYBE_LOST)).toBeVisible();
    await expect(learner.frame).toHaveCount(0);
  });

  test('a cmi5 course offline: does not promise that saving carries on by itself', async ({
    context,
    pageExpecting,
    signInAs,
  }) => {
    const page = await pageExpecting([/ERR_INTERNET_DISCONNECTED/, /request failed: /]);
    const learner = new PackagePage(page);
    await signInAs('package-learner');
    await learner.openCourse(COURSE_IDS.ladders);
    await learner.start();
    await context.setOffline(true);
    await expect(learner.note(/Stop for now, and go on once the connection works/)).toBeVisible();
    await expect(learner.note(NOT_SAVING)).toHaveCount(0);
    await context.setOffline(false);
    await expect(learner.note(/Stop for now/)).toHaveCount(0);
  });

  test('a launch that runs out closes the course, and it opens again', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    // It closes a minute before the end, so this one closes after three seconds.
    await change(request, token, { action: 'short-launches', count: 63 });
    await learner.openCourse(COURSE);
    await learner.start();
    await learner.inLesson('Read on').click();
    await expect(learner.note(/was open for too long/)).toBeVisible({ timeout: 15_000 });
    await expect(learner.progressBar).toHaveAttribute('aria-valuenow', '10');
    await change(request, token, { action: 'short-launches', count: 3600 });
    await learner.start('Continue the course');
  });

  test('opened on another device: stops here, and can carry on here', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(409, SAVE));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await learner.start();
    await launchElsewhere(request, token, COURSE);
    await learner.inLesson('Read on and save').click();
    await expect(learner.note(/opened again somewhere else/)).toBeVisible();
    // The step just taken was refused.
    await expect(learner.note(MAYBE_LOST)).toBeVisible();
    await expect(learner.frame).toHaveCount(0);
    await learner.start('Continue here');
  });

  test('opened in a second tab: the first saves, lets go, and the second carries on', async ({
    context,
    page,
    signInAs,
  }) => {
    const first = new PackagePage(page);
    await signInAs('package-learner');
    await first.openCourse(COURSE);
    await first.start();
    await first.inLesson('Read on').click();
    const second = new PackagePage(await context.newPage());
    await second.openCourse(COURSE);
    await second.start('Continue the course');
    await expect(second.place).toHaveText('Page 2 of 11');
    await expect(first.note('This course carried on in another tab.')).toBeVisible();
    await expect(first.frame).toHaveCount(0);
  });

  test('removed from the course in the middle: says so in place of the content', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(403, String.raw`(?:${SAVE}|/learner-api/me/courses/)`));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await learner.start();
    await change(request, token, { action: 'remove', courseId: COURSE });
    await learner.inLesson('Read on and save').click();
    await expect(learner.message('You are no longer enrolled in this course')).toBeVisible();
    await expect(learner.note(MAYBE_LOST)).toBeVisible();
    await expect(learner.frame).toHaveCount(0);
  });

  test('a launch that fails says so and works on the next press', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(500, LAUNCH));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await change(request, token, { action: 'fail-launches', count: 1 });
    await learner.button('Start the course').click();
    await expect(learner.note('The course could not start. Try again.')).toBeVisible();
    await learner.start();
  });

  test('a server that cannot play packages says whom to tell', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(failed(500, LAUNCH));
    const learner = new PackagePage(page);
    const token = await signInAs('package-learner');
    await learner.openCourse(COURSE);
    await change(request, token, { action: 'packages-off' });
    await learner.button('Start the course').click();
    await expect(learner.note(/cannot play this kind of course yet/)).toBeVisible();
  });
});
