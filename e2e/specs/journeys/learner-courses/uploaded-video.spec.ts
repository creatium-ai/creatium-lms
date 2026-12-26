import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { change, stored } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

const COURSE = COURSE_IDS.stepladder;
const UPRIGHT = { width: 390, height: 844 };
const ON_ITS_SIDE = { width: 844, height: 390 };

test.describe('a course that plays an uploaded video', () => {
  test('plays from this site, in parts, to a player that has the address only', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(1);
    const address = (await learner.address()) ?? '';
    expect(address).toMatch(/^\/learner-api\/media\/videos\/[\w-]+$/);
    await expectNoA11yViolations(page);

    await test.step('what an iPhone asks first: two bytes, and how long the file is', async () => {
      const part = await request.get(address, { headers: { range: 'bytes=0-1' } });
      expect(part.status()).toBe(206);
      expect(part.headers()).toMatchObject({
        'accept-ranges': 'bytes',
        'content-range': 'bytes 0-1/4940',
        'content-length': '2',
        'content-type': 'video/webm',
        'cache-control': 'no-store',
      });
      expect((await part.body()).length).toBe(2);
    });
    await test.step('a part that is not there, and an address that is none', async () => {
      const beyond = await request.get(address, { headers: { range: 'bytes=9999-' } });
      expect(beyond.status()).toBe(416);
      expect(beyond.headers()['content-range']).toBe('bytes */4940');
      expect((await request.get('/learner-api/media/videos/invented')).status()).toBe(403);
    });
    await test.step('the place is saved', async () => {
      await learner.seekTo(40);
      await expect.poll(() => learner.position()).toBeGreaterThan(41);
      await learner.pause();
      await expect
        .poll(async () => (await stored(request, token, COURSE)).attempt?.positionSeconds)
        .toBeGreaterThan(40);
    });
  });

  test('has its captions in the player, off until the learner turns them on', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('video-learner');
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(0);
    const tracks = () =>
      page.locator('video').evaluate((video: HTMLVideoElement) =>
        [...video.textTracks].map(({ label, language, mode, cues }) => ({
          label,
          language,
          isShown: mode === 'showing',
          cues: cues?.length ?? 0,
        })),
      );
    await expect.poll(tracks).toEqual([
      { label: 'Deutsch', language: 'de', isShown: false, cues: 0 },
      { label: 'English', language: 'en', isShown: false, cues: 0 },
    ]);
    await page.locator('video').evaluate((video: HTMLVideoElement) => {
      video.textTracks[1].mode = 'showing';
    });
    await expect.poll(async () => (await tracks())[1].cues).toBe(2);
  });

  test('shows a frame of the file before the press, which starts and counts nothing', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    await learner.openCourse(COURSE);
    await expect(learner.still).toHaveAttribute('data-shown', 'true');
    await expect(learner.main.locator('img')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    const before = await stored(request, token, COURSE);
    expect(before.calls.launch).toBe(0);
    expect(before.attempt).toBeNull();

    await test.step('the keyboard plays it in the same place', async () => {
      const play = learner.button('Play video');
      const cover = await play.locator('..').boundingBox();
      await play.focus();
      await page.keyboard.press('Enter');
      await expect(learner.video).toBeVisible();
      const player = await learner.video.boundingBox();
      expect(player?.width).toBeCloseTo(cover?.width ?? 0, 0);
      expect(player?.height).toBeCloseTo(cover?.height ?? 0, 0);
    });
  });

  test('carries on over an address that runs out, while playing and after a pause', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    await change(request, token, { action: 'short-playback', count: 6 });
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    const first = await learner.address();

    await test.step('while playing: another address, the same place', async () => {
      await learner.seekTo(20);
      await expect.poll(() => learner.address(), { timeout: 10_000 }).not.toBe(first);
      await expect.poll(() => learner.position()).toBeGreaterThan(20);
      expect(await learner.isPaused()).toBe(false);
    });
    await test.step('paused until long after it ran out: nothing, until play', async () => {
      await learner.pause();
      const before = (await stored(request, token, COURSE)).calls.playback;
      const place = await learner.position();
      const old = await learner.address();
      await page.waitForTimeout(7000);
      expect((await stored(request, token, COURSE)).calls.playback).toBe(before);
      await learner.play();
      await expect.poll(() => learner.address()).not.toBe(old);
      await expect.poll(() => learner.position()).toBeGreaterThan(place + 1);
    });
    expect((await stored(request, token, COURSE)).calls.launch).toBe(1);
  });

  test('a file that is replaced while it plays starts from the beginning', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    await change(request, token, { action: 'short-playback', count: 8 });
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    await learner.seekTo(30);
    await expect.poll(() => learner.position()).toBeGreaterThan(30);
    await change(request, token, { action: 'replace-file', courseId: COURSE });
    await expect.poll(() => learner.position(), { timeout: 15_000 }).toBeLessThan(20);
    await expect.poll(() => learner.isPaused()).toBe(false);
    await learner.pause();
    await expect
      .poll(async () => (await stored(request, token, COURSE)).attempt?.positionSeconds)
      .toBeLessThan(10);
  });

  test('counts nothing of a file that was replaced in the new one', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    const held = async () => (await stored(request, token, COURSE)).attempt;
    const spent = async () => (await held())?.timeSpentSeconds ?? 0;
    await change(request, token, { action: 'short-playback', count: 8 });
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await learner.seekTo(30);
    await expect.poll(spent, { timeout: 15_000 }).toBeGreaterThan(4);
    await change(request, token, { action: 'replace-file', courseId: COURSE });
    await expect.poll(() => learner.position(), { timeout: 15_000 }).toBeLessThan(20);
    const before = (await held())?.progress ?? 0;
    const atMove = await spent();

    await test.step('the first moments of the new one, over and over', async () => {
      await expect(async () => {
        await learner.seekTo(0);
        await page.waitForTimeout(1200);
        expect(await spent()).toBeGreaterThan(atMove + 12);
      }).toPass({ intervals: [0], timeout: 40_000 });
    });
    await learner.pause();
    const after = await held();
    expect(Math.max(...(after?.seen ?? []).flat())).toBeLessThan(20);
    expect(after?.progress).toBe(before);
    const shown = String(Math.floor(before * 100));
    await expect(learner.progressBar).toHaveAttribute('aria-valuenow', shown);
  });

  test('stops with the reason once the learner may no longer watch', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting([/HTTP 403: /, /status of 403/]);
    const learner = new LearnerPage(page);
    const token = await signInAs('video-learner');
    // No report is due for a while, so it is the video itself that is refused.
    await change(request, token, { action: 'slow-reports' });
    await change(request, token, { action: 'short-playback', count: 8 });
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    const address = (await learner.address()) ?? '';
    await change(request, token, { action: 'remove', courseId: COURSE });
    await expect(learner.message('You are no longer enrolled in this course')).toBeVisible({
      timeout: 15_000,
    });
    await expect(learner.video).toHaveCount(0);
    expect((await request.get(address)).status()).toBe(403);
  });

  test('fits a phone held either way, and turning it changes nothing', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await page.setViewportSize(UPRIGHT);
    await signInAs('video-learner');
    await learner.openCourse(COURSE);
    await learner.button('Play video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(0);
    const address = await learner.address();
    for (const size of [ON_ITS_SIDE, UPRIGHT]) {
      await page.setViewportSize(size);
      await expectNoHorizontalOverflow(page);
      await expect
        .poll(async () => (await learner.video.boundingBox())?.height)
        .toBeLessThan(size.height);
      expect(await learner.isPaused()).toBe(false);
      expect(await learner.address()).toBe(address);
    }
  });
});
