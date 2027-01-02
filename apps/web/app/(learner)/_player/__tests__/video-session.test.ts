import assert from 'node:assert/strict';
import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress, LAUNCH_ID, launchAnswer } from '../../../../test/learning';
import { fakeVideo } from '../../../../test/fake-video';
import { sendProgress, type ClientResult } from '../../_client/learner-api';
import type { ReporterView } from '../reporter';
import { resumeAt } from '../resume-at';
import { LEARNER_CALLS } from '../../_course/calls';
import { startVideoSession, type SessionFlags } from '../video-session';

vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  sendProgress: vi.fn(),
}));

const DONE = '2026-12-05T10:00:00.000Z';
const OTHER_LAUNCH = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';
type Answer = ClientResult<AttemptProgress>;
const ok = (over: Partial<AttemptProgress> = {}): Answer => ({
  ok: true,
  data: attemptProgress(over),
});
const OFFLINE: Answer = { ok: false, failure: { code: 'offline', status: 0, requestId: null } };
const lastBody = () => vi.mocked(sendProgress).mock.calls.at(-1)?.[1];
/** The figures of the last report, without the launch it names and the parts it tells of. */
const lastReport = () => {
  const body = lastBody();
  if (body === undefined) {
    return undefined;
  }
  const { launchId: _launch, seen: _seen, ...figures } = body;
  return figures;
};
const reports = () => vi.mocked(sendProgress).mock.calls.length;
const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};

const sessions: { dispose(): Promise<void> }[] = [];

async function open(launch: LaunchResponse = launchAnswer(), duration = 720) {
  const player = fakeVideo(duration);
  const views: ReporterView[] = [];
  const flags: Partial<SessionFlags> = {};
  const serverTotal = vi.fn(async (): Promise<number | null> => null);
  const session = startVideoSession(player.video, launch, {
    calls: LEARNER_CALLS,
    show: (view) => views.push(view),
    flag: (next) => Object.assign(flags, next),
    serverTotal,
  });
  const { state, fire } = player;
  sessions.push(session);
  return {
    ...player,
    session,
    views,
    flags,
    serverTotal,
    async loaded() {
      state.readyState = 1;
      fire('loadedmetadata');
      await vi.advanceTimersByTimeAsync(0);
      fire('playing');
    },
    /** The video plays for this long, saying where it is four times a second. */
    async play(seconds: number) {
      for (let step = 0; step < seconds * 4; step += 1) {
        state.currentTime += 0.25 * state.playbackRate;
        await vi.advanceTimersByTimeAsync(250);
        fire('timeupdate');
      }
    },
    pause() {
      state.paused = true;
      fire('pause');
    },
    resume() {
      state.paused = false;
      fire('playing');
    },
    seek(to: number) {
      state.seeking = true;
      state.currentTime = to;
      fire('seeking');
      state.seeking = false;
      fire('seeked');
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(sendProgress).mockReset().mockResolvedValue(ok());
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.dispose()));
  vi.useRealTimers();
});

describe('where a video carries on from', () => {
  const at = (resumePositionSeconds: number, over: Partial<LaunchResponse> = {}) =>
    launchAnswer({ resumePositionSeconds, ...over });

  it('is where the learner stopped', () => {
    expect(resumeAt(at(312), 720)).toBe(312);
  });

  it('is the start once the course is completed', () => {
    expect(resumeAt(at(700, { attempt: attemptProgress({ completedAt: DONE }) }), 720)).toBe(0);
  });

  it('is the start when the learner stopped at the very end', () => {
    expect(resumeAt(at(719), 720)).toBe(0);
  });

  it('is the start when the real video is shorter than where the learner stopped', () => {
    expect(resumeAt(at(700), 600)).toBe(0);
  });

  it('is the start when the stored position is only the typed length of a longer video', () => {
    expect(resumeAt(at(720), 1800)).toBe(0);
  });

  it('is where the learner stopped when the browser does not know the length yet', () => {
    expect(resumeAt(at(312), Number.NaN)).toBe(312);
  });
});

describe('a video session', () => {
  it('moves to where the learner stopped and starts playing once the video is known', async () => {
    const player = await open(launchAnswer({ resumePositionSeconds: 312 }));
    await player.loaded();
    expect(player.state.currentTime).toBe(312);
    expect(player.video.play).toHaveBeenCalledTimes(1);
  });

  it('reports the position and the play time on the server’s beat', async () => {
    const player = await open();
    await player.loaded();
    await player.play(30);
    expect(sendProgress).toHaveBeenCalledTimes(1);
    expect(sendProgress).toHaveBeenCalledWith(ATTEMPT_ID, {
      launchId: LAUNCH_ID,
      positionSeconds: 30,
      watchedSeconds: 30,
      seen: [[0, 30]],
    });
  });

  it('names no file for a video at an address', async () => {
    const player = await open();
    await player.loaded();
    await player.play(30);
    expect(lastBody()).not.toHaveProperty('videoId');
  });

  it('names its own launch in every report, so the server can tell an older player apart', async () => {
    const player = await open(launchAnswer({ launchId: OTHER_LAUNCH }));
    await player.loaded();
    await player.play(10);
    player.pause();
    await player.play(30);
    const named = vi.mocked(sendProgress).mock.calls.map(([, body]) => body.launchId);
    expect(named.length).toBeGreaterThan(1);
    expect(new Set(named)).toEqual(new Set([OTHER_LAUNCH]));
  });

  it('sequences reports for a supported launch across session remounts', async () => {
    const launch = launchAnswer({ supportsReportSequence: true });
    const first = await open(launch);
    await first.loaded();
    await first.play(30);
    await first.session.dispose();
    const remounted = await open({ ...launch });
    await remounted.loaded();
    await remounted.play(30);

    const [initial, next] = vi.mocked(sendProgress).mock.calls.map(([, body]) => body);
    expect(reports()).toBe(2);
    assert(typeof initial?.reportSequence === 'number' && next);
    expect(next.reportSequence).toBe(initial.reportSequence + 1);
  });

  it('orders the pause and hide requests even when a rewind does not add watch time', async () => {
    vi.mocked(sendProgress).mockReturnValueOnce(new Promise(() => undefined));
    const player = await open(launchAnswer({ supportsReportSequence: true }));
    await player.loaded();
    await player.play(10);
    player.pause();
    player.seek(2);
    setVisibility('hidden');

    const [paused, hidden] = vi.mocked(sendProgress).mock.calls.map(([, body]) => body);
    expect(reports()).toBe(2);
    assert(typeof paused?.reportSequence === 'number' && hidden);
    expect(paused).toMatchObject({ positionSeconds: 10, watchedSeconds: 10 });
    expect(hidden).toMatchObject({ positionSeconds: 2, watchedSeconds: 10 });
    expect(hidden.reportSequence).toBe(paused.reportSequence + 1);
  });

  it('counts on from the play time the server had at launch', async () => {
    const launch = launchAnswer({ attempt: attemptProgress({ timeSpentSeconds: 100 }) });
    const player = await open(launch);
    await player.loaded();
    await player.play(30);
    expect(lastReport()?.watchedSeconds).toBe(130);
  });

  it('reports at once on pause', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.pause();
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
  });

  it('adds no play time for seeking forward, but reports the new position', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.seek(600);
    await player.play(5);
    player.pause();
    expect(lastReport()).toEqual({ positionSeconds: 605, watchedSeconds: 15 });
  });

  it('counts a part watched again after seeking back', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.seek(0);
    await player.play(10);
    player.pause();
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 20 });
  });

  it('tells which parts were played, each once', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.seek(600);
    await player.play(5);
    player.seek(0);
    await player.play(10);
    player.pause();
    expect(lastBody()).toMatchObject({
      watchedSeconds: 25,
      seen: [
        [0, 10],
        [600, 605],
      ],
    });
  });

  it('is not held back when the video is a little shorter than its author said', async () => {
    const launch = launchAnswer();
    const content = { ...launch.content, durationSeconds: 21 } as LaunchResponse['content'];
    const player = await open({ ...launch, content }, 19.5);
    await player.loaded();
    await player.play(19.5);
    // A browser says it paused before it says it ended.
    player.pause();
    player.fire('ended');
    await vi.advanceTimersByTimeAsync(0);
    expect(lastBody()).toMatchObject({ watchedSeconds: 19.5, seen: [[0, 21]] });
  });

  it('counts real time at double speed, and says the speed is faster than normal', async () => {
    const player = await open();
    await player.loaded();
    player.state.playbackRate = 2;
    player.fire('ratechange');
    await player.play(10);
    player.pause();
    expect(lastReport()).toEqual({ positionSeconds: 20, watchedSeconds: 10 });
    expect(player.flags.fast).toBe(true);
  });

  it('stops saying so once the speed is normal again', async () => {
    const player = await open();
    await player.loaded();
    player.state.playbackRate = 2;
    player.fire('ratechange');
    player.state.playbackRate = 1;
    player.fire('ratechange');
    expect(player.flags.fast).toBe(false);
  });

  it('adds nothing for buffering', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.fire('waiting');
    await vi.advanceTimersByTimeAsync(20_000);
    player.resume();
    await player.play(5);
    player.pause();
    expect(lastReport()?.watchedSeconds).toBe(15);
  });
});

describe('a tab that is hidden, asleep or going away', () => {
  it('reports at once when the tab is hidden', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    setVisibility('hidden');
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
  });

  it('keeps counting a video that plays on in a hidden tab', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    setVisibility('hidden');
    await player.play(10);
    player.pause();
    expect(lastReport()?.watchedSeconds).toBe(20);
  });

  it('reports at once when the page is going away', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    window.dispatchEvent(new Event('pagehide'));
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
  });

  async function pausedOffline() {
    const player = await open();
    await player.loaded();
    await player.play(10);
    vi.mocked(sendProgress).mockResolvedValueOnce(OFFLINE);
    player.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(player.views.at(-1)?.retrying).toBe(true);
    return player;
  }

  it('retries an offline pause just once when hiding and leaving together', async () => {
    const player = await pausedOffline();
    vi.mocked(sendProgress).mockResolvedValueOnce(ok({ timeSpentSeconds: 10 }));
    setVisibility('hidden');
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(5000);

    expect(reports()).toBe(2);
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
    expect(player.views.at(-1)).toMatchObject({ waiting: false, retrying: false });
  });

  it('saves a later seek during a retry even if the older answer fails last', async () => {
    const player = await pausedOffline();
    const retry = Promise.withResolvers<Answer>();
    vi.mocked(sendProgress)
      .mockReturnValueOnce(retry.promise)
      .mockResolvedValueOnce(ok({ timeSpentSeconds: 10 }));
    window.dispatchEvent(new Event('online'));
    player.seek(2);
    setVisibility('hidden');
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    retry.resolve(OFFLINE);
    await vi.advanceTimersByTimeAsync(5000);

    expect(reports()).toBe(3);
    expect(lastReport()).toEqual({ positionSeconds: 2, watchedSeconds: 10 });
    expect(player.views.at(-1)).toMatchObject({ waiting: false, retrying: false });
  });

  it('reports nothing on leaving a video that never played', async () => {
    const player = await open();
    setVisibility('hidden');
    window.dispatchEvent(new Event('pagehide'));
    await player.session.dispose();
    expect(sendProgress).not.toHaveBeenCalled();
  });

  it('adds only what played when the laptop slept between two position updates', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    vi.setSystemTime(Date.now() + 3_600_000);
    player.state.currentTime += 0.25;
    player.fire('timeupdate');
    player.pause();
    expect(lastReport()?.watchedSeconds).toBe(10.25);
  });

  it('asks the server where the attempt stands when the tab is shown again, and takes a higher total', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.pause();
    player.serverTotal.mockResolvedValue(300);
    setVisibility('hidden');
    setVisibility('visible');
    await vi.advanceTimersByTimeAsync(0);
    player.resume();
    await player.play(30);
    player.pause();
    expect(lastReport()?.watchedSeconds).toBe(330);
  });

  it('tries a failed report at once when the browser is online again', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(OFFLINE).mockResolvedValueOnce(OFFLINE);
    const player = await open();
    await player.loaded();
    await player.play(30);
    await player.play(2);
    const before = reports();
    window.dispatchEvent(new Event('online'));
    expect(reports()).toBe(before + 1);
    expect(player.views.at(-1)?.retrying).toBe(true);
  });
});

describe('what a session tells the page', () => {
  it('passes on the server’s answer', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ progress: 0.25, timeSpentSeconds: 30 }));
    const player = await open();
    await player.loaded();
    await player.play(30);
    expect(player.views.at(-1)?.server.progress).toBe(0.25);
  });

  it('passes on a completion that arrives while the video still plays, then reports no more', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ progress: 1, completedAt: DONE }));
    const player = await open();
    await player.loaded();
    await player.play(30);
    expect(player.views.at(-1)?.server.completedAt).toBe(DONE);
    expect(player.state.paused).toBe(false);
    await player.play(120);
    player.pause();
    expect(sendProgress).toHaveBeenCalledTimes(1);
  });

  it('says the video ended', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.state.ended = true;
    player.fire('ended');
    expect(player.flags.ended).toBe(true);
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
  });

  it('says the video cannot be played when it fails before anything loaded', async () => {
    const player = await open();
    player.fire('error');
    expect(player.flags.broken).toBe('cannot_play');
  });

  it('says the video was interrupted when it fails part of the way through', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.fire('error');
    expect(player.flags.broken).toBe('interrupted');
  });

  it('loads the video again from where it broke', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    player.fire('error');
    player.session.reload();
    expect(player.video.load).toHaveBeenCalledTimes(1);
    player.state.currentTime = 0;
    await player.loaded();
    expect(player.state.currentTime).toBe(10);
    expect(player.flags.broken).toBeNull();
  });

  it('says the video is slow after 15 seconds with nothing loaded, until it loads', async () => {
    const player = await open();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(player.flags.slow).toBe(true);
    await player.loaded();
    expect(player.flags.slow).toBe(false);
  });
});

describe('letting go of a session', () => {
  it('pauses and saves when another tab takes the course over', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    await player.session.release();
    expect(player.video.pause).toHaveBeenCalled();
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
  });

  it('saves the last stretch when the page is left, and then listens to nothing', async () => {
    const player = await open();
    await player.loaded();
    await player.play(10);
    await player.session.dispose();
    expect(lastReport()).toEqual({ positionSeconds: 10, watchedSeconds: 10 });
    await player.play(60);
    player.pause();
    window.dispatchEvent(new Event('pagehide'));
    expect(sendProgress).toHaveBeenCalledTimes(1);
  });
});

describe('playing again after a pause', () => {
  it('asks the server at once after a long one: the course may have been opened elsewhere', async () => {
    const player = await open();
    await player.loaded();
    await player.play(5);
    player.pause();
    await vi.advanceTimersByTimeAsync(60_000);
    const before = reports();
    player.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(reports()).toBe(before + 1);
  });

  it('keeps to the beat after a short one', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ timeSpentSeconds: 5 }));
    const player = await open();
    await player.loaded();
    await player.play(5);
    player.pause();
    await vi.advanceTimersByTimeAsync(2000);
    const before = reports();
    player.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(reports()).toBe(before);
  });

  it('carries on beat by beat after asking', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ timeSpentSeconds: 5 }));
    const player = await open();
    await player.loaded();
    await player.play(5);
    player.pause();
    await vi.advanceTimersByTimeAsync(60_000);
    const before = reports();
    player.resume();
    await player.play(31);
    expect(reports()).toBe(before + 2);
  });
});

describe('an API from before the parts of a video', () => {
  const REFUSED: Answer = {
    ok: false,
    failure: { code: 'validation_failed', status: 400, requestId: 'r1' },
  };
  const bodies = () => vi.mocked(sendProgress).mock.calls.map(([, body]) => body);
  /** Refuses the field, as an API that does not know it. */
  const old = () =>
    vi
      .mocked(sendProgress)
      .mockImplementation(async (_id, body) => (body.seen === undefined ? ok() : REFUSED));

  it('gets the same report again without them, and every later one without them', async () => {
    old();
    const player = await open();
    await player.loaded();
    await player.play(60);
    const figures = { launchId: LAUNCH_ID, positionSeconds: 30, watchedSeconds: 30 };
    expect(bodies()).toStrictEqual([
      { ...figures, seen: [[0, 30]] },
      figures,
      { ...figures, positionSeconds: 60, watchedSeconds: 60 },
    ]);
    expect(player.views.every(({ stopped, retrying }) => stopped === null && !retrying)).toBe(true);
  });

  it('keeps the same supported sequence when retrying a report without parts', async () => {
    old();
    const launch = launchAnswer({ launchId: OTHER_LAUNCH, supportsReportSequence: true });
    const player = await open(launch);
    await player.loaded();
    await player.play(60);
    const [first, unsequenced, withoutSeen, next] = bodies();
    expect(reports()).toBe(4);
    assert(typeof first?.reportSequence === 'number' && unsequenced && withoutSeen && next);
    expect(unsequenced.reportSequence).toBeUndefined();
    expect(withoutSeen.reportSequence).toBe(first.reportSequence);
    expect(withoutSeen.seen).toBeUndefined();
    expect(next.reportSequence).toBe(first.reportSequence + 1);
  });

  it('keeps seen ranges when an older server refuses the sequence during an update', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(REFUSED);
    const player = await open(launchAnswer({ supportsReportSequence: true }));
    await player.loaded();
    await player.play(60);

    const [reported, fallback, next] = bodies();
    expect(reports()).toBe(3);
    assert(typeof reported?.reportSequence === 'number' && fallback && next);
    expect(fallback.reportSequence).toBeUndefined();
    expect(fallback.seen).toEqual(reported.seen);
    expect(next.reportSequence).toBe(reported.reportSequence + 1);
    expect(next.seen).toBeDefined();
  });

  it('stops the player as before when it refuses the report without them too', async () => {
    vi.mocked(sendProgress).mockResolvedValue(REFUSED);
    const player = await open();
    await player.loaded();
    await player.play(90);
    expect(reports()).toBe(2);
    expect(player.views.at(-1)?.stopped).toEqual({ code: 'validation_failed', requestId: 'r1' });
  });

  it.each([
    ['not_enrolled', 403],
    ['launch_superseded', 409],
    ['unauthenticated', 401],
  ])('is not what any other refusal means: %s is sent once', async (code, status) => {
    vi.mocked(sendProgress).mockResolvedValue({
      ok: false,
      failure: { code, status, requestId: null },
    });
    const player = await open();
    await player.loaded();
    await player.play(30);
    expect(reports()).toBe(1);
    expect(player.views.at(-1)?.stopped?.code).toBe(code);
  });

  it('is not what a lost connection means: the parts are sent again', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(OFFLINE);
    const player = await open();
    await player.loaded();
    await player.play(35);
    expect(bodies()).toHaveLength(2);
    expect(bodies().every(({ seen }) => seen !== undefined)).toBe(true);
  });
});
