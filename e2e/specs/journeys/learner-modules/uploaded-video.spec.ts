import { expect, test } from '../../../fixtures/learner';
import { change, stored } from '../../../helpers/learning';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = MODULE_COURSES.filmed;
const LESSON = itemId('filmed', 2);
const PATH = `/courses/${COURSE}/items/${LESSON}`;

test.describe('a lesson that plays an uploaded video', () => {
  test('shows a frame of its file, plays, and is done at the share that was set', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('video-learner');
    await learner.open(PATH);

    await test.step('the frame counts nothing', async () => {
      await expect(learner.still).toHaveAttribute('data-shown', 'true');
      expect(await learner.still.getAttribute('src')).toContain(`/items/${LESSON}/preview`);
      expect((await stored(request, token, LESSON)).calls.launch).toBe(0);
      await expectTouchTarget(learner.button('Play video'), 'Play video');
      await expectSound(page);
    });
    await test.step('it plays from this site', async () => {
      await learner.button('Play video').click();
      await expect.poll(() => learner.position()).toBeGreaterThan(1);
      expect(await learner.address()).toMatch(/^\/learner-api\/media\/videos\/[\w-]+$/);
      await expect(learner.itemCompleted).toHaveCount(0);
      await expectSound(page);
    });
    await test.step('and is done after a tenth of it', async () => {
      await expect(learner.itemCompleted).toBeVisible({ timeout: 20_000 });
      await expect
        .poll(async () => (await stored(request, token, LESSON)).attempt?.completedAt ?? null)
        .not.toBeNull();
      await expectSound(page);
    });
  });

  test('opens where the learner stopped', async ({ page, request, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('video-learner');
    await learner.open(PATH);
    await learner.button('Play video').click();
    await learner.seekTo(30);
    await expect.poll(() => learner.position()).toBeGreaterThan(31);
    await learner.pause();
    await expect
      .poll(async () => (await stored(request, token, LESSON)).attempt?.positionSeconds)
      .toBeGreaterThan(30);
    await learner.open(PATH);
    await learner.button(/^(Play|Resume|Continue)/).click();
    await expect.poll(() => learner.position()).toBeGreaterThan(29);
  });

  test('keeps the progress of who is in the middle when its file is replaced, and starts again', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('video-learner');
    const attempt = async () => (await stored(request, token, LESSON)).attempt;
    await learner.open(PATH);
    await learner.button('Play video').click();
    await learner.seekTo(30);
    await expect.poll(() => learner.position()).toBeGreaterThan(32);
    await learner.pause();
    // The report of the pause is the last one: until it is in, the progress still grows.
    const at = await learner.position();
    await expect.poll(async () => (await attempt())?.positionSeconds).toBeGreaterThan(at - 0.1);
    const before = await attempt();
    expect(before?.progress).toBeGreaterThan(0);
    expect(before?.completedAt).toBeNull();

    await change(request, token, { action: 'replace-file', courseId: LESSON });
    await learner.open(PATH);
    await learner.button(/^(Play|Resume|Continue)/).click();
    await expect.poll(() => learner.position()).toBeGreaterThan(0);
    expect(await learner.position()).toBeLessThan(20);
    // Progress never goes down. What was seen of the old file counts for nothing in the new one.
    const after = await attempt();
    expect(after).toMatchObject({ progress: before?.progress, completedAt: null });
    expect(after?.videoId).not.toBe(before?.videoId);
    await expect(learner.itemCompleted).toHaveCount(0);
    await expect(learner.itemCompleted).toBeVisible({ timeout: 20_000 });
    // All of the share was seen in the new file.
    const seen = (await attempt())?.seen ?? [];
    expect(seen.reduce((sum, [from, to]) => sum + to - from, 0)).toBeGreaterThan(4);
  });

  test('stays done for who finished it when its file is replaced', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('video-learner');
    const attempt = async () => (await stored(request, token, LESSON)).attempt;
    await learner.open(PATH);
    await learner.button('Play video').click();
    await expect(learner.itemCompleted).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await attempt())?.completedAt ?? null).not.toBeNull();
    const before = await attempt();

    await change(request, token, { action: 'replace-file', courseId: LESSON });
    await learner.open(PATH);
    await expect(learner.itemCompleted).toBeVisible();
    await learner.button(/^(Play|Watch|Resume|Continue)/).click();
    await expect.poll(() => learner.position()).toBeGreaterThan(0);
    await expect(learner.itemCompleted).toBeVisible();
    const { progress, completedAt } = before!;
    expect(await attempt()).toMatchObject({ progress, completedAt });
  });

  test('goes on over an address that runs out, and starts over with another file', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('video-learner');
    await change(request, token, { action: 'short-playback', count: 8 });
    await learner.open(PATH);
    await learner.button('Play video').click();
    await expect.poll(() => learner.isPaused()).toBe(false);
    const first = await learner.address();
    await learner.seekTo(25);
    await expect.poll(() => learner.address(), { timeout: 12_000 }).not.toBe(first);
    await expect.poll(() => learner.position()).toBeGreaterThan(25);
    await change(request, token, { action: 'replace-file', courseId: LESSON });
    await expect.poll(() => learner.position(), { timeout: 15_000 }).toBeLessThan(20);
    await expect.poll(() => learner.isPaused()).toBe(false);
  });
});
