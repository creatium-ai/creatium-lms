// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../test/me';
import { loadMe, type Me, type MeResult } from '../../../_api/me';
import { adminData, type RouteParams } from '../admin-data';

vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));

const read = vi.fn(async (params: URLSearchParams) => ({ read: params.get('q') }));

const get = (me: MeResult): Promise<Response> => {
  vi.mocked(loadMe).mockResolvedValue(me);
  const GET = adminData<object>('people', read, (refusal) => ({ refused: refusal }));
  return GET(new Request('http://web.test/admin/people/data?q=a'));
};

beforeEach(() => vi.clearAllMocks());

describe('data a page of the admin area reads', () => {
  it('is given to a person who may open the page, and never kept by a cache', async () => {
    const response = await get(signedInAs('admin'));
    expect(await response.json()).toEqual({ read: 'a' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each([
    [{ kind: 'signed_out' }, { kind: 'signed_out', requestId: null }],
    [
      { kind: 'error', requestId: 'req-2' },
      { kind: 'error', requestId: 'req-2' },
    ],
    [signedInAs('author'), { kind: 'page_refused', requestId: null }],
  ] as [MeResult, object][])('is not read otherwise: %j', async (me, refused) => {
    const response = await get(me);
    expect(await response.json()).toEqual({ refused });
    expect(read).not.toHaveBeenCalled();
  });
});

describe('the parts of the address of such a route', () => {
  const readOne = vi.fn(
    async (_query: URLSearchParams, _me: Me, params: RouteParams) => (await params).id ?? null,
  );
  const GET = adminData<string | null>('people', readOne, () => 'refused');
  const request = new Request('http://web.test/admin/people/7/export');

  it('reach what it reads', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
    const response = await GET(request, { params: Promise.resolve({ id: '7' }) });
    expect(await response.json()).toBe('7');
  });

  it('are not looked at for a person who is refused', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
    const params = Promise.resolve({ id: '7' });
    const looked = vi.spyOn(params, 'then');
    const response = await GET(request, { params });
    expect(await response.json()).toBe('refused');
    expect(looked).not.toHaveBeenCalled();
    expect(readOne).not.toHaveBeenCalled();
  });

  it('are none for a route without any', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
    expect(await (await GET(request)).json()).toBeNull();
  });
});
