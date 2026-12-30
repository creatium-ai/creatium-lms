// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { MAX_PACKAGE_BYTES } from '../../../../../_api/package-kind';
import { putStream } from '../../../../../_api/put-stream';
import { contextOfStream } from '../../../../../_api/stream-context';
import { POST } from '../route';

vi.mock('../../../../../_api/put-stream', () => ({ putStream: vi.fn() }));
vi.mock('../../../../../_api/stream-context', () => ({ contextOfStream: vi.fn() }));

const API = 'https://api.example.org';
const KEY = '5F0C2A52-8F0E-4D5E-9A57-2F1F8F0C0A11';
const query = `?key=${KEY}`;
const context = {
  token: 'fake-token',
  baseUrl: API,
  company: { 'x-lms-of-the-page': 'pine' },
};
const stored = (kind: string) => ({
  id: KEY.toLowerCase(),
  kind,
  title: 'Practice conversation',
  createdAt: '2026-12-22T10:00:00.000Z',
  archivedAt: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(contextOfStream).mockResolvedValue(context);
});

function upload(kind: string, search = query, headers: Record<string, string> = {}) {
  const request = new Request(
    `https://lms.example.org/admin-api/library/package/${kind}${search}`,
    {
      method: 'POST',
      body: 'zip',
      headers: { 'sec-fetch-site': 'same-origin', 'content-length': '3', ...headers },
    },
  );
  return { request, response: POST(request, { params: Promise.resolve({ kind }) }) };
}

it.each(['scorm', 'cmi5'])(
  'streams one authenticated %s upload and decodes its answer',
  async (kind) => {
    const item = stored(kind);
    vi.mocked(putStream).mockResolvedValue(Response.json(item, { status: 201 }));
    const { request, response } = upload(kind);
    const answer = await response;
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual(item);
    expect(putStream).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: `${API}/library-items/packages/${kind}?key=${KEY.toLowerCase()}`,
        method: 'POST',
        body: request.body,
        headers: {
          ...context.company,
          authorization: 'Bearer fake-token',
          accept: 'application/json',
          'content-type': 'application/zip',
          'content-length': '3',
        },
      }),
    );
  },
);

it.each([
  ['video', query],
  ['scorm', ''],
  ['cmi5', '?key=bad'],
  ['scorm', `${query}&key=${KEY}`],
  ['cmi5', `${query}&other=1`],
])('refuses invalid parameters %s %s before forwarding', async (kind, search) => {
  expect((await upload(kind, search).response).status).toBe(400);
  expect(contextOfStream).not.toHaveBeenCalled();
  expect(putStream).not.toHaveBeenCalled();
});

it.each([
  [403, { 'sec-fetch-site': 'cross-site' }],
  [400, { 'content-length': '0' }],
  [413, { 'content-length': String(MAX_PACKAGE_BYTES + 1) }],
] satisfies [number, Record<string, string>][])(
  'refuses an upload with %s before forwarding',
  async (status, headers) => {
    expect((await upload('scorm', query, headers).response).status).toBe(status);
    expect(putStream).not.toHaveBeenCalled();
  },
);

it('requires the current streaming session', async () => {
  vi.mocked(contextOfStream).mockResolvedValue({ ...context, token: null });
  expect((await upload('cmi5').response).status).toBe(401);
  expect(putStream).not.toHaveBeenCalled();
});

it.each(['scorm', 'cmi5'])(
  'rejects malformed and opposite-kind %s answers without retry',
  async (kind) => {
    const other = kind === 'scorm' ? 'cmi5' : 'scorm';
    vi.mocked(putStream)
      .mockResolvedValueOnce(Response.json({ id: KEY }))
      .mockResolvedValueOnce(Response.json(stored(other)));
    expect((await upload(kind).response).status).toBe(500);
    expect((await upload(kind).response).status).toBe(500);
    expect(putStream).toHaveBeenCalledTimes(2);
  },
);

it.each(['scorm', 'cmi5'])('sanitizes a %s refusal and never repeats the upload', async (kind) => {
  const error = { code: 'conflict', requestId: 'req-1', message: 'Private provider detail' };
  vi.mocked(putStream).mockResolvedValue(Response.json({ error }, { status: 409 }));
  const answer = await upload(kind).response;
  expect(answer.status).toBe(409);
  expect(await answer.json()).toEqual({ error: { code: 'conflict', requestId: 'req-1' } });
  expect(putStream).toHaveBeenCalledOnce();
});

it('does not replay an upload after a lost response', async () => {
  vi.mocked(putStream).mockRejectedValue(new Error('Connection closed'));
  const answer = await upload('scorm').response;
  expect(answer.status).toBe(500);
  expect(await answer.json()).toEqual({ error: { code: 'unreachable', requestId: null } });
  expect(putStream).toHaveBeenCalledOnce();
});

it.each(['scorm', 'cmi5'])(
  'keeps the %s package problem code and drops upstream text',
  async (kind) => {
    const error = {
      code: 'package_refused',
      requestId: 'req-1',
      message: 'Private provider detail',
      details: [{ path: 'no_manifest', message: 'Private file detail' }],
    };
    vi.mocked(putStream).mockResolvedValue(Response.json({ error }, { status: 422 }));
    const answer = await upload(kind).response;
    expect(answer.status).toBe(422);
    expect(await answer.json()).toEqual({
      error: { code: 'package_refused', requestId: 'req-1', paths: ['no_manifest'] },
    });
    expect(putStream).toHaveBeenCalledOnce();
  },
);
