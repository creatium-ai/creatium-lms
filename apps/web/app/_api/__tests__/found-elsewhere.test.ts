import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callApi } from '../call';
import { searchElsewhere } from '../found-elsewhere';

vi.mock('../call', () => ({ callApi: vi.fn() }));

const api = vi.mocked(callApi);
const failure = { code: 'forbidden' as const, status: 403, requestId: null };
const find = (query: string) => searchElsewhere(new URLSearchParams(query));
beforeEach(() => api.mockReset());

describe('the notifications and policies with the words of a learner', () => {
  it('are a few of each, asked as their own pages ask them', async () => {
    const policies = Array.from({ length: 7 }, (_, at) => ({ id: at }));
    api
      .mockResolvedValueOnce({ ok: true, data: { items: ['n'], nextCursor: 'more' } })
      .mockResolvedValueOnce({ ok: true, data: { items: policies } });
    expect(await find('q=+box+')).toEqual({
      ok: true,
      data: { notifications: ['n'], policies: policies.slice(0, 5) },
    });
    expect(api.mock.calls.map(([{ path, query }]) => [path, query])).toEqual([
      ['/me/notifications', { search: 'box', limit: '5' }],
      ['/me/company-policies', { search: 'box' }],
    ]);
  });

  it.each(['', 'q=', 'q=b', `q=${'b'.repeat(101)}`])(
    'are not asked for with "%s"',
    async (query) => {
      expect(await find(query)).toMatchObject({ failure: { code: 'validation_failed' } });
      expect(api).not.toHaveBeenCalled();
    },
  );

  it.each([0, 1])('fail as a whole when list %i does', async (at) => {
    const empty = { ok: true as const, data: { items: [] } };
    const answers = [empty, empty].map((one, index) =>
      index === at ? { ok: false as const, failure } : one,
    );
    answers.forEach((one) => api.mockResolvedValueOnce(one));
    expect(await find('q=box')).toEqual({ ok: false, failure });
  });
});
