// @vitest-environment node
import { expect, it, vi } from 'vitest';
import type { ApiResult } from '../../_api/call';
import { savedFile } from '../saved-file';

const HEADERS = {
  'content-type': 'application/zip',
  'content-disposition': 'attachment; filename="Fire safety.zip"',
  'content-security-policy': "default-src 'none'",
  'x-powered-by': 'the API',
};
const context = { params: Promise.resolve({ id: 'c1' }) };
const asked = (method = 'GET', site = 'same-origin') =>
  new Request('http://lms.test/file', { method, headers: { 'sec-fetch-site': site } });
const good = async (): Promise<ApiResult<Response>> => ({
  ok: true,
  data: new Response('PK', { headers: HEADERS }),
});
const instead = ({ id }: { id: string }, code: string) => `/courses/${id}?why=${code}`;

it('hands the bytes on under the name the API gave, kept nowhere', async () => {
  const answer = await savedFile(good, instead)(asked(), context);
  expect(await answer.text()).toBe('PK');
  expect(Object.fromEntries(answer.headers)).toMatchObject({
    'content-type': 'application/zip',
    'content-disposition': HEADERS['content-disposition'],
    'content-security-policy': "default-src 'none'",
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  expect(answer.headers.has('x-powered-by')).toBe(false);
});

it('holds nothing back until the whole file is there', async () => {
  const cancel = vi.fn();
  const endless = new ReadableStream({
    pull: (to) => to.enqueue(new Uint8Array(1024)),
    cancel,
  });
  const open = async () => ({ ok: true, data: new Response(endless) }) as const;
  const answer = await savedFile(open, instead)(asked(), context);
  const reader = answer.body!.getReader();
  expect((await reader.read()).value?.length).toBe(1024);
  await reader.cancel();
  // Whoever stops the download stops the reading behind it too.
  expect(cancel).toHaveBeenCalledOnce();
});

it('goes to a page that can say why there is no file', async () => {
  const failure = { code: 'payload_too_large', status: 413, requestId: null } as const;
  const refused = savedFile(async () => ({ ok: false, failure }), instead);
  const answer = await refused(asked(), context);
  expect(answer.status).toBe(303);
  expect(answer.headers.get('location')).toBe('/courses/c1?why=payload_too_large');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const broken = savedFile(() => Promise.reject(new Error('no')), instead);
  expect((await broken(asked(), context)).headers.get('location')).toBe(
    '/courses/c1?why=unexpected',
  );
});

it('asks for no file for HEAD, nor for another site', async () => {
  const open = vi.fn(good);
  expect((await savedFile(open, instead)(asked('HEAD'), context)).status).toBe(405);
  expect((await savedFile(open, instead)(asked('GET', 'cross-site'), context)).status).toBe(403);
  expect(open).not.toHaveBeenCalled();
});
