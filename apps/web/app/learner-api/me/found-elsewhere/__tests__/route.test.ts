import { beforeEach, expect, it, vi } from 'vitest';
import { searchElsewhere } from '../../../../_api/found-elsewhere';
import { GET } from '../route';

vi.mock('../../../../_api/found-elsewhere', () => ({ searchElsewhere: vi.fn() }));
const context = { params: Promise.resolve({}) };
const ask = (site: string) =>
  GET(new Request('https://example.org/?q=box', { headers: { 'sec-fetch-site': site } }), context);
beforeEach(() => vi.mocked(searchElsewhere).mockReset());

it('answers this site only, and nothing keeps the answer', async () => {
  const data = { notifications: [], policies: [] };
  vi.mocked(searchElsewhere).mockResolvedValue({ ok: true, data });
  expect((await ask('cross-site')).status).toBe(403);
  expect(searchElsewhere).not.toHaveBeenCalled();
  const answer = await ask('same-origin');
  expect(await answer.json()).toEqual(data);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(vi.mocked(searchElsewhere).mock.calls[0]?.[0].get('q')).toBe('box');
});
