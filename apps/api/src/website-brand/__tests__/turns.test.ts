import { describe, expect, it, vi } from 'vitest';
import { TooBusy, turns } from '../turns.js';

const soon = () => new Promise((resolve) => setTimeout(resolve));

/** Work that is done when the test says so. */
function works() {
  const started: string[] = [];
  const ends = new Map<string, () => void>();
  const work = (name: string) => () =>
    new Promise<string>((resolve) => {
      started.push(name);
      ends.set(name, () => resolve(name));
    });
  return { started, work, end: (name: string) => ends.get(name)?.() };
}

describe('taking turns', () => {
  it('lets one more of the same company wait, and goes past it for another', async () => {
    const inTurn = turns(2, 8);
    const { started, work, end } = works();
    const first = inTurn('a', work('a1'));
    const second = inTurn('a', work('a2'));
    await expect(inTurn('a', work('a3'))).rejects.toBeInstanceOf(TooBusy);
    const other = inTurn('b', work('b1'));
    await soon();
    expect(started).toEqual(['a1', 'b1']);
    end('a1');
    await first;
    await soon();
    expect(started).toEqual(['a1', 'b1', 'a2']);
    end('a2');
    end('b1');
    await expect(Promise.all([second, other])).resolves.toEqual(['a2', 'b1']);
  });

  it('forgets who has gone while waiting', async () => {
    const inTurn = turns(1, 1);
    let end = () => {};
    const first = inTurn('a', () => new Promise<void>((resolve) => (end = resolve)));
    const gone = new AbortController();
    const work = vi.fn(() => Promise.resolve());
    const waiting = inTurn('a', work, gone.signal);
    gone.abort();
    await expect(waiting).rejects.toBeInstanceOf(TooBusy);
    await expect(inTurn('b', work, gone.signal)).rejects.toBeInstanceOf(TooBusy);
    expect(work).not.toHaveBeenCalled();
    const next = inTurn('a', () => Promise.resolve('next'));
    end();
    await first;
    expect(await next).toBe('next');
  });

  it('refuses more than may wait', async () => {
    const inTurn = turns(1, 1);
    const { work, end } = works();
    const first = inTurn('a', work('a'));
    const second = inTurn('b', work('b'));
    await expect(inTurn('c', work('c'))).rejects.toBeInstanceOf(TooBusy);
    end('a');
    await first;
    await soon();
    end('b');
    await second;
  });

  it('goes on after work that failed', async () => {
    const inTurn = turns(1, 1);
    await expect(inTurn('a', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    await expect(inTurn('a', () => Promise.resolve('done'))).resolves.toBe('done');
  });
});
