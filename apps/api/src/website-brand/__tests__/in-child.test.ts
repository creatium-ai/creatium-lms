import { describe, expect, it } from 'vitest';
import { inChild } from '../in-child.js';
import { TookTooLong, TooBusy } from '../turns.js';
import { jpeg } from './pictures.js';

const url = 'https://plumfield.example/';
/** Both are longer than any page we fetch, so that each needs more than there is of one thing. */
const TOO_MUCH = {
  time: `<p ${Array.from({ length: 150_000 }, (_one, at) => `a${at}`).join(' ')}>`,
  memory: '<!---->'.repeat(4_000_000),
};

describe('reading beside the server', () => {
  it('stops a running parser when its caller leaves', async () => {
    const caller = new AbortController();
    const result = inChild('page', { url, text: TOO_MUCH.time }, undefined, caller.signal);
    await new Promise((resolve) => setImmediate(resolve));
    caller.abort();
    await expect(result).rejects.toBeInstanceOf(TookTooLong);
  });

  it('brings back what was found', { timeout: 30_000 }, async () => {
    const text = '<link rel="stylesheet" href="/a.css"><style>a{}</style>';
    expect(await inChild('page', { url, text })).toEqual({
      sheets: [`${url}a.css`],
      style: 'a{}\n',
    });
  });

  it.each(['time', 'memory'] as const)(
    'is ended when it takes too much %s, and the server stays free',
    { timeout: 30_000 },
    async (what) => {
      let longest = 0;
      let last = performance.now();
      const beat = setInterval(() => {
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
      }, 20);
      // A fast machine can finish the time fixture within the normal two seconds.
      const maxMs = what === 'time' ? 1 : undefined;
      const found = await inChild('page', { url, text: TOO_MUCH[what] }, maxMs).catch(
        (error: unknown) => error,
      );
      clearInterval(beat);
      // The large input can hit the deadline before the worker runs out of memory on a busy host.
      // A completed parse or any other error is still a failure.
      if (what === 'memory' && !(found instanceof TookTooLong)) {
        expect(found).toBeUndefined();
      } else {
        expect(found).toBeInstanceOf(TookTooLong);
      }
      expect(longest).toBeLessThan(1000);
    },
  );

  it('takes pictures there and back', { timeout: 30_000 }, async () => {
    const photos = [jpeg(1600, 900)];
    const found = await inChild('pictures', { logos: [], photos });
    expect(found?.photos).toEqual([
      expect.objectContaining({ width: 1600, data: photos[0].toString('base64') }),
    ]);
  });

  it('is refused when many wait already, and goes on after them', { timeout: 60_000 }, async () => {
    const text = '<p>';
    const all = await Promise.allSettled(
      Array.from({ length: 12 }, () => inChild('page', { url, text })),
    );
    const refused = all.filter((one) => one.status === 'rejected');
    expect(refused.map(({ reason }) => reason as unknown)).toEqual([
      expect.any(TooBusy),
      expect.any(TooBusy),
    ]);
    expect(await inChild('page', { url, text })).toBeDefined();
  });
});
