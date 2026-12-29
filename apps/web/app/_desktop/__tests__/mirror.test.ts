// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { release } from '../release';
import { get, id, files, mirror } from './download-setup';

vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../release', () => ({ release: vi.fn() }));

it.each([
  new Response('bad', { headers: { 'content-length': '3' } }),
  new Response('bad', { status: 500 }),
  Response.redirect('https://other.example.org/file'),
])('refuses a bad mirror response', async (upstream) => {
  mirror.mockResolvedValueOnce(upstream);
  const response = await get();
  expect(response.status).toBe(502);
  expect(await response.text()).toBe('');
  expect(mirror).toHaveBeenCalledTimes(1);
  expect(mirror.mock.calls[0]?.[1]?.redirect).toBe('error');
});

it('does not leak a fetch failure', async () => {
  mirror.mockRejectedValueOnce(new Error('private detail'));
  expect((await get()).status).toBe(502);
});

it('allows one hour per transfer as documented', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  await (await get()).text();
  expect(timeout).toHaveBeenCalledWith(60 * 60_000);
  const guide = readFileSync(join(__dirname, '../../../../../docs/desktop-downloads.md'), 'utf8');
  expect(guide).toMatch(/transfer has one hour/i);
});

it.each(['mo', 'me'])('checks the last chunk %s', async (end) => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.from('de'));
      controller.enqueue(Buffer.from(end));
      controller.close();
    },
  });
  mirror.mockResolvedValueOnce(new Response(body));
  const reader = (await get()).body!.getReader();
  expect((await reader.read()).value).toEqual(Buffer.from('de'));
  if (end === 'mo') {
    expect((await reader.read()).value).toEqual(Buffer.from(end));
    expect((await reader.read()).done).toBe(true);
  } else {
    await expect(reader.read()).rejects.toThrow();
  }
});

it('logs one verification error per release and file', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(release).mockReturnValue({ ...files, version: '2.0.0' });
  for (const platform of ['windows', 'windows', 'apple']) {
    mirror.mockResolvedValueOnce(new Response('test'));
    await expect((await get(platform)).text()).rejects.toThrow();
  }
  expect(log.mock.calls).toEqual([
    ['Desktop file verification failed', '2.0.0', 'Setup.exe'],
    ['Desktop file verification failed', '2.0.0', 'Apple.dmg'],
  ]);
});

it.each(['abc', 'abcde'])('checks the streamed length', async (body) => {
  mirror.mockResolvedValueOnce(new Response(body, { headers: { 'content-length': '4' } }));
  await expect((await get()).text()).rejects.toThrow();
});

it.each(['text/html', '*/*'])('streams and stops on disconnect for %s', async (accept) => {
  const cancel = vi.fn();
  const abort = new AbortController();
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array([1, 2]));
    },
    cancel,
  });
  mirror.mockResolvedValueOnce(new Response(body));
  const response = await get('windows', id, abort.signal, accept);
  const reader = response.body!.getReader();
  expect((await reader.read()).value).toEqual(new Uint8Array([1, 2]));
  abort.abort();
  expect(mirror.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await expect(reader.read()).rejects.toThrow();
  expect(cancel).toHaveBeenCalled();
});

it.each(['test', ''])('explains a failure before the first usable bytes of %j', async (data) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mirror.mockResolvedValueOnce(new Response(data));
  const response = await get('windows', id, undefined, 'text/html');
  expect(response.status).toBe(502);
  expect(response.headers.has('content-disposition')).toBe(false);
  expect(await response.text()).toMatch(/download failed/i);
});
