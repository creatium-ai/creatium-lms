import { PassThrough, Writable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import express, { type Request, type Response } from 'express';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Database } from '@open-lms/db';
import { serveFile } from '../../scorm/content/files.js';
import { newToken } from '../../scorm/content/token.js';
import { STRETCH_BYTES } from '../../videos/range.js';
import { sendMedia } from '../../videos/send-media.js';
import { memoryMediaStore } from '../memory-multipart.js';
import { type ObjectStore, type StoredObject } from '../object-store.js';

const settings = {
  origin: 'https://content.test',
  webOrigin: 'https://web.test',
  maxStateBytes: 1,
};
const contentType = 'video/mp4';
const busy = { code: 'too_many_requests', status: 429 };

function response(): Response {
  const sink = new Writable({ write: (_chunk, _encoding, done) => done() });
  return Object.assign(sink, {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    set() {
      return this;
    },
    get: () => undefined,
    setHeader() {},
    setTimeout() {},
  }) as unknown as Response;
}

interface Ask {
  userId?: string;
  method?: string;
  range?: string;
}

function holdNextRead(store: ObjectStore) {
  const { get } = store;
  const opening = Promise.withResolvers<StoredObject>();
  let signal: AbortSignal | undefined;
  store.get = (_key, _range, abort) => {
    store.get = get;
    signal = abort;
    return opening.promise;
  };
  return { ...opening, cancelled: () => signal?.aborted };
}

// Each request has a new address. Storage stays silent until the test sends a byte or breaks it.
function serving(kind: 'video' | 'package', byteSize = 1, check = async () => undefined) {
  const bodies: PassThrough[] = [];
  const answers: { res: Response; done: Promise<unknown> }[] = [];
  const store = memoryMediaStore();
  store.get = async (_key, range) => {
    const body = new PassThrough();
    bodies.push(body);
    const length = range ? range.end - range.start + 1 : byteSize;
    return { body, length, totalLength: byteSize, contentType };
  };
  onTestFinished(async () => {
    answers.forEach(({ res }) => res.destroy());
    await Promise.allSettled(answers.map(({ done }) => done));
  });

  function ask({ userId = 'one', method = 'GET', range }: Ask = {}) {
    const { token } = newToken();
    const res = response();
    const req: Request = Object.assign(Object.create(express.request), {
      method,
      res,
      params: { token, path: [token] },
      headers: { range },
    });
    const file = { userId, storageKey: token, contentType, size: 1, byteSize };
    const files = serveFile({ db: {} as Database, store, settings }, async () => file);
    const done =
      kind === 'video'
        ? sendMedia({ store, file, check }, req, res)
        : Promise.resolve(files(req, res, () => undefined));
    answers.push({ res, done });
    return { res, done };
  }
  return { ask, bodies, store };
}

describe.each([
  ['video', 8],
  ['package', 128],
] as const)('%s streams', (kind, limit) => {
  it('shares the limit across addresses, lets another learner through and waits for a finish', async () => {
    const { ask, bodies } = serving(kind);
    const active = Array.from({ length: limit }, () => ask());
    await setImmediate();
    expect(bodies).toHaveLength(limit);

    const next = ask();
    await setImmediate();
    expect(bodies).toHaveLength(limit);
    const other = ask({ userId: 'two' });
    await setImmediate();
    expect(bodies).toHaveLength(limit + 1);
    bodies[limit].end('a');
    await other.done;

    bodies[0].end('b');
    await active[0].done;
    expect(bodies).toHaveLength(limit + 2);
    bodies[limit + 1].end('c');
    await next.done;
  });

  it('gives back the place on disconnect and skips a waiter that left', async () => {
    const { ask, bodies } = serving(kind);
    const active = Array.from({ length: limit }, () => ask());
    const left = ask();
    const next = ask();
    await setImmediate();
    left.res.destroy();
    await left.done;
    active[0].res.destroy();
    await active[0].done;
    expect(bodies[0].destroyed).toBe(true);
    expect(bodies).toHaveLength(limit + 1);
    bodies[limit].end('a');
    await next.done;
  });

  it('opens no body for HEAD or a refused range, even when full', async () => {
    const { ask, bodies } = serving(kind);
    Array.from({ length: limit }, () => ask());
    const requests = [ask({ method: 'HEAD' }), ask({ range: 'bytes=1-' })];
    await setImmediate();
    expect(bodies).toHaveLength(limit);
    await Promise.all(requests.map(({ done }) => done));
    expect(requests.map(({ res }) => res.statusCode)).toEqual([200, 416]);
  });

  it('cancels a pending open on disconnect and closes a body that arrives late', async () => {
    const { ask, bodies, store } = serving(kind);
    const opening = holdNextRead(store);
    const first = ask();
    Array.from({ length: limit - 1 }, () => ask());
    const next = ask();
    const last = ask();
    await setImmediate();
    first.res.destroy();
    await setImmediate();
    const admitted = bodies.length;
    const body = new PassThrough();
    opening.resolve({ body, length: 1, totalLength: 1, contentType });
    await first.done;
    expect(admitted).toBe(limit);
    expect(opening.cancelled()).toBe(true);
    expect(body.destroyed).toBe(true);
    expect(bodies).toHaveLength(limit);
    bodies[limit - 1].end('a');
    await next.done;
    bodies[limit].end('b');
    await last.done;
  });

  it('counts a pending read and lets the next one through when storage fails', async () => {
    const { ask, bodies, store } = serving(kind);
    const opening = holdNextRead(store);
    const first = ask();
    Array.from({ length: limit - 1 }, () => ask());
    const next = ask();
    await setImmediate();
    const before = bodies.length;
    opening.reject(new Error('storage failed'));
    await expect(first.done).rejects.toThrow();
    expect(before).toBe(limit - 1);
    expect(bodies).toHaveLength(limit);
    bodies[limit - 1].end('a');
    await next.done;
  });

  it('does not report a cancelled read as a storage failure', async () => {
    const { ask, store } = serving(kind);
    const opening = holdNextRead(store);
    const { res, done } = ask();
    await setImmediate();
    res.destroy();
    await setImmediate();
    opening.reject(Object.assign(new Error('Request aborted'), { name: 'AbortError' }));
    await expect(done).resolves.toBeUndefined();
  });

  it('limits both the number waiting and how long they wait without opening storage', async () => {
    const { ask, bodies } = serving(kind);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      Array.from({ length: limit }, () => ask());
      const waiting = Array.from({ length: limit }, () => ask());
      const full = ask().done.catch((err: unknown) => err);
      await setImmediate();
      expect(bodies).toHaveLength(limit);
      expect(await full).toMatchObject(busy);
      const refused = waiting.map(({ done }) => expect(done).rejects.toMatchObject(busy));
      await vi.advanceTimersByTimeAsync(1000);
      await Promise.all(refused);
      expect(bodies).toHaveLength(limit);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('holds the video slot between stretches and stops before another read if the player leaves', async () => {
  const started = Promise.withResolvers<void>();
  const checking = Promise.withResolvers<undefined>();
  const { ask, bodies } = serving('video', STRETCH_BYTES + 1, () => {
    started.resolve();
    return checking.promise;
  });
  const first = ask();
  Array.from({ length: 7 }, () => ask());
  const next = ask({ range: 'bytes=0-0' });
  bodies[0].end(Buffer.alloc(STRETCH_BYTES));
  await started.promise;
  const before = bodies.length;
  first.res.destroy();
  await setImmediate();
  checking.resolve(undefined);
  await first.done;
  expect(before).toBe(8);
  expect(bodies).toHaveLength(9);
  bodies[8].end('a');
  await next.done;
});
