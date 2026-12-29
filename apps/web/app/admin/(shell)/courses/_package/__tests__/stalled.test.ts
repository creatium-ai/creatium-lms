// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { zipFile } from '../../../../../../test/zip';
import { runPackage, type PackageState } from '../run';
import type { SendEnd, SendPackage } from '../send';

const FILE = zipFile(['imsmanifest.xml', 'index.html']);
const SECOND = 1000;
const HALF = FILE.size / 2;

/** An upload that waits for the test: `sent` moves it on, `end` answers. */
async function sending() {
  const stop = new AbortController();
  const heard: PackageState[] = [];
  let sent: (bytes: number) => void = () => undefined;
  let answer: (end: SendEnd) => void = () => undefined;
  const send: SendPackage = (_what, onSent) => {
    sent = onSent;
    return new Promise((resolve) => {
      answer = resolve;
    });
  };
  const running = runPackage({
    has: 'nothing',
    into: 'course',
    target: () => Promise.resolve({ courseId: COURSE_ID }),
    file: FILE,
    send,
    now: () => Date.now(),
    signal: stop.signal,
    onChange: (state) => heard.push(state),
  });
  await vi.waitFor(() => expect(heard.at(-1)?.stage.kind).toBe('sending'));
  return {
    stop: () => stop.abort(),
    sent: (bytes: number) => sent(bytes),
    end: async (end: SendEnd) => {
      answer(end);
      await running;
    },
    count: () => heard.length,
    stage: () => heard.at(-1)?.stage,
  };
}

/** Sends for ten seconds at a steady speed, so that there is a time left to show. */
function moveSteadily(upload: Awaited<ReturnType<typeof sending>>): void {
  for (let step = 1; step <= 10; step += 1) {
    vi.advanceTimersByTime(SECOND);
    upload.sent((HALF * step) / 10);
  }
}

describe('a package that stops moving', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('drops the time left after 20 seconds, and says that it stopped after a minute', async () => {
    const upload = await sending();
    moveSteadily(upload);
    expect(upload.stage()).toMatchObject({ secondsLeft: expect.any(Number), isStalled: false });
    vi.advanceTimersByTime(20 * SECOND);
    expect(upload.stage()).toMatchObject({ secondsLeft: null, isStalled: false });
    vi.advanceTimersByTime(39 * SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: false });
    vi.advanceTimersByTime(SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: true, sent: { sentBytes: HALF } });
  });

  it('says so too when nothing was ever sent', async () => {
    const upload = await sending();
    vi.advanceTimersByTime(60 * SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: true, sent: { sentBytes: 0 } });
  });

  it('never says it of a slow line, whose bytes leave in lumps further and further apart', async () => {
    const upload = await sending();
    for (const [step, seconds] of [6, 15, 32, 90, 200].entries()) {
      vi.advanceTimersByTime(seconds * SECOND);
      expect(upload.stage()).toMatchObject({ isStalled: false });
      upload.sent((FILE.size * (step + 1)) / 10);
    }
  });

  it('never waits longer than five minutes to say it, not even after a long stop', async () => {
    const upload = await sending();
    vi.advanceTimersByTime(3600 * SECOND);
    upload.sent(HALF);
    vi.advanceTimersByTime(299 * SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: false });
    vi.advanceTimersByTime(SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: true });
  });

  it('takes it back when bytes move again, with a time left that knows nothing of the pause', async () => {
    const upload = await sending();
    moveSteadily(upload);
    vi.advanceTimersByTime(300 * SECOND);
    upload.sent(HALF + 1);
    expect(upload.stage()).toMatchObject({ secondsLeft: null, isStalled: false });
    vi.advanceTimersByTime(5 * SECOND);
    upload.sent(HALF * 1.5);
    expect(upload.stage()).toMatchObject({ secondsLeft: 6, isStalled: false });
  });

  it('does not count the hours a laptop slept', async () => {
    const upload = await sending();
    moveSteadily(upload);
    // The clock jumps, and a timer that was due rings once.
    vi.setSystemTime(Date.now() + 3 * 3600 * SECOND);
    vi.advanceTimersByTime(5 * SECOND);
    expect(upload.stage()).toMatchObject({ isStalled: false });
  });

  it('says nothing of the kind while the LMS unpacks it', async () => {
    const upload = await sending();
    upload.sent(FILE.size);
    const heard = upload.count();
    vi.advanceTimersByTime(600 * SECOND);
    expect(upload.stage()?.kind).toBe('checking');
    expect(upload.count()).toBe(heard);
  });

  it('stops looking once there is an answer', async () => {
    const upload = await sending();
    upload.sent(HALF);
    await upload.end({ ok: false, code: 'unreachable', problems: [] });
    expect(upload.stage()?.kind).toBe('choosing');
    expect(vi.getTimerCount()).toBe(0);
  });
});
