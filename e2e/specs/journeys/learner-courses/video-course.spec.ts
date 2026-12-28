import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { change, stored } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectPlayCounted, followReports, RESUMED_AT } from '../../../helpers/play-counted';
import { watchCompletion } from '../../../helpers/watch-completion';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

// A report can be up to one beat (1 s here) behind, and timers are not exact.
const SLACK_SECONDS = 2;
const UPRIGHT = { width: 390, height: 844 };
const ON_ITS_SIDE = { width: 844, height: 390 };
// Narrow enough for the tab bar, and short: the bar takes part of the height.
const SMALL_ON_ITS_SIDE = [
  { width: 667, height: 375 },
  { width: 640, height: 360 },
];
const ENDED = /has ended, but not enough of it has played/;

const seconds = (ms: number): number => ms / 1000;

/** By the picture and not by the clock: on a busy machine a clip starts to move seconds late. */
const hasPlayedTo = (learner: LearnerPage, position: number) =>
  expect
    .poll(() => learner.position(), { intervals: [100], timeout: 20_000 })
    .toBeGreaterThan(position);

test.describe('a video course', () => {
  test('nothing starts until the learner presses start; then the browser plays it', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.fire);
    await expect(learner.heading('Fire safety basics')).toBeVisible();

    await test.step('the cover says how it completes, and shows the server progress', async () => {
      await expect(learner.main).toContainText('Watch 90% to complete');
      await expect(learner.progressBar).toHaveAttribute('aria-valuenow', '33');
      await expect(learner.video).toHaveCount(0);
      expect((await stored(request, token, COURSE_IDS.fire)).calls.launch).toBe(0);
      await expectNoA11yViolations(page);
    });
    await test.step('start launches once and plays from where the learner stopped', async () => {
      await learner.button('Resume video').click();
      await expect(learner.video).toBeFocused();
      await expect.poll(() => learner.isPaused()).toBe(false);
      expect(await learner.position()).toBeGreaterThanOrEqual(20);
      expect((await stored(request, token, COURSE_IDS.fire)).calls.launch).toBe(1);
      await expectNoA11yViolations(page);
    });
  });

  test('completes while still playing, and says so without stopping the video', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.lifting);
    // The video ends a few seconds later, so it is looked at in the moment it is said, not after.
    const playback = await watchCompletion(page);
    await learner.button('Play video').click();
    await expect(learner.completed).toBeVisible({ timeout: 10_000 });
    expect(await playback()).toEqual({ playingWhenSaid: true, stops: 0 });
    await expect(learner.video).toBeVisible();
    await expect(learner.backToCourses).toBeVisible();
    expect((await stored(request, token, COURSE_IDS.lifting)).completedAt).not.toBeNull();

    await learner.backToCourses.click();
    await learner.showFinished();
    await expect(learner.row('Lifting safely')).toContainText('Completed');
  });

  test('pausing stops the count, and pausing sends what was played', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    await page.waitForTimeout(2000);
    await learner.pause();
    const claimed = async () =>
      (await stored(request, token, COURSE_IDS.fire)).attempt?.claimedSeconds ?? 0;
    const position = await learner.position();
    // The pause's own report says what was played, up to where the video stopped.
    await expect.poll(claimed).toBeGreaterThan(position - 0.5);
    const paused = await claimed();
    await page.waitForTimeout(3000);
    expect((await claimed()) - paused).toBeLessThan(0.5);
  });

  test('skipping ahead or back adds no time; the end without enough played says so', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.fire);
    const started = Date.now();
    await learner.button('Resume video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    await learner.seekTo(5);
    await page.waitForTimeout(1000);
    await learner.seekTo(57);
    await expect(learner.main).toContainText(ENDED, { timeout: 10_000 });
    await expect(learner.completed).toHaveCount(0);
    const after = await stored(request, token, COURSE_IDS.fire);
    const claimed = (after.attempt?.claimedSeconds ?? 0) - 20;
    expect(claimed).toBeLessThanOrEqual(seconds(Date.now() - started) + SLACK_SECONDS);
    expect(after.completedAt).toBeNull();
  });

  test('playing the same part again adds no progress; the rest of the video does', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    const held = async () => (await stored(request, token, COURSE_IDS.lifting)).attempt;
    const spent = async () => (await held())?.timeSpentSeconds ?? 0;
    await learner.openCourse(COURSE_IDS.lifting);
    await learner.button('Play video').click();

    await test.step('the first moments, over and over, for longer than completing takes', async () => {
      await expect(async () => {
        await learner.seekTo(0);
        await page.waitForTimeout(1200);
        expect(await spent()).toBeGreaterThan(5);
      }).toPass({ intervals: [0] });
      expect((await held())?.progress).toBeLessThan(0.3);
      await expect(learner.completed).toHaveCount(0);
    });
    await test.step('played on from there, it completes', async () => {
      await expect(learner.completed).toBeVisible({ timeout: 10_000 });
      expect((await stored(request, token, COURSE_IDS.lifting)).completedAt).not.toBeNull();
    });
  });

  test('a faster speed counts as real time, and the page says so', async ({
    page,
    request,
    signInAs,
  }) => {
    const reports = followReports(page);
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    const faster = await learner.setSpeed(2);
    await expect(learner.main).toContainText('Faster than normal speed counts as real time');
    // By the video's own clock: a slow machine can hold a video still that says it is playing.
    await expect.poll(() => learner.position(), { timeout: 15_000 }).toBeGreaterThan(faster + 8);
    await learner.pause();
    // Two seconds of the video take one to play. Counting the video's own time would say twice that.
    const realTime = faster - RESUMED_AT + ((await learner.position()) - faster) / 2;
    await expectPlayCounted({ page, learner, request, token, reports }, realTime);
  });

  test('a video shorter than its typed length ends with an honest note', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.openCourse(COURSE_IDS.height);
    await expect(learner.main).toContainText('10 min');
    await learner.button('Play video').click();
    await expect(learner.main).toContainText(ENDED, { timeout: 10_000 });
    await expect(learner.completed).toHaveCount(0);
  });

  test('a video the browser cannot play says so and offers a new tab', async ({
    pageExpecting,
    signInAs,
  }) => {
    // The browser refuses to read a web page as media; that refusal is what this test is about.
    const page = await pageExpecting([/__media\/not-a-video \(net::ERR_BLOCKED_BY_ORB\)/]);
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.openCourse(COURSE_IDS.dataProtection);
    await learner.button('Play video').click();
    await expect(learner.message('This video cannot be played here')).toBeVisible();
    const newTab = learner.link('Open the video in a new tab');
    await expect(newTab).toHaveAttribute('target', '_blank');
    await expect(newTab).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(learner.main).toContainText('time watched there is not counted');
    await expectNoA11yViolations(page);
  });

  test('leaving by a link saves the last stretch, and My courses shows it', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    // No beat comes in the 30 seconds after the launch, so only the leaving report saves.
    await change(request, token, { action: 'slow-reports' });
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await hasPlayedTo(learner, 22.5);
    expect((await stored(request, token, COURSE_IDS.fire)).calls.progress).toBe(0);
    await learner.link('My courses').click();
    await expect(learner.heading('My courses')).toBeVisible();
    await expect(learner.row('Fire safety basics')).toContainText(/In progress.*3[5-9]%/);
    const after = await stored(request, token, COURSE_IDS.fire);
    expect(after.attempt?.timeSpentSeconds ?? 0).toBeGreaterThanOrEqual(22);
  });

  test('leaving the site saves the last stretch too, still signed in', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await change(request, token, { action: 'slow-reports' });
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await hasPlayedTo(learner, 22.5);
    await page.goto('about:blank');
    await expect
      .poll(async () => (await stored(request, token, COURSE_IDS.fire)).attempt?.timeSpentSeconds)
      .toBeGreaterThanOrEqual(22);
  });

  test('a second tab takes over; the first stops and says where it went', async ({
    page,
    context,
    request,
    signInAs,
  }) => {
    const first = new LearnerPage(page);
    const token = await signInAs('learner');
    await first.openCourse(COURSE_IDS.fire);
    await first.button('Resume video').click();
    await expect.poll(() => first.isPaused()).toBe(false);

    const other = await context.newPage();
    const second = new LearnerPage(other);
    await second.openCourse(COURSE_IDS.fire);
    await second.button('Resume video').click();
    await expect.poll(() => second.isPaused()).toBe(false);

    await expect(first.main).toContainText('This course carried on in another tab.');
    await expect(first.video).toHaveCount(0);
    await expect(first.button('Resume video')).toBeVisible();
    expect((await stored(request, token, COURSE_IDS.fire)).calls.launch).toBe(2);
    await other.close();
  });

  test('fits a phone, with large enough controls', async ({ page, signInAs, isMobile }) => {
    test.skip(!isMobile, 'the phone layout');
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await page.setViewportSize({ width: 360, height: 740 });
    await learner.openCourse(COURSE_IDS.fire);
    await expectTouchTarget(learner.button('Resume video'), 'Resume video');
    await expectNoHorizontalOverflow(page);
    await learner.button('Resume video').click();
    await expect(learner.video).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });
});

test.describe('turning the phone during a video', () => {
  test('the same video plays on from the same place, in the same attempt', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await page.setViewportSize(UPRIGHT);
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(21);
    const before = await stored(request, token, COURSE_IDS.fire);
    const player = await learner.video.elementHandle();

    for (const size of [ON_ITS_SIDE, UPRIGHT]) {
      const position = await learner.position();
      const turned = Date.now();
      await page.setViewportSize(size);
      await expect.poll(() => learner.position()).toBeGreaterThan(position + 1);
      expect(await learner.position()).toBeLessThanOrEqual(
        position + seconds(Date.now() - turned) + SLACK_SECONDS,
      );
      expect(await learner.isPaused()).toBe(false);
      await expect(learner.video).toBeInViewport({ ratio: 1 });
      expect(await learner.video.evaluate((now, then) => now === then, player)).toBe(true);
    }

    await expect
      .poll(async () => (await stored(request, token, COURSE_IDS.fire)).attempt?.claimedSeconds)
      .toBeGreaterThan((before.attempt?.claimedSeconds ?? 0) + 1);
    const after = await stored(request, token, COURSE_IDS.fire);
    expect(after.calls.launch).toBe(1);
    expect(after.attempt?.attemptId).toBe(before.attempt?.attemptId);
    expect(after.attempt?.launchId).toBe(before.attempt?.launchId);
  });

  test('a paused video stays paused where it was, and the page does not jump to it', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await page.setViewportSize(UPRIGHT);
    await learner.openCourse(COURSE_IDS.fire);
    await learner.button('Resume video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(21);
    await learner.pause();
    const position = await learner.position();
    await page.evaluate(() => window.scrollTo(0, 0));

    for (const size of [ON_ITS_SIDE, UPRIGHT]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(500);
      expect(await learner.isPaused()).toBe(true);
      expect(await learner.position()).toBe(position);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    expect((await stored(request, token, COURSE_IDS.fire)).calls.launch).toBe(1);
  });

  test('on its side the whole cover and the whole video fit the screen', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await page.setViewportSize(ON_ITS_SIDE);
    await learner.openCourse(COURSE_IDS.fire);
    const start = learner.button('Resume video');
    const cover = await start.locator('..').boundingBox();
    expect(cover?.height).toBeLessThanOrEqual(ON_ITS_SIDE.height);

    await start.click();
    await expect(learner.video).toBeInViewport({ ratio: 1 });
    const video = await learner.video.boundingBox();
    expect(video?.height).toBeGreaterThan(ON_ITS_SIDE.height * 0.8);
    await expectNoHorizontalOverflow(page);
  });

  for (const size of SMALL_ON_ITS_SIDE) {
    test(`the whole video shows above the tab bar at ${size.width} x ${size.height}`, async ({
      page,
      signInAs,
    }) => {
      const learner = new LearnerPage(page);
      await signInAs('learner');
      await page.setViewportSize(size);
      await learner.openCourse(COURSE_IDS.fire);
      await learner.button('Resume video').click();
      await expect(learner.video).toBeInViewport({ ratio: 1 });
      const video = await learner.video.boundingBox();
      const bar = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
      expect((video?.y ?? 0) + (video?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
      expect(video?.height).toBeGreaterThan(size.height * 0.6);
    });
  }
});
