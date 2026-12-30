import type { Stretch } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress, COURSE_ID, LAUNCH_ID, playback } from '../../../../test/learning';
import { itemAnswer, ITEMS } from '../../../../test/outline';
import { previewCalls } from '../calls';
import { PreviewProgress } from '../progress';

const LESSON = ITEMS.objections;
const FIRST = '5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a01';
const SECOND = '5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a02';

const fetched = vi.fn<typeof fetch>();
/** The lesson plays this file from now on. It is done at 90 percent. */
const plays = (videoId: string, durationSeconds: number) =>
  fetched.mockImplementation(async () => {
    const { content } = itemAnswer();
    return Response.json(
      itemAnswer({
        item: { id: LESSON, title: 'A lesson' },
        attempt: attemptProgress({ progress: 0, completedAt: null }),
        content: { ...content, durationSeconds } as never,
        playback: playback({ videoId }),
      }),
    );
  });
const report = (videoId: string, seen: Stretch[], watchedSeconds: number) => ({
  ...{ launchId: LAUNCH_ID, videoId, seen, watchedSeconds },
  positionSeconds: seen.at(-1)?.[1] ?? 0,
});

beforeEach(() => void vi.stubGlobal('fetch', fetched.mockReset()));
afterEach(() => void vi.unstubAllGlobals());

/** A preview that has shown half of a video of 720 seconds, when another one takes its place. */
async function halfSeen() {
  const calls = previewCalls(new PreviewProgress(), COURSE_ID);
  plays(FIRST, 720);
  await calls.launchItem(COURSE_ID, LESSON);
  const half = await calls.sendProgress(LESSON, report(FIRST, [[0, 360]], 360));
  expect(half).toMatchObject({ data: { progress: 0.5, completedAt: null } });
  plays(SECOND, 200);
  return calls;
}

it('counts a new video from its start, by its own length, while the player stays open', async () => {
  const calls = await halfSeen();
  expect(await calls.renewPlayback(LESSON, LAUNCH_ID)).toMatchObject({
    data: { videoId: SECOND },
  });

  const begun = await calls.sendProgress(LESSON, report(SECOND, [[0, 20]], 380));
  expect(begun).toMatchObject({ data: { progress: 0.5, completedAt: null } });
  const done = await calls.sendProgress(LESSON, report(SECOND, [[0, 180]], 540));
  expect(done).toMatchObject({ data: { progress: 0.9, completedAt: expect.any(String) } });
});

it('counts nothing for a late report of the video before', async () => {
  const calls = await halfSeen();
  await calls.renewPlayback(LESSON, LAUNCH_ID);

  const late = await calls.sendProgress(LESSON, report(FIRST, [[0, 700]], 700));
  expect(late).toMatchObject({ data: { progress: 0.5, completedAt: null } });
});

it('starts a new video from its beginning when the lesson is opened again', async () => {
  const calls = await halfSeen();
  const again = await calls.launchItem(COURSE_ID, LESSON);
  expect(again).toMatchObject({ data: { resumePositionSeconds: 0, attempt: { progress: 0.5 } } });
  const begun = await calls.sendProgress(LESSON, report(SECOND, [[0, 20]], 380));
  expect(begun).toMatchObject({ data: { completedAt: null } });
});

it('keeps what was seen when only the address of the same video is new', async () => {
  const calls = await halfSeen();
  plays(FIRST, 720);
  await calls.renewPlayback(LESSON, LAUNCH_ID);
  const more = await calls.sendProgress(LESSON, report(FIRST, [[360, 650]], 650));
  expect(more).toMatchObject({ data: { completedAt: expect.any(String) } });
});
