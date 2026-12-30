// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../test/lesson-files';
import { MAX_LESSON_FILE_BYTES } from '../lesson-file';
import { forwardLessonFile } from '../lesson-files';

vi.mock('../../_auth/stream-token', () => ({ streamToken: vi.fn() }));

const CHUNK = 64 * 1024;
const LARGE = 8 * 1024 * 1024;
const COMPANY = { 'x-lms-of-the-page': 'pine' };
let server: Server | undefined;

/** A real server in the API's place, which notes how much the browser had given at the first byte. */
async function api(given: () => number, status = 201, body: unknown = aLessonFile()) {
  const seen = { url: '', method: '', headers: {} as IncomingHttpHeaders, bytes: 0, early: -1 };
  server = createServer((req, res) => {
    Object.assign(seen, { url: req.url, method: req.method, headers: req.headers });
    req.on('data', (chunk: Buffer) => {
      seen.early = seen.bytes === 0 ? given() : seen.early;
      seen.bytes += chunk.length;
    });
    req.on('end', () => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((ready) => server?.listen(0, '127.0.0.1', ready));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { seen, context: { token: 'abc.def', baseUrl, company: COMPANY } };
}

/** A browser's request whose body is made only as it is asked for. */
function upload(bytes: number, query = '?fileName=Price+list.pdf', length = bytes) {
  let given = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      await new Promise((later) => setImmediate(later));
      const size = Math.min(CHUNK, bytes - given);
      given += size;
      controller.enqueue(new Uint8Array(size));
      if (given === bytes) {
        controller.close();
      }
    },
  });
  const init = {
    method: 'POST',
    body,
    duplex: 'half',
    headers: { 'content-length': String(length), 'content-type': 'text/html' },
  };
  const request = new Request(`http://lms.test/x${query}`, init as RequestInit);
  return { request, given: () => given };
}

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

describe('passing the file of a lesson on to the API', () => {
  it('sends it as it comes, never all of it at once', async () => {
    const file = upload(LARGE);
    const { seen, context } = await api(file.given);
    expect(await forwardLessonFile(file.request, context)).toEqual({
      ok: true,
      data: aLessonFile(),
    });
    expect([seen.method, seen.url]).toEqual(['POST', '/lesson-files?fileName=Price+list.pdf']);
    expect(seen.bytes).toBe(LARGE);
    expect(seen.early).toBeLessThan(LARGE / 2);
    expect(seen.headers).toMatchObject({
      ...COMPANY,
      authorization: 'Bearer abc.def',
      'content-type': 'application/octet-stream',
      'content-length': String(LARGE),
    });
  });

  it('forwards a validated upload key while preserving the file stream', async () => {
    const key = randomUUID();
    const file = upload(CHUNK, '?fileName=Safety+%26+training.pdf&key=' + key);
    const { seen, context } = await api(file.given);
    expect(await forwardLessonFile(file.request, context)).toMatchObject({ ok: true });
    expect(seen.url).toBe('/lesson-files?fileName=Safety+%26+training.pdf&key=' + key);
    expect(seen.bytes).toBe(CHUNK);
  });

  it('refuses an invalid upload key before sending any bytes', async () => {
    const file = upload(CHUNK, '?fileName=Safety.pdf&key=not-a-uuid');
    const { seen, context } = await api(file.given);
    expect(await forwardLessonFile(file.request, context)).toMatchObject({
      ok: false,
      failure: { code: 'validation_failed', status: 400, paths: ['query.key'] },
    });
    expect(seen.url).toBe('');
    expect(seen.bytes).toBe(0);
  });

  it('gives the code of a refusal, and none of its text', async () => {
    const file = upload(CHUNK);
    const error = { code: 'unsupported_file', message: 'SECRET', requestId: 'req-7' };
    const { context } = await api(file.given, 415, { error });
    const result = await forwardLessonFile(file.request, context);
    expect(result).toMatchObject({ ok: false, failure: { code: 'unsupported_file', status: 415 } });
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });

  it.each([
    ['has no name', upload(CHUNK, ''), 'validation_failed'],
    [
      'is larger than any LMS takes',
      upload(CHUNK, undefined, MAX_LESSON_FILE_BYTES + 1),
      'payload_too_large',
    ],
  ])('sends nothing of a file that %s', async (_, file, code) => {
    const { seen, context } = await api(file.given);
    expect(await forwardLessonFile(file.request, context)).toMatchObject({
      ok: false,
      failure: { code },
    });
    expect(seen.url).toBe('');
  });

  it('says that it is the name, where it is', async () => {
    const file = upload(CHUNK, '');
    const { context } = await api(file.given);
    const failure = { paths: ['query.fileName'] };
    expect(await forwardLessonFile(file.request, context)).toMatchObject({ failure });
  });
});
