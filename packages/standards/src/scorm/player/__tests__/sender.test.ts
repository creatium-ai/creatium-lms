import { describe, expect, it } from 'vitest';
import { type PlayerEvent } from '../answers.js';
import { type Answer, Sender } from '../sender.js';

interface Sent {
  page: number;
  from: number;
  calls: { element: string; value: string }[];
  end: 'commit' | 'finish';
  leaving: boolean;
}

/** A server that keeps count as the real one does; `answers` come first, one per request. */
function player(
  answers: (Answer | Promise<Answer> | 'unreachable')[] = [],
  delay: () => Promise<void> = () => Promise.resolve(),
) {
  const sent: Sent[] = [];
  const events: PlayerEvent[] = [];
  const waits: number[] = [];
  let has = 0;
  let leavingBytes = 0;
  const sender = new Sender({
    page: 3,
    notify: (event) => void events.push(event),
    wait: (milliseconds) => {
      waits.push(milliseconds);
      return delay();
    },
    post: async (body, { leaving }) => {
      // As a browser does: 64 KiB of such requests on their way at a time, or the call fails.
      if (leaving && leavingBytes + body.length > 65_536) {
        throw new TypeError('failed to fetch');
      }
      const commit = { ...(JSON.parse(body) as Omit<Sent, 'leaving'>), leaving };
      sent.push(commit);
      const answer = answers.shift();
      leavingBytes += leaving ? body.length : 0;
      await Promise.resolve();
      leavingBytes -= leaving ? body.length : 0;
      if (answer === 'unreachable') {
        throw new TypeError('failed to fetch');
      }
      if (answer) {
        return answer;
      }
      has = Math.max(has, commit.from + commit.calls.length);
      return { status: 200, applied: has, finished: commit.end === 'finish' };
    },
  });
  const add = (...values: string[]) =>
    values.forEach((value) => sender.add({ element: 'cmi.location', value }));
  return { sender, sent, events, waits, add };
}

/** Lets so many waits pass at once, and holds the ones after them until `goOn`. */
function holdAfter(count: number) {
  const held = Promise.withResolvers<void>();
  let waited = 0;
  const delay = () => {
    waited += 1;
    return waited > count ? held.promise : Promise.resolve();
  };
  return { delay, goOn: held.resolve };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const valuesOf = ({ calls }: Sent) => calls.map((call) => call.value);

describe('once the server counts the course as done', () => {
  const saved = (applied: number, completed: boolean, finished = false): Answer => ({
    status: 200,
    ...{ applied, completed, finished },
  });

  it('says so with that save, and not again', async () => {
    const p = player([saved(1, false), saved(2, true), saved(3, true), saved(3, true, true)]);
    for (const value of ['a', 'b', 'c']) {
      p.add(value);
      p.sender.commit(false);
      await settled();
    }
    p.sender.commit(true);
    await settled();
    expect(p.events).toEqual([
      { event: 'saved' },
      { event: 'saved', completed: true },
      { event: 'saved' },
      { event: 'finished' },
    ]);
  });
});

describe('when the connection comes back', () => {
  it('wakes a failed send once, and starts with the short waits again', async () => {
    const timer = Promise.withResolvers<void>();
    const p = player(['unreachable', 'unreachable'], () => timer.promise);
    p.add('bookmark');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000]);

    p.sender.online();
    p.sender.online();
    await settled();
    expect(p.sent.map(valuesOf)).toEqual([['bookmark'], ['bookmark']]);
    expect(p.waits).toEqual([1_000, 1_000]);
    timer.resolve();
    await settled();
    expect(p.sent).toHaveLength(3);
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
    p.sender.online();
    await settled();
    expect(p.sent).toHaveLength(3);
  });

  it('tries again soon after a long time offline, when the network works a moment later', async () => {
    const { delay, goOn } = holdAfter(5);
    const p = player(Array<'unreachable'>(9).fill('unreachable'), delay);
    p.add('bookmark');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000, 2_000, 5_000, 15_000, 30_000, 30_000]);

    p.sender.online();
    await settled();
    expect(p.waits.slice(6)).toEqual([1_000]);
    goOn();
    await settled();
    expect(p.waits.slice(6)).toEqual([1_000, 2_000, 5_000]);
    expect(p.sent).toHaveLength(10);
    expect(p.events).toEqual([
      { event: 'waiting' },
      { event: 'stopped', reason: 'offline' },
      { event: 'saved' },
    ]);
  });

  it('counts a request that was on its way when the connection came back', async () => {
    const lost = Promise.withResolvers<Answer>();
    const { delay, goOn } = holdAfter(2);
    const p = player(['unreachable', 'unreachable', 'unreachable', lost.promise], delay);
    p.add('bookmark');
    p.sender.commit(false);
    await settled();
    goOn();
    await settled();
    expect(p.waits).toEqual([1_000, 2_000, 5_000]);

    p.sender.online();
    lost.reject(new TypeError('failed to fetch'));
    await settled();
    expect(p.waits).toEqual([1_000, 2_000, 5_000, 1_000]);
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
  });

  it('keeps the longer wait of a busy server that answers after the connection came back', async () => {
    const { delay, goOn } = holdAfter(1);
    const p = player(['unreachable', 'unreachable', { status: 503 }, 'unreachable'], delay);
    p.add('bookmark');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000, 2_000]);

    p.sender.online();
    await settled();
    expect(p.waits.slice(2)).toEqual([5_000]);
    goOn();
    await settled();
    expect(p.waits.slice(2)).toEqual([5_000, 15_000]);
  });

  it.each([429, 503])('keeps the delay requested by HTTP %s', async (status) => {
    const timer = Promise.withResolvers<void>();
    const p = player([{ status }], () => timer.promise);
    p.add('bookmark');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000]);
    p.sender.online();
    await settled();
    expect(p.sent).toHaveLength(1);
    timer.resolve();
    await settled();
    expect(p.sent).toHaveLength(2);
  });

  it('does not overlap a send or send again after terminal refusal', async () => {
    const answer = Promise.withResolvers<Answer>();
    const p = player([answer.promise]);
    p.add('bookmark');
    p.sender.commit(false);
    p.sender.online();
    expect(p.sent).toHaveLength(1);
    answer.resolve({ status: 403, code: 'not_enrolled' });
    await settled();
    p.sender.online();
    expect(p.sent).toHaveLength(1);
    expect(p.events.at(-1)).toMatchObject({ event: 'stopped', reason: 'not_allowed' });
  });
});

describe('sending what the content set', () => {
  it('resumes after a hidden save without waiting for the old retry timer', async () => {
    const timer = Promise.withResolvers<void>();
    const p = player(['unreachable'], () => timer.promise);
    p.add('first');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000]);
    p.sender.leave(false);
    await settled();
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
    p.sender.comeBack();
    p.add('next');
    p.sender.commit(false);
    await settled();
    expect(p.sent.map(valuesOf)).toEqual([['first'], ['first'], ['next']]);
    timer.resolve();
    await settled();
    expect(p.sent).toHaveLength(3);
  });

  it('resumes when the hidden save answers after the next commit', async () => {
    const timer = Promise.withResolvers<void>();
    const hidden = Promise.withResolvers<Answer>();
    const p = player(['unreachable', hidden.promise], () => timer.promise);
    p.add('first');
    p.sender.commit(false);
    await settled();
    expect(p.waits).toEqual([1_000]);
    p.sender.leave(false);
    p.sender.comeBack();
    p.add('next');
    p.sender.commit(false);
    await settled();
    expect(p.sent).toHaveLength(2);

    hidden.resolve({ status: 200, applied: 1 });
    await settled();
    expect(p.sent.map((s) => [s.from, valuesOf(s), s.leaving])).toEqual([
      [0, ['first'], false],
      [0, ['first'], true],
      [1, ['next'], false],
    ]);
    timer.resolve();
    await settled();
    expect(p.sent).toHaveLength(3);
  });

  it('sends each call once, counted from the start of the session', async () => {
    const p = player();
    p.add('a', 'b');
    p.sender.commit(false);
    await settled();
    p.add('c');
    p.sender.commit(false);
    await settled();
    expect(p.sent.map((s) => [s.from, valuesOf(s), s.end])).toEqual([
      [0, ['a', 'b'], 'commit'],
      [2, ['c'], 'commit'],
    ]);
    expect(p.events).toEqual([{ event: 'saved' }, { event: 'saved' }]);
    expect(p.sent.map((s) => s.page)).toEqual([3, 3]);
  });

  it('sends one request at a time, and what came meanwhile after it', async () => {
    const p = player();
    p.add('a');
    p.sender.commit(false);
    p.add('b');
    p.sender.commit(false);
    expect(p.sent).toHaveLength(1);
    await settled();
    expect(p.sent.map(valuesOf)).toEqual([['a'], ['b']]);
  });

  it('finishes with the last call only, once, and sends nothing after', async () => {
    const p = player();
    p.add(...Array.from({ length: 4001 }, (_, index) => String(index)));
    p.sender.commit(true);
    await settled();
    await p.sender.flush();
    expect(p.sent.map((s) => [s.calls.length, s.end])).toEqual([
      [4000, 'commit'],
      [1, 'finish'],
    ]);
    expect(p.events.at(-1)).toEqual({ event: 'finished' });
  });

  it('splits what is larger than the server takes', async () => {
    const p = player();
    p.add(...Array.from({ length: 20 }, () => 'é'.repeat(64_000)));
    p.sender.commit(false);
    await settled();
    expect(p.sent.length).toBeGreaterThan(1);
    p.sent.forEach((s) => expect(Buffer.byteLength(JSON.stringify(s))).toBeLessThan(1_000_000));
    expect(p.sent.flatMap(valuesOf)).toHaveLength(20);
  });
});

const WAITING = { event: 'waiting' };

describe('a server that does not answer', () => {
  it('keeps backing off when the hidden save confirms no new calls', async () => {
    const timer = Promise.withResolvers<void>();
    const p = player(
      ['unreachable', { status: 200, applied: 0 }, 'unreachable'],
      () => timer.promise,
    );
    p.add('first');
    p.sender.commit(false);
    await settled();
    p.sender.leave(false);
    await settled();
    expect(p.sent).toHaveLength(2);
    timer.resolve();
    await settled();
    expect(p.waits).toEqual([1_000, 2_000]);
  });

  it('is asked again with the same calls, more slowly, and the player is told once of each', async () => {
    const p = player(['unreachable', { status: 502 }, 'unreachable', { status: 429 }]);
    p.add('a');
    p.sender.commit(false);
    await settled();
    expect(p.sent.map(valuesOf)).toEqual([['a'], ['a'], ['a'], ['a'], ['a']]);
    expect(p.waits).toEqual([1_000, 2_000, 5_000, 15_000]);
    expect(p.events).toEqual([
      WAITING,
      { event: 'stopped', reason: 'offline' },
      { event: 'saved' },
    ]);
  });
});

describe('work that is saved a part at a time after a failed try', () => {
  const FAILED = { status: 503 };
  const ON_ITS_WAY = { event: 'saved', waiting: true };
  const numbered = (length: number) => Array.from({ length }, (_, index) => String(index));

  it('is not called saved before the last part is: too many calls for one request', async () => {
    const p = player([FAILED]);
    p.add(...numbered(4001));
    p.sender.commit(false);
    await settled();
    expect(p.sent.map((s) => [s.from, s.calls.length])).toEqual([
      [0, 4000],
      [0, 4000],
      [4000, 1],
    ]);
    expect(p.events).toEqual([WAITING, ON_ITS_WAY, { event: 'saved' }]);
  });

  it('is not called saved before the last part is: too large for one request', async () => {
    const p = player([FAILED]);
    p.add(...Array.from({ length: 20 }, () => 'é'.repeat(64_000)));
    p.sender.commit(false);
    await settled();
    const parts = p.sent.length - 1;
    expect(parts).toBeGreaterThan(2);
    const before = Array.from({ length: parts - 1 }, () => ON_ITS_WAY);
    expect(p.events).toEqual([WAITING, ...before, { event: 'saved' }]);
  });

  it('is finished with the last part', async () => {
    const p = player([FAILED]);
    p.add(...numbered(4001));
    p.sender.commit(true);
    await settled();
    expect(p.sent.map((s) => s.end)).toEqual(['commit', 'commit', 'finish']);
    expect(p.events).toEqual([WAITING, ON_ITS_WAY, { event: 'finished' }]);
  });

  it('waits on while the end of the session is still to be sent', async () => {
    const p = player([FAILED]);
    p.add('a');
    p.sender.commit(false);
    while (p.sent.length < 2) {
      await Promise.resolve();
    }
    p.sender.commit(true);
    await settled();
    expect(p.sent.map((s) => s.end)).toEqual(['commit', 'commit', 'finish']);
    expect(p.events).toEqual([WAITING, ON_ITS_WAY, { event: 'finished' }]);
  });

  it('is said to wait once, also when a later part fails', async () => {
    const p = player([FAILED, { status: 200, applied: 4000 }, FAILED]);
    p.add(...numbered(4001));
    p.sender.commit(false);
    await settled();
    expect(p.events).toEqual([WAITING, ON_ITS_WAY, { event: 'saved' }]);
    p.add('more');
    p.sender.commit(false);
    await settled();
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
  });

  it('is told apart from a part that is too much', async () => {
    const refusal = { status: 413, code: 'payload_too_large' };
    const p = player([FAILED, { status: 200, applied: 4000 }, refusal]);
    p.add(...numbered(4001));
    p.sender.commit(false);
    await settled();
    const tooLarge = { event: 'stopped', reason: 'too_large' };
    expect(p.events).toEqual([WAITING, ON_ITS_WAY, tooLarge]);
    p.sender.commit(false);
    await settled();
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
  });

  it('says both when what comes after it is held back as too much', async () => {
    const p = player([FAILED]);
    p.add(...numbered(4001));
    p.sender.commit(false);
    p.add('large');
    p.sender.hold();
    await settled();
    expect(p.events.slice(1)).toEqual([
      WAITING,
      { ...ON_ITS_WAY, unsaved: true },
      { event: 'saved', unsaved: true },
    ]);
  });

  it('counts only what the content committed', async () => {
    const p = player([FAILED]);
    p.add(...numbered(4000));
    p.sender.commit(false);
    p.add('set, not committed');
    await settled();
    expect(p.events).toEqual([WAITING, { event: 'saved' }, { event: 'saved' }]);
  });

  it('is said of nothing when no try failed', async () => {
    const p = player();
    p.add(...numbered(4001));
    p.sender.commit(false);
    await settled();
    expect(p.events).toEqual([{ event: 'saved' }, { event: 'saved' }]);
  });
});

describe('a server that refuses', () => {
  it.each([
    [409, 'launch_superseded', 'superseded'],
    [409, 'conflict', 'ended'],
    [403, 'not_enrolled', 'not_allowed'],
    [404, 'not_found', 'not_allowed'],
    [400, 'validation_failed', 'refused'],
  ])('with %i %s stops the player for good and tells the content', async (status, code, reason) => {
    const p = player([{ status, code }]);
    p.add('a');
    p.sender.commit(false);
    await settled();
    // What it refused is not saved.
    expect(p.events).toEqual([{ event: 'stopped', reason, unsaved: true }]);
    p.add('b');
    expect(() => p.sender.commit(false)).toThrow(reason);
    p.sender.leave(true);
    await p.sender.flush();
    expect(p.sent).toHaveLength(1);
  });
});

describe('content that keeps more than is stored', () => {
  const TOO_LARGE = { event: 'stopped', reason: 'too_large' };
  const SAVED_IN_PART = { event: 'saved', unsaved: true };

  it('still has what it committed before sent, and the rest once a commit fits', async () => {
    const p = player(['unreachable']);
    p.add('a');
    p.sender.commit(false);
    p.add('large');
    p.sender.hold();
    await settled();
    await p.sender.flush();
    expect(p.sent.map(valuesOf)).toEqual([['a'], ['a']]);
    p.add('small');
    p.sender.commit(false);
    await settled();
    expect(p.sent.at(-1)).toMatchObject({ from: 1 });
    expect(p.sent.map(valuesOf).at(-1)).toEqual(['large', 'small']);
    expect(p.events).toEqual([TOO_LARGE, WAITING, SAVED_IN_PART, { event: 'saved' }]);
  });

  it('loses nothing it committed when the server refuses what it set after that', async () => {
    const p = player(['unreachable', { status: 413, code: 'payload_too_large' }]);
    p.add('a');
    p.sender.commit(false);
    p.add('large');
    await settled();
    await p.sender.flush();
    expect(p.sent.map(valuesOf)).toEqual([['a'], ['a', 'large'], ['a']]);
    expect(p.events).toEqual([WAITING, TOO_LARGE, SAVED_IN_PART]);
  });

  it('does not end as if all were saved when only the end of its session is taken', async () => {
    const p = player([{ status: 413, code: 'payload_too_large' }]);
    p.add('a');
    p.sender.commit(true);
    await settled();
    expect(p.sent.map((s) => [valuesOf(s), s.end])).toEqual([
      [['a'], 'finish'],
      [[], 'finish'],
    ]);
    expect(p.events).toEqual([TOO_LARGE, { event: 'finished', unsaved: true }]);
  });

  it('is not said of ordinary content that has set more and not committed it yet', async () => {
    const p = player();
    p.add('a');
    p.sender.commit(false);
    p.add('b');
    await settled();
    expect(p.events[0]).toEqual({ event: 'saved' });
    expect(p.events.every((event) => !('unsaved' in event))).toBe(true);
  });

  it('is asked for no more than once when even that is too much, and can go on', async () => {
    const p = player([{ status: 413, code: 'payload_too_large' }]);
    p.add('a');
    p.sender.commit(false);
    await settled();
    await p.sender.flush();
    expect(p.sent).toHaveLength(1);
    p.sender.commit(false);
    await settled();
    expect(p.events).toEqual([TOO_LARGE, { event: 'saved' }]);
  });

  it('stops for good when not even the end of its session is taken', async () => {
    const refusal = { status: 413, code: 'payload_too_large' };
    const p = player([refusal, refusal]);
    p.add('a');
    p.sender.commit(true);
    await settled();
    expect(p.sent.map((s) => [valuesOf(s), s.end])).toEqual([
      [['a'], 'finish'],
      [[], 'finish'],
    ]);
    expect(p.events).toEqual([TOO_LARGE, { event: 'stopped', reason: 'refused', unsaved: true }]);
  });
});

describe('a page that is going away', () => {
  it('sends all that is not confirmed at once, whatever is already on its way', async () => {
    const p = player();
    p.add('a');
    p.sender.commit(false);
    p.add('b');
    p.sender.leave(true);
    expect(p.sent.map((s) => [s.from, valuesOf(s), s.leaving])).toEqual([
      [0, ['a'], false],
      [0, ['a', 'b'], true],
    ]);
    // The content's own last words come after the page's.
    p.sender.commit(true);
    expect(p.sent.at(-1)).toMatchObject({ from: 0, end: 'finish', leaving: true });
    await settled();
    expect(p.events.filter(({ event }) => event === 'finished')).toHaveLength(1);
  });

  it('stays on its way out when it is told that it is hidden after that', () => {
    const p = player();
    p.sender.leave(true);
    p.sender.leave(false);
    p.add('last');
    p.sender.commit(true);
    expect(p.sent.map((s) => [valuesOf(s), s.end, s.leaving])).toEqual([
      [['last'], 'finish', true],
    ]);
  });

  it('sends what a closing page surely may, then tries the rest, and finishes only with all', () => {
    const p = player();
    p.add('x'.repeat(40_000), 'y'.repeat(40_000));
    p.sender.commit(true);
    p.sent.length = 0;
    p.sender.leave(true);
    expect(p.sent.map((s) => [s.calls.length, s.end, s.leaving])).toEqual([
      [1, 'commit', true],
      [2, 'finish', false],
    ]);
  });

  it('does not ask for nothing when even the first call is too large to be sure of', () => {
    const p = player();
    p.add('x'.repeat(64_000));
    p.sender.leave(true);
    expect(p.sent.map((s) => [s.calls.length, s.leaving])).toEqual([[1, false]]);
  });

  it('still sends the end when what is on its way leaves no room for it', async () => {
    const p = player();
    p.add('x'.repeat(40_000));
    p.sender.leave(true);
    p.add('last');
    p.sender.commit(true);
    expect(p.sent.at(-1)).toMatchObject({ from: 0, end: 'finish', leaving: false });
    expect(p.sent.at(-1)?.calls).toHaveLength(2);
    await settled();
    expect(p.events.at(-1)).toEqual({ event: 'finished' });
  });

  it('goes on as before when it comes back', async () => {
    const p = player(['unreachable']);
    p.add('a');
    p.sender.leave(true);
    await settled();
    p.sender.comeBack();
    p.add('b');
    p.sender.commit(false);
    await settled();
    // Refused as a last word, so it was sent again the ordinary way.
    expect(p.sent.map((s) => [valuesOf(s), s.leaving])).toEqual([
      [['a'], true],
      [['a'], false],
      [['b'], false],
    ]);
    expect(p.events).toEqual([{ event: 'saved' }, { event: 'saved' }]);
  });
});
