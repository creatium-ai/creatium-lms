import { expect, it, vi } from 'vitest';
import { stopTracing } from '../stop-tracing.js';

it('does nothing when tracing is off', async () => {
  await expect(stopTracing(undefined)).resolves.toBeUndefined();
});

it('waits until the last spans are sent', async () => {
  const sent = Promise.withResolvers<void>();
  const done = vi.fn();
  const stopping = stopTracing({ shutdown: () => sent.promise }).then(done);
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  sent.resolve();
  await stopping;
  expect(done).toHaveBeenCalledOnce();
});

it('goes on when the collector refuses, or does not answer in time', async () => {
  await stopTracing({ shutdown: () => Promise.reject(new Error('refused')) });
  const before = performance.now();
  await stopTracing({ shutdown: () => new Promise(() => undefined) }, 20);
  expect(performance.now() - before).toBeLessThan(1000);
});
