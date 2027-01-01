import type { LearnerNote } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientResult } from '../../_client/learner-api';
import { NoteSaver } from '../note-saver';

const PLACE = { courseId: '00000000-0000-4000-8000-00000000000c' };
const ID = '00000000-0000-4000-8000-000000000001';
const note = (text: string, version = 1): LearnerNote => ({
  id: ID,
  text,
  atSeconds: null,
  version,
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
  course: { id: PLACE.courseId, title: 'Baking', isOpen: true },
  lesson: { id: null, title: 'Baking' },
});
const yes = (data: LearnerNote): ClientResult<LearnerNote> => ({ ok: true, data });
const no = (status: number): ClientResult<LearnerNote> => ({
  ok: false,
  failure: { code: 'x', status, requestId: null },
});

/** What goes with every save. */
const KEEPALIVE = { keepalive: true };

const create = vi.fn();
const change = vi.fn();
const read = vi.fn();
const onKept = vi.fn();
const fresh = () => new NoteSaver(PLACE, null, { create, change, read }, onKept);
const saved = (text = 'First') => new NoteSaver(null, note(text), { create, change, read }, onKept);
const type = (saver: NoteSaver, text: string) => saver.write({ text, atSeconds: null });
const settle = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);
const stateOf = (saver: NoteSaver) => [saver.view().status, saver.view().draft.text];

beforeEach(() => {
  vi.useFakeTimers();
  [create, change, read, onKept].forEach((one) => one.mockReset());
  create.mockImplementation(({ text }: LearnerNote) => Promise.resolve(yes(note(text))));
  change.mockImplementation((_id: string, { text, version }: LearnerNote) =>
    Promise.resolve(yes(note(text, version + 1))),
  );
});
afterEach(() => vi.useRealTimers());

describe('a note that is being written', () => {
  it('is sent once the typing rests, and then only its changes', async () => {
    const saver = fresh();
    type(saver, 'A');
    await settle(500);
    type(saver, 'As');
    await settle(500);
    expect(create).not.toHaveBeenCalled();
    await settle();
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ ...PLACE, text: 'As' });
    type(saver, 'Ask');
    await settle();
    expect(change).toHaveBeenCalledWith(
      ID,
      { text: 'Ask', atSeconds: null, version: 1 },
      KEEPALIVE,
    );
    expect(stateOf(saver)).toEqual(['saved', 'Ask']);
    expect(onKept).toHaveBeenLastCalledWith(note('Ask', 2));
  });

  it('is an id of its own, also where the browser makes none', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) });
    const saver = fresh();
    vi.unstubAllGlobals();
    type(saver, 'A');
    saver.flush();
    expect(create.mock.calls[0]?.[0].id).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('is never sent empty or too long, and is never cut', async () => {
    const saver = fresh();
    type(saver, '   ');
    await settle();
    const long = 'a'.repeat(2001);
    type(saver, long);
    await settle();
    expect(stateOf(saver)).toEqual(['too_long', long]);
    expect(create).not.toHaveBeenCalled();
    const kept = saved();
    type(kept, '');
    await settle();
    expect(kept.view().status).toBe('empty');
    expect(change).not.toHaveBeenCalled();
  });

  it('loses marks nobody sees, which a paste can bring', () => {
    const saver = fresh();
    type(saver, 'one\u000Btwo\u0000\tthree\uD83D 😀');
    expect(saver.view().draft.text).toBe('one\ntwo\tthree 😀');
  });

  it('goes at once when the page is left', () => {
    const saver = fresh();
    type(saver, 'Leaving');
    saver.leave();
    expect(create).toHaveBeenCalledOnce();
  });

  it('sends what was typed while the last words were on their way', async () => {
    let arrive: (result: ClientResult<LearnerNote>) => void = () => undefined;
    create.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    const saver = fresh();
    type(saver, 'One');
    await settle();
    expect(saver.view().behind).toBe(false);
    type(saver, 'One two');
    await settle();
    expect(change).not.toHaveBeenCalled();
    expect(saver.view().behind).toBe(true);
    arrive(yes(note('One')));
    await settle();
    expect(change.mock.calls[0]?.[1]).toMatchObject({ text: 'One two', version: 1 });
    expect(saver.view().behind).toBe(false);
  });
});

describe('without an answer', () => {
  it('tries again by itself, with the same id', async () => {
    create.mockResolvedValueOnce(no(0)).mockResolvedValueOnce(no(503));
    const saver = fresh();
    type(saver, 'Hold on');
    await settle();
    expect(saver.view().status).toBe('retrying');
    await settle(2000);
    await settle(5000);
    expect(create).toHaveBeenCalledTimes(3);
    expect(new Set(create.mock.calls.map(([body]) => body.id)).size).toBe(1);
    expect(saver.view().status).toBe('saved');
  });

  it('knows its own words again when only the answer was lost', async () => {
    change.mockResolvedValueOnce(no(0)).mockResolvedValueOnce(no(409));
    read.mockResolvedValue(yes(note('Mine', 2)));
    const saver = saved();
    type(saver, 'Mine');
    await settle();
    type(saver, 'Mine and more');
    await settle(4000);
    expect(saver.view()).toMatchObject({ theirs: null, status: 'saved' });
    expect(change).toHaveBeenLastCalledWith(
      ID,
      { text: 'Mine and more', atSeconds: null, version: 2 },
      KEEPALIVE,
    );
  });
});

describe('what passes by itself', () => {
  it('knows its own words after two lost answers', async () => {
    change.mockResolvedValueOnce(no(0)).mockResolvedValueOnce(no(0)).mockResolvedValueOnce(no(409));
    read.mockResolvedValue(yes(note('Mine', 2)));
    const saver = saved();
    type(saver, 'Mine');
    await settle();
    type(saver, 'Mine and');
    await settle();
    type(saver, 'Mine and more');
    await settle(4000);
    expect(saver.view()).toMatchObject({ theirs: null, status: 'saved' });
    expect(change.mock.lastCall?.[1]).toMatchObject({ text: 'Mine and more', version: 2 });
  });

  it('waits while a company moves in, and does not say there are too many notes', async () => {
    const moving = { code: 'move_finishing', status: 409, requestId: null };
    create.mockResolvedValueOnce({ ok: false, failure: moving });
    const saver = fresh();
    type(saver, 'Hold on');
    await settle();
    expect(saver.view().status).toBe('retrying');
    await settle(2000);
    expect(saver.view().status).toBe('saved');
  });
});

describe('a note that was changed in another tab', () => {
  async function conflict() {
    change.mockResolvedValueOnce(no(409));
    read.mockResolvedValue(yes(note('Theirs', 4)));
    const saver = saved();
    type(saver, 'Mine');
    await settle();
    return saver;
  }

  it('shows both, and sends nothing until the person chose', async () => {
    const saver = await conflict();
    expect(saver.view()).toMatchObject({ status: 'changed', theirs: { text: 'Theirs' } });
    type(saver, 'Mine too');
    await settle(60_000);
    expect(change).toHaveBeenCalledOnce();
  });

  it('keeps both, one after the other', async () => {
    const saver = await conflict();
    saver.keepBoth();
    await settle();
    expect(change.mock.calls[1]?.[1]).toMatchObject({ text: 'Theirs\n\nMine', version: 4 });
    expect(stateOf(saver)).toEqual(['saved', 'Theirs\n\nMine']);
  });

  it('takes the other one when asked', async () => {
    const saver = await conflict();
    saver.useTheirs();
    await settle();
    expect(stateOf(saver)).toEqual(['saved', 'Theirs']);
    expect(change).toHaveBeenCalledOnce();
  });

  it('keeps both by itself when the field is gone before that is known', async () => {
    change.mockResolvedValueOnce(no(409));
    read.mockResolvedValue(yes(note('Theirs', 4)));
    const saver = saved();
    type(saver, 'Mine');
    saver.leave();
    await settle();
    expect(change.mock.calls[1]?.[1]).toMatchObject({ text: 'Theirs\n\nMine', version: 4 });
  });
});

describe('a field that is left before the person chose', () => {
  it('writes the words again when the note was deleted elsewhere', async () => {
    change.mockResolvedValueOnce(no(404));
    const saver = saved();
    type(saver, 'Mine');
    await settle();
    saver.leave();
    await settle();
    expect(create.mock.calls).toMatchObject([[{ ...PLACE, text: 'Mine' }, KEEPALIVE]]);
    expect(create.mock.calls[0]?.[0].id).not.toBe(ID);
  });

  it('does so too when that is known only after it was left', async () => {
    change.mockResolvedValueOnce(no(404));
    const saver = saved();
    type(saver, 'Mine');
    saver.leave();
    await settle();
    expect(create.mock.calls).toMatchObject([[{ text: 'Mine' }, KEEPALIVE]]);
  });

  it('writes nothing when the person left it deleted', async () => {
    change.mockResolvedValueOnce(no(404));
    const saver = saved();
    type(saver, 'Mine');
    await settle();
    saver.letGo();
    saver.leave();
    await settle(60_000);
    expect(create).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledOnce();
  });

  it('keeps two notes when both are too long for one', async () => {
    const [theirs, mine] = ['t'.repeat(1500), 'm'.repeat(1500)];
    change.mockResolvedValueOnce(no(409));
    read.mockResolvedValue(yes(note(theirs, 4)));
    const saver = saved();
    type(saver, mine);
    await settle();
    expect(saver.view().status).toBe('changed');
    saver.leave();
    await settle();
    expect(change).toHaveBeenCalledOnce();
    expect(create.mock.calls).toMatchObject([[{ ...PLACE, text: mine }, KEEPALIVE]]);
  });
});

describe('a field that is left with too much for one note', () => {
  const sent = () => create.mock.calls.map(([body]) => body.text);
  const ids = () => create.mock.calls.map(([body]) => body.id);
  const leaveWith = (saver: NoteSaver, text: string) => {
    type(saver, text);
    expect(saver.view().status).toBe('too_long');
    saver.leave();
  };

  it('saves 2,001 characters as two notes of the same moment', async () => {
    create.mockImplementation(({ text, atSeconds }: LearnerNote) =>
      Promise.resolve(yes({ ...note(text), atSeconds })),
    );
    const saver = fresh();
    saver.write({ text: 'a'.repeat(2001), atSeconds: 7 });
    saver.leave();
    await settle();
    expect(create.mock.calls).toMatchObject([
      [{ ...PLACE, text: 'a'.repeat(2000), atSeconds: 7 }, KEEPALIVE],
      [{ ...PLACE, text: 'a', atSeconds: 7 }, KEEPALIVE],
    ]);
    expect(new Set(ids()).size).toBe(2);
    expect(onKept).toHaveBeenCalledTimes(2);
    expect(saver.view().status).toBe('saved');
  });

  it('saves three parts one after the other, with every word', async () => {
    const text = 'word '.repeat(1000);
    leaveWith(fresh(), text);
    expect(create).toHaveBeenCalledOnce();
    await settle();
    expect(sent()).toHaveLength(3);
    expect(sent().join('')).toBe(text);
  });

  it('puts the first part in the note that was changed', async () => {
    leaveWith(saved(), `${'a'.repeat(2000)}b`);
    await settle();
    expect(change.mock.calls).toMatchObject([
      [ID, { text: 'a'.repeat(2000), version: 1 }, KEEPALIVE],
    ]);
    expect(create.mock.calls).toMatchObject([[{ ...PLACE, text: 'b' }, KEEPALIVE]]);
  });

  it('tries a part without an answer again, as the same note', async () => {
    create
      .mockImplementationOnce(({ text }: LearnerNote) => Promise.resolve(yes(note(text))))
      .mockResolvedValueOnce(no(503));
    const saver = fresh();
    leaveWith(saver, `${'a'.repeat(2000)}${'b'.repeat(2000)}c`);
    await settle();
    expect(saver.view().status).toBe('retrying');
    await settle(2000);
    expect(sent()).toEqual(['a'.repeat(2000), 'b'.repeat(2000), 'b'.repeat(2000), 'c']);
    expect(ids()[2]).toBe(ids()[1]);
    expect(saver.view().status).toBe('saved');
  });

  it('keeps all that is left when a part is refused', async () => {
    create
      .mockImplementationOnce(({ text }: LearnerNote) => Promise.resolve(yes(note(text))))
      .mockResolvedValueOnce(no(409));
    const saver = fresh();
    leaveWith(saver, `${'a'.repeat(2000)}${'b'.repeat(2000)}c`);
    await settle(60_000);
    expect(create).toHaveBeenCalledTimes(2);
    expect(stateOf(saver)).toEqual(['full', `${'b'.repeat(2000)}c`]);
  });

  it('goes on after the request that was on its way', async () => {
    const saver = fresh();
    type(saver, 'First');
    saver.flush();
    type(saver, 'a'.repeat(2001));
    saver.leave();
    await settle();
    expect(sent()).toEqual(['First', 'a']);
    expect(change.mock.calls).toMatchObject([[ID, { text: 'a'.repeat(2000) }, KEEPALIVE]]);
  });
});

describe('no text is sent without an end', () => {
  const MOST = 6;
  const wordsIn = (text: string) => text.replace(/\s/g, '');
  /** A server that keeps a text in its own way. After too many requests it takes no more. */
  const serverThat = (keeps: (text: string) => string) => {
    const answer = ({ text, version = 0 }: Partial<LearnerNote>) => {
      const isTooMany = create.mock.calls.length + change.mock.calls.length > MOST;
      return Promise.resolve(isTooMany ? no(400) : yes(note(keeps(text ?? ''), version + 1)));
    };
    create.mockImplementation(answer);
    change.mockImplementation((_id: string, body: LearnerNote) => answer(body));
  };
  const SERVERS: [string, (text: string) => string][] = [
    ['keeps it as it is', (text) => text],
    ['leaves out blanks around it', (text) => text.trim()],
    ['writes line ends in another way', (text) => text.replaceAll('\n', '\r\n')],
    ['writes letters in another way', (text) => text.normalize('NFC')],
  ];
  const TEXTS: [string, string][] = [
    ['2,500 blanks and a word', `${' '.repeat(2500)}end`],
    ['1,500 blanks and 600 letters', ' '.repeat(1500) + 'a'.repeat(600)],
    ['blanks between two parts', `${'a'.repeat(1990)}${' '.repeat(2600)}end`],
    ['blanks at the end', `${'a'.repeat(2000)}${' '.repeat(2600)}`],
    ['only blanks', ' '.repeat(5000)],
    ['empty lines', `${'\n'.repeat(2500)}one\n\n${'\r\n'.repeat(2500)}two\r`],
    ['blanks of other kinds', `${'\u00A0\u3000\t\uFEFF\u2028'.repeat(500)}end`],
    ['a blank nobody sees, which counts as a letter', `${'\u200B'.repeat(2500)}end`],
    ['letters with marks', `${'e\u0301'.repeat(1500)} end`],
    ['a short text between blanks', ' \n one \n '],
  ];

  describe.each(SERVERS)('to a server that %s', (_server, keeps) => {
    it.each(TEXTS)('%s', async (_text, text) => {
      serverThat(keeps);
      for (const [saver, before] of [
        [fresh(), ''],
        [saved(), 'First'],
      ] as const) {
        create.mockClear();
        change.mockClear();
        type(saver, text);
        saver.leave();
        await settle(60_000);
        const sent = [...change.mock.calls.map(([, body]) => body), ...create.mock.calls.flat()]
          .map(({ text: words }) => words)
          .filter((words) => words !== undefined);
        expect(sent.length).toBeLessThanOrEqual(MOST / 2);
        expect(new Set(sent).size).toBe(sent.length);
        expect(wordsIn(sent.join(''))).toBe(wordsIn(text));
        expect(['saved', 'idle', before && 'empty']).toContain(saver.view().status);
      }
    });
  });

  it('sends a note once more when an older try of it was kept', async () => {
    create.mockResolvedValueOnce(no(0)).mockResolvedValueOnce(yes(note('One')));
    const saver = fresh();
    type(saver, 'One');
    await settle();
    type(saver, 'One two');
    await settle(60_000);
    expect(change.mock.calls.map(([, { text }]) => text)).toEqual(['One two']);
    expect(saver.view().status).toBe('saved');
  });

  it('knows that words wait behind a part that is on its way', () => {
    create.mockReturnValue(new Promise(() => undefined));
    const saver = fresh();
    type(saver, 'a'.repeat(2001));
    saver.leave();
    expect(saver.view().behind).toBe(true);
  });
});

describe('a refusal', () => {
  it.each([
    [409, 'full'],
    [404, 'closed'],
    [401, 'signed_out'],
    [400, 'failed'],
  ])('of a new note with %s is %s, with the words still there', async (status, said) => {
    create.mockResolvedValueOnce(no(status));
    const saver = fresh();
    type(saver, 'My words');
    await settle();
    expect(stateOf(saver)).toEqual([said, 'My words']);
  });

  it('of a note deleted elsewhere lets it be written once more, as a new one', async () => {
    change.mockResolvedValueOnce(no(404));
    const saver = saved();
    type(saver, 'Back');
    await settle();
    expect(saver.view().status).toBe('deleted');
    saver.saveAgain();
    await settle();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ ...PLACE, text: 'Back' });
    expect(create.mock.calls[0]?.[0].id).not.toBe(ID);
  });
});
