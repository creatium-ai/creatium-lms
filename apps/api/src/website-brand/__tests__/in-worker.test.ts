import { describe, expect, it } from 'vitest';
import { inWorker, TooBusy } from '../in-worker.js';

const url = 'https://plumfield.example/';
/** Longer than any page we fetch: nothing else keeps a worker busy for so long. */
const SLOW = `<p ${Array.from({ length: 2_000_000 }, (_one, at) => `a${at}`).join(' ')}>`;

describe('reading beside the server', () => {
  it('brings back what was found', { timeout: 30_000 }, async () => {
    const text = '<link rel="stylesheet" href="/a.css"><style>a{}</style>';
    expect(await inWorker('page', { url, text })).toEqual({
      sheets: [`${url}a.css`],
      styles: ['a{}'],
    });
  });

  it(
    'is ended when it takes too much, and the server stays free',
    { timeout: 30_000 },
    async () => {
      let longest = 0;
      let last = performance.now();
      const beat = setInterval(() => {
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
      }, 20);
      const found = await inWorker('page', { url, text: SLOW });
      clearInterval(beat);
      expect(found).toBeUndefined();
      expect(longest).toBeLessThan(1000);
    },
  );

  it('is refused when many wait already, and goes on after them', { timeout: 60_000 }, async () => {
    const text = '<p>';
    const all = await Promise.allSettled(
      Array.from({ length: 12 }, () => inWorker('page', { url, text })),
    );
    const refused = all.filter((one) => one.status === 'rejected');
    expect(refused.map(({ reason }) => reason as unknown)).toEqual([
      expect.any(TooBusy),
      expect.any(TooBusy),
    ]);
    expect(await inWorker('page', { url, text })).toBeDefined();
  });
});
