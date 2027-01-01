import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type LogEntry } from '../../http/request-context.js';
import { ensureBucket, prepareBucket } from '../bucket.js';
import { startStorageSweeps } from '../sweeps.js';

let server: Server | undefined;
afterEach(() => {
  server?.close();
  server?.closeAllConnections();
});

/** A file store that answers each method with one status, and remembers what it was asked. */
async function storeAnswering(statuses: Record<string, number | 'hold'>) {
  const asked: string[] = [];
  const closed = vi.fn();
  server = createServer((req, res) => {
    asked.push(`${req.method} ${req.url?.replace(/\/?(\?.*)?$/, '')}`);
    const status = statuses[req.method ?? ''];
    if (status === 'hold') {
      res.once('close', closed);
      return;
    }
    res.writeHead(status).end();
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const settings = { endpoint: `http://127.0.0.1:${port}`, bucket: 'lms', region: 'us-east-1' };
  return { asked, closed, settings: { ...settings, anonymous: true } };
}

describe('the bucket at start', () => {
  it('is left alone when it is there', async () => {
    const { asked, settings } = await storeAnswering({ HEAD: 200 });
    await ensureBucket(settings);
    expect(asked).toEqual(['HEAD /lms']);
  });

  it.each([
    ['made when it is missing', 200],
    ['fine when another instance made it first', 409],
  ])('is %s', async (_what, PUT) => {
    const { asked, settings } = await storeAnswering({ HEAD: 404, PUT });
    await ensureBucket(settings);
    expect(asked).toEqual(['HEAD /lms', 'PUT /lms']);
  });

  it('is not made when the store refuses the keys', async () => {
    const { asked, settings } = await storeAnswering({ HEAD: 403 });
    await expect(ensureBucket(settings)).rejects.toThrow();
    expect(asked).toEqual(['HEAD /lms']);
  });
});

describe('waiting for the bucket', () => {
  it.each([
    ['HEAD', ['HEAD /lms']],
    ['PUT', ['HEAD /lms', 'PUT /lms']],
  ] as const)(
    'closes an unanswered %s on stop without retrying or starting sweeps',
    async (method, requests) => {
      const { asked, closed, settings } = await storeAnswering({ HEAD: 404, [method]: 'hold' });
      const log = vi.fn();
      const start = vi.fn(() => []);
      const stop = startStorageSweeps(
        (signal) => prepareBucket(() => ensureBucket(settings, signal), log, { signal }),
        start,
      );
      await vi.waitFor(() => expect(asked).toEqual(requests));
      const stopped = stop();
      await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
      await stopped;
      expect(asked).toEqual(requests);
      expect(start).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    },
  );

  it('makes no attempt if the API already stopped', async () => {
    const ensure = vi.fn(async () => undefined);
    await prepareBucket(ensure, vi.fn(), { signal: AbortSignal.abort() });
    expect(ensure).not.toHaveBeenCalled();
  });

  const failing = (times: number) => {
    let calls = 0;
    const ensure = () =>
      ++calls > times ? Promise.resolve() : Promise.reject(new Error('refused to connect'));
    return { ensure, calls: () => calls };
  };

  it('tries again until the store is up, and says so once', async () => {
    const lines: LogEntry[] = [];
    const store = failing(3);
    await prepareBucket(store.ensure, (line) => lines.push(line), { everyMs: 1 });
    expect(store.calls()).toBe(4);
    expect(lines).toEqual([expect.objectContaining({ error: 'refused to connect' })]);
  });

  it('gives up without taking the API down', async () => {
    const store = failing(9);
    await prepareBucket(store.ensure, () => undefined, { tries: 2, everyMs: 1 });
    expect(store.calls()).toBe(2);
  });

  it('stops waiting as soon as the API is told to stop', async () => {
    const store = failing(9);
    const stopping = new AbortController();
    const waited = prepareBucket(store.ensure, () => undefined, { signal: stopping.signal });
    await vi.waitFor(() => expect(store.calls()).toBe(1));
    stopping.abort();
    await waited;
    expect(store.calls()).toBe(1);
  });
});
