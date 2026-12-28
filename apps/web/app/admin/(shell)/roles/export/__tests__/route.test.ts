// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { callApiFile } from '../../../../../_api/call-file';
import { loadMe } from '../../../../../_api/me';
import { GET } from '../route';

vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/call-file', () => ({ callApiFile: vi.fn() }));

const get = () => GET(new Request('http://web.test/admin/roles/export'));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('admin') });
});

it('passes the complete CSV through without caching it', async () => {
  const file = new TextEncoder().encode('\ufeff"Role"\r\n');
  vi.mocked(callApiFile).mockResolvedValue({ ok: true, data: file.buffer as ArrayBuffer });
  const response = await get();
  expect(callApiFile).toHaveBeenCalledWith({ method: 'GET', path: '/roles/export' });
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('content-disposition')).toBe(
    'attachment; filename="role-assignments.csv"',
  );
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(file);
});

it('checks access to Roles before asking for the file', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('manager') });
  expect((await get()).status).toBe(403);
  expect(callApiFile).not.toHaveBeenCalled();
});

it('passes on a size refusal without sending a file', async () => {
  vi.mocked(callApiFile).mockResolvedValue({
    ok: false,
    failure: { code: 'query_too_broad', status: 400, requestId: null },
  });
  const response = await get();
  expect([response.status, await response.text()]).toEqual([400, '']);
});
