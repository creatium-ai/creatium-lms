// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { aVideo } from '../../../../../../test/courses';
import { request, resetRequest } from '../../../../../../test/next-headers';
import { POST } from '../route';

vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);

const API = 'https://api.example.org';
const uploadId = '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11';
const upstream = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  resetRequest();
  request.cookies = { lms_access_token: 'test' };
  upstream.mockReset().mockImplementation(async () => Response.json(aVideo()));
  vi.stubEnv('API_BASE_URL', API);
  vi.stubGlobal('fetch', upstream);
});

const complete = (query = '') =>
  POST(
    new Request(`https://lms.example.org/admin-api/video-uploads/${uploadId}/complete${query}`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
    }),
    { params: Promise.resolve({ uploadId }) },
  );

it.each(['', '?wasPublished=false', '?wasPublished=true'])(
  'passes on what the page showed: "%s"',
  async (query) => {
    expect((await complete(query)).status).toBe(200);
    expect(upstream.mock.calls.map(([url]) => url)).toEqual([
      `${API}/video-uploads/${uploadId}/complete${query}`,
    ]);
  },
);

it.each(['?wasPublished=maybe', '?other=1'])('refuses %s itself', async (query) => {
  expect((await complete(query)).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

it('names what the API refused, and never its words', async () => {
  const details = [{ path: 'wasPublished', message: 'untrusted words' }];
  const error = { code: 'conflict', message: 'untrusted words', details, requestId: 'req-1' };
  upstream.mockImplementation(async () => Response.json({ error }, { status: 409 }));
  const res = await complete('?wasPublished=false');
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({
    error: { code: 'conflict', requestId: 'req-1', paths: ['wasPublished'] },
  });
});
