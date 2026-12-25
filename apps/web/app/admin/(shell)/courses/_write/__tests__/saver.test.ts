import type { PageDoc } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageCalls } from '../pages-client';
import { RETRY_AFTER_MS, SAVE_AFTER_MS, Saver } from '../saver';
import type { SaveState } from '../write-copy';

const ONE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const TWO = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02';
const says = (text: string): PageDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const kept = (id: string, revision: number) => ({ ok: true as const, data: { id, revision } });
const refused = (code: string, passes = false) => ({ ok: false as const, code, passes });

const calls = { read: vi.fn(), add: vi.fn(), save: vi.fn() };
let states: SaveState[];
let pages: string[];
const saverFor = (page: { id: string; revision: number } | null) =>
  new Saver({
    page,
    calls: calls as unknown as PageCalls,
    onState: (state) => states.push(state),
    onSaved: (id) => pages.push(id),
  });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  states = [];
  pages = [];
  calls.add.mockResolvedValue(kept(ONE, 1));
});
afterEach(() => vi.useRealTimers());

describe('saving while someone writes', () => {
  it('makes a page of the first words, and then writes over it', async () => {
    calls.save.mockResolvedValue(kept(ONE, 2));
    const saver = saverFor(null);
    saver.write(says('H'));
    saver.write(says('Hello'));
    await wait(SAVE_AFTER_MS);
    expect(calls.add.mock.calls).toEqual([[says('Hello')]]);
    saver.write(says('Hello all'));
    expect(await saver.flush()).toBe(true);
    expect(calls.save).toHaveBeenCalledWith({ id: ONE, revision: 1 }, says('Hello all'));
    expect(states.at(-1)).toBe('saved');
  });

  it('sends what was written during a save after it, never beside it', async () => {
    let answer: (value: unknown) => void = () => undefined;
    calls.add.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    calls.save.mockResolvedValue(kept(ONE, 2));
    const saver = saverFor(null);
    saver.write(says('One'));
    await wait(SAVE_AFTER_MS);
    saver.write(says('Two'));
    await wait(SAVE_AFTER_MS);
    expect(calls.save).not.toHaveBeenCalled();
    answer(kept(ONE, 1));
    await wait(0);
    expect(await saver.flush()).toBe(true);
    expect(calls.add).toHaveBeenCalledOnce();
    expect(calls.save.mock.calls.at(-1)?.[1]).toEqual(says('Two'));
  });

  it('writes into a new page when learners are reading the one before', async () => {
    calls.save.mockResolvedValue(refused('conflict'));
    calls.add.mockResolvedValue(kept(TWO, 1));
    const saver = saverFor({ id: ONE, revision: 4 });
    saver.write(says('New'));
    await saver.flush();
    expect(pages).toEqual([TWO]);
    expect(states.at(-1)).toBe('saved');
  });

  it('tries again by itself when no answer came', async () => {
    calls.add.mockResolvedValueOnce(refused('offline', true));
    const saver = saverFor(null);
    saver.write(says('One'));
    expect(await saver.flush()).toBe(false);
    expect(states.at(-1)).toBe('failed');
    await wait(RETRY_AFTER_MS);
    expect(states.at(-1)).toBe('saved');
  });

  it('writes over what someone else saved only when asked to', async () => {
    calls.save.mockResolvedValueOnce(refused('page_changed')).mockResolvedValue(kept(ONE, 8));
    calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 7, doc: says('Theirs') } });
    const saver = saverFor({ id: ONE, revision: 1 });
    saver.write(says('Mine'));
    expect(await saver.flush()).toBe(false);
    expect(states.at(-1)).toBe('changed');
    await saver.keepMine();
    expect(calls.save).toHaveBeenLastCalledWith({ id: ONE, revision: 7 }, says('Mine'));
    expect(states.at(-1)).toBe('saved');
  });

  it('says when a page is too long, and sends nothing', async () => {
    const saver = saverFor(null);
    saver.write(says('a'.repeat(200_001)));
    expect(await saver.flush()).toBe(false);
    expect(states.at(-1)).toBe('too_long');
    expect(calls.add).not.toHaveBeenCalled();
  });
});
