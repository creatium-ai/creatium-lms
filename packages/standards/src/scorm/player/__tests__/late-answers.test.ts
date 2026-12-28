import { describe, expect, it } from 'vitest';
import { type PlayerEvent } from '../answers.js';
import { type Answer, Sender } from '../sender.js';

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** A page whose requests the test answers by hand, in any order. `sent` holds them as `from:calls end`. */
function page() {
  const sent: string[] = [];
  const events: PlayerEvent[] = [];
  const waits: (() => void)[] = [];
  const answers: ((answer: Answer | null) => void)[] = [];
  const sender = new Sender({
    page: 1,
    notify: (event) => void events.push(event),
    wait: () => new Promise((resolve) => waits.push(resolve)),
    post: (body) => {
      const { from, calls, end } = JSON.parse(body) as {
        from: number;
        calls: { value: string }[];
        end: string;
      };
      sent.push(`${from}:${calls.map(({ value }) => value).join('')} ${end}`);
      return new Promise((resolve, reject) => {
        answers.push((answer) =>
          answer ? resolve(answer) : reject(new TypeError('failed to fetch')),
        );
      });
    },
  });
  return {
    sender,
    sent,
    events,
    waits,
    set: (...values: string[]) =>
      values.forEach((value) => sender.add({ element: 'cmi.location', value })),
    /** Answers one request, by its place in `sent`; null when it never got through. */
    async answer(request: number, answer: Answer | null) {
      answers[request]!(answer);
      await settled();
    },
  };
}

const FAILED = { status: 503 };
const TOO_MUCH = { status: 413, code: 'payload_too_large' };
const WAITING = { event: 'waiting' };
const TOO_LARGE = { event: 'stopped', reason: 'too_large' };
const saved = (applied: number, finished = false): Answer => ({ status: 200, applied, finished });

/** Commits one call, and hides the tab while that is on its way: both requests carry it. */
function sentTwice(finish: boolean) {
  const p = page();
  p.set('a');
  p.sender.commit(finish);
  p.set(...(finish ? [] : ['b']));
  p.sender.leave(false);
  return p;
}

describe('a request that fails after a later one saved everything', () => {
  it.each([
    ['a server that is busy', FAILED],
    ['no answer at all', null],
  ])('says nothing about work that waits, with %s', async (_, failure) => {
    for (const finish of [true, false]) {
      const p = sentTwice(finish);
      const said = [{ event: finish ? 'finished' : 'saved' }];
      await p.answer(1, saved(2, finish));
      expect(p.events).toEqual(said);
      await p.answer(0, failure);
      expect(p.events).toEqual(said);
      // Nothing is left to try again, so the next work does not wait for it either.
      expect(p.waits).toEqual([]);
    }
  });

  it('is not counted on the way to being offline', async () => {
    const p = page();
    for (const value of ['a', 'b', 'c', 'd']) {
      const first = p.sent.length;
      p.set(value);
      p.sender.commit(false);
      p.set('+');
      p.sender.leave(false);
      await p.answer(first + 1, saved(first + 2));
      await p.answer(first, FAILED);
    }
    expect(p.events).toEqual(Array.from({ length: 4 }, () => ({ event: 'saved' })));
  });

  it('says that work waits when there is some the later one did not carry', async () => {
    const p = sentTwice(false);
    await p.answer(1, saved(2));
    p.set('c');
    p.sender.commit(false);
    await p.answer(0, FAILED);
    expect(p.events).toEqual([{ event: 'saved' }, WAITING]);
    p.waits[0]!();
    await settled();
    expect(p.sent.at(-1)).toBe('2:c commit');
    await p.answer(2, saved(3));
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
  });
});

describe('a request that fails before a later one saves everything', () => {
  it.each([true, false])('takes back that work waits, with finish %s', async (finish) => {
    const p = sentTwice(finish);
    await p.answer(0, FAILED);
    expect(p.events).toEqual([WAITING]);
    await p.answer(1, saved(2, finish));
    const said = [WAITING, { event: finish ? 'finished' : 'saved' }];
    expect(p.events).toEqual(said);
    p.waits[0]!();
    await settled();
    expect(p.sent).toHaveLength(2);
    expect(p.events).toEqual(said);
  });
});

describe('a request that is refused after a later answer', () => {
  it('does not say that work is lost once all of it is saved', async () => {
    const p = sentTwice(false);
    await p.answer(1, saved(2));
    await p.answer(0, { status: 409, code: 'launch_superseded' });
    expect(p.events).toEqual([{ event: 'saved' }, { event: 'stopped', reason: 'superseded' }]);
  });

  it('says that work is lost while some is not saved', async () => {
    const p = sentTwice(false);
    await p.answer(1, saved(2));
    p.set('c');
    p.sender.commit(false);
    await p.answer(0, { status: 409, code: 'launch_superseded' });
    expect(p.events.at(-1)).toEqual({ event: 'stopped', reason: 'superseded', unsaved: true });
  });

  it('does not end the course for the same work refused twice as too much', async () => {
    const p = page();
    p.set('a');
    p.sender.commit(false);
    p.sender.leave(false);
    expect(p.sent).toEqual(['0:a commit', '0:a commit']);
    await p.answer(1, TOO_MUCH);
    await p.answer(0, TOO_MUCH);
    expect(p.events).toEqual([TOO_LARGE]);
    p.set('s');
    p.sender.commit(false);
    await p.answer(2, saved(2));
    expect(p.events.at(-1)).toEqual({ event: 'saved' });
  });

  it('keeps what is committed to be sent when only a longer request was too much, twice', async () => {
    const p = page();
    p.set('a');
    p.sender.commit(false);
    p.set('L');
    await p.answer(0, FAILED);
    p.waits[0]!();
    await settled();
    p.sender.leave(false);
    expect(p.sent.slice(1)).toEqual(['0:aL commit', '0:aL commit']);
    await p.answer(1, TOO_MUCH);
    expect(p.sent.at(-1)).toBe('0:a commit');
    await p.answer(2, TOO_MUCH);
    await p.answer(3, FAILED);
    p.waits[1]!();
    await settled();
    expect(p.sent.at(-1)).toBe('0:a commit');
    await p.answer(4, saved(1));
    expect(p.events).toEqual([WAITING, TOO_LARGE, { event: 'saved', unsaved: true }]);
  });

  it('does not end the course when what it asked for was saved, or refused, before', async () => {
    const p = page();
    p.set('a');
    p.sender.commit(false);
    p.set('L');
    p.sender.leave(false);
    await p.answer(0, saved(1));
    expect(p.sent).toEqual(['0:a commit', '0:aL commit', '1:L commit']);
    await p.answer(2, TOO_MUCH);
    await p.answer(1, TOO_MUCH);
    expect(p.events).toEqual([{ event: 'saved' }, TOO_LARGE]);
    p.set('s');
    p.sender.commit(false);
    expect(p.sent.at(-1)).toBe('1:Ls commit');
  });
});
