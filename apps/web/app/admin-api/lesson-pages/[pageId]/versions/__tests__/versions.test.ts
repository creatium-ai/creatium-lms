// @vitest-environment node
import { PageVersion, PageVersions, SavedPage } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import { callApi } from '../../../../../_api/call';
import { GET as list } from '../route';
import { GET as read } from '../[versionId]/route';
import { POST as restore } from '../[versionId]/restore/route';

vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));

const invoke = vi.mocked(callApi);
const context = { params: Promise.resolve({ pageId: 'one/two', versionId: 'a?b' }) };
const path = '/lesson-pages/one%2Ftwo/versions';
const url = 'https://example.org/admin-api/lesson-pages';
const request = (method: string, site = 'same-origin', body?: string) =>
  new Request(url, {
    method,
    headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    body,
  });

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ ok: true, data: { versions: [] } });
});

it('reads a private list and one version through their own schemas', async () => {
  const answer = await list(request('GET'), context);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(await answer.json()).toEqual({ versions: [] });
  expect(invoke).toHaveBeenCalledWith({ method: 'GET', path, shape: PageVersions });
  await read(request('GET'), context);
  expect(invoke).toHaveBeenCalledWith({ method: 'GET', path: path + '/a%3Fb', shape: PageVersion });
});

it('passes the revision and preserves a concurrent edit refusal', async () => {
  const failure = { code: 'page_changed' as const, status: 409, requestId: null };
  invoke.mockResolvedValue({ ok: false, failure });
  const response = await restore(request('POST', 'same-origin', '{"revision":4}'), context);
  expect(invoke).toHaveBeenCalledWith({
    method: 'POST',
    path: path + '/a%3Fb/restore',
    shape: SavedPage,
    body: { revision: 4 },
  });
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: { code: 'page_changed', requestId: null } });
});

it('blocks other origins and malformed JSON before forwarding anything', async () => {
  expect((await list(request('GET', 'cross-site'), context)).status).toBe(403);
  expect((await read(request('GET', 'cross-site'), context)).status).toBe(403);
  expect((await restore(request('POST', 'cross-site'), context)).status).toBe(403);
  expect((await restore(request('POST', 'same-origin', '{'), context)).status).toBe(400);
  expect(invoke).not.toHaveBeenCalled();
});
