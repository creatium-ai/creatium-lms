import type { LaunchResponse } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeVideo } from '../../../../test/fake-video';
import { attemptProgress, launchAnswer } from '../../../../test/learning';
import { sendProgress } from '../../_client/learner-api';
import { LEARNER_CALLS } from '../../_course/calls';
import type { ReporterView } from '../reporter';
import { startVideoSession, type SessionFlags, type VideoSession } from '../video-session';

// A single VM worker may have loaded the player with a different API mock.
vi.hoisted(() => vi.resetModules());

vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  sendProgress: vi.fn(),
}));

const sessions: VideoSession[] = [];
const saved = { ok: true, data: attemptProgress() } as const;
const lastReport = () => vi.mocked(sendProgress).mock.calls.at(-1)?.[1];

function open(changes: Partial<LaunchResponse> = {}, cached = false) {
  const player = fakeVideo();
  const flags: Partial<SessionFlags> = {};
  const views: ReporterView[] = [];
  const serverTotal = vi.fn(async (): Promise<number | null> => null);
  if (cached) {
    player.state.readyState = 1;
  }
  const session = startVideoSession(player.video, launchAnswer(changes), {
    calls: LEARNER_CALLS,
    flag: (next) => Object.assign(flags, next),
    show: (view) => views.push(view),
    serverTotal,
  });
  sessions.push(session);
  const pause = () => {
    player.state.paused = true;
    player.fire('pause');
  };
  return { ...player, flags, views, serverTotal, pause };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(sendProgress).mockReset().mockResolvedValue(saved);
});
afterEach(async () => {
  for (const session of sessions.splice(0)) {
    await session.dispose();
  }
  vi.useRealTimers();
});

it('resumes a cached video whose metadata arrived before the player opened', () => {
  const { state } = open({ resumePositionSeconds: 156 }, true);
  expect(state.currentTime).toBe(156);
  expect(state.paused).toBe(false);
});

it('includes time earned elsewhere when Back restores a video from browser history', async () => {
  const { serverTotal, fire, state, pause } = open();
  fire('loadedmetadata');
  fire('playing');
  serverTotal.mockResolvedValue(80);
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await vi.advanceTimersByTimeAsync(1000);
  state.currentTime = 1;
  pause();
  expect(lastReport()).toMatchObject({ watchedSeconds: 81, positionSeconds: 1, seen: [[0, 1]] });
});

it('clears the end notice as soon as the learner replays a skipped section', () => {
  const { state, flags, fire } = open();
  fire('loadedmetadata');
  fire('playing');
  state.currentTime = state.duration;
  state.ended = true;
  fire('ended');
  expect(flags.ended).toBe(true);
  state.ended = false;
  state.currentTime = 45;
  fire('playing');
  expect(flags.ended).toBe(false);
});

it('does not count intermediate positions while the learner drags the playhead', async () => {
  const { fire, state, pause } = open();
  fire('loadedmetadata');
  fire('playing');
  state.seeking = true;
  fire('seeking');
  state.currentTime = 120;
  fire('timeupdate');
  await vi.advanceTimersByTimeAsync(1000);
  state.currentTime = 121;
  fire('timeupdate');
  state.seeking = false;
  fire('seeked');
  await vi.advanceTimersByTimeAsync(1000);
  state.currentTime = 122;
  pause();
  expect(lastReport()).toMatchObject({ watchedSeconds: 1, seen: [[121, 122]] });
});

it('accepts a completion even when it credits less time than the last report', async () => {
  const completedAt = '2026-12-06T10:00:00.000Z';
  const { fire, views, pause } = open({ attempt: attemptProgress({ timeSpentSeconds: 660 }) });
  vi.mocked(sendProgress).mockResolvedValue({
    ok: true,
    data: attemptProgress({ timeSpentSeconds: 650, progress: 1, completedAt }),
  });
  fire('loadedmetadata');
  fire('playing');
  pause();
  await vi.advanceTimersByTimeAsync(0);
  expect(views.at(-1)?.server.completedAt).toBe(completedAt);
  window.dispatchEvent(new Event('pagehide'));
  expect(sendProgress).toHaveBeenCalledTimes(1);
});

it('can save watched sections again on a new launch after an older server rejected them', async () => {
  vi.mocked(sendProgress).mockResolvedValueOnce({
    ok: false,
    failure: { code: 'validation_failed', status: 400, requestId: null },
  });
  const first = open();
  first.fire('loadedmetadata');
  first.fire('playing');
  first.pause();
  await vi.advanceTimersByTimeAsync(0);
  expect(lastReport()).not.toHaveProperty('seen');
  const launchId = '4d5e6f7a-0000-4000-8000-000000000088';
  const next = open({ launchId });
  next.fire('loadedmetadata');
  next.fire('playing');
  await vi.advanceTimersByTimeAsync(1000);
  next.state.currentTime = 1;
  next.pause();
  expect(lastReport()).toMatchObject({ launchId, seen: [[0, 1]] });
});
