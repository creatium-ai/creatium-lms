import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useTeamPages } from '../useTeamPages';

const asked = { pageSize: 20, signal: new AbortController().signal };
const found = (name: string, next: string | null) =>
  Response.json({ kind: 'found', teams: [{ id: name, name, path: '' }], next });

afterEach(() => vi.unstubAllGlobals());

it('says when there are more teams, and goes on where the page before ended', async () => {
  const fetched = vi
    .fn()
    .mockResolvedValueOnce(found('North', 'second'))
    .mockResolvedValueOnce(found('South', null));
  vi.stubGlobal('fetch', fetched);
  const load = renderHook(() => useTeamPages()).result.current;
  const first = await load({ query: '', page: 1, ...asked });
  expect(first.options.map(({ label }) => label)).toEqual(['All teams', 'North']);
  expect(first.hasMore).toBe(true);
  const last = await load({ query: '', page: 2, ...asked });
  expect(last.options.map(({ label }) => label)).toEqual(['South']);
  expect(last.hasMore).toBe(false);
  expect(fetched).toHaveBeenLastCalledWith('/admin/analytics/teams?q=&after=second', {
    signal: asked.signal,
  });
});

it('fails when the teams could not be read', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ kind: 'failed' })));
  const load = renderHook(() => useTeamPages()).result.current;
  await expect(load({ query: 'a', page: 1, ...asked })).rejects.toThrow();
});

const sales = (digit: string, path = 'North') => ({
  name: 'Sales',
  id: digit.repeat(8) + '-0000-4000-8000-000000000000',
  path,
});

const pageOf = (teams: ReturnType<typeof sales>[], next: string | null = null) =>
  Response.json({ kind: 'found', teams, next });

it('distinguishes synced teams only when both name and displayed path match', async () => {
  const teams = [sales('1'), sales('2'), sales('3', 'South')];
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pageOf(teams)));
  const load = renderHook(() => useTeamPages()).result.current;
  const page = await load({ query: 'Sales', page: 1, ...asked });
  expect(page.options.map(({ label }) => label)).toEqual([
    'Sales (11111111)',
    'Sales (22222222)',
    'Sales',
  ]);
  expect(page.options.map(({ value }) => value)).toEqual(teams.map(({ id }) => id));
  expect(page.options.map(({ description }) => description)).toEqual(['North', 'North', 'South']);
});

it('keeps names distinct even when the short IDs match', async () => {
  const first = sales('1');
  const second = { ...first, id: first.id.slice(0, -1) + '2' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pageOf([first, second])));
  const load = renderHook(() => useTeamPages()).result.current;
  const page = await load({ query: 'Sales', page: 1, ...asked });
  expect(new Set(page.options.map(({ label }) => label)).size).toBe(2);
});

it('recognises siblings across pages and forgets them on a fresh search', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(pageOf([sales('1')], 'more'))
      .mockResolvedValueOnce(pageOf([sales('2')]))
      .mockResolvedValueOnce(pageOf([sales('1')], 'more'))
      .mockResolvedValueOnce(pageOf([sales('1')])),
  );
  const load = renderHook(() => useTeamPages()).result.current;
  const labels = async (page: number, query = 'Sales') =>
    (await load({ query, page, ...asked })).options.map(({ label }) => label);
  expect(await labels(1)).toEqual(['Sales']);
  expect(await labels(2)).toEqual(['Sales (22222222)']);
  expect(await labels(1)).toEqual(['Sales (11111111)']);
  expect(await labels(1, 'Sale')).toEqual(['Sales']);
});

it('drops a later sibling when a refreshed first page no longer has a next page', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(pageOf([sales('1')], 'more'))
      .mockResolvedValueOnce(pageOf([sales('2')]))
      .mockResolvedValueOnce(pageOf([sales('1')])),
  );
  const load = renderHook(() => useTeamPages()).result.current;
  const first = { ...asked, query: 'Sales', page: 1 };
  await load(first);
  await load({ ...first, page: 2 });
  expect((await load(first)).options[0]?.label).toBe('Sales');
});

it('ignores an aborted reply before it can replace the next cursor or team names', async () => {
  const aborted = new AbortController();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(pageOf([sales('1')], 'accepted'))
    .mockResolvedValueOnce(pageOf([sales('2')], 'stale'))
    .mockResolvedValueOnce(pageOf([sales('1')]));
  vi.stubGlobal('fetch', fetch);
  const load = renderHook(() => useTeamPages()).result.current;
  const first = { ...asked, query: 'Sales', page: 1 };
  await load(first);
  const pending = load({ ...first, signal: aborted.signal });
  aborted.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  const next = await load({ ...first, page: 2 });
  expect(fetch).toHaveBeenLastCalledWith('/admin/analytics/teams?q=Sales&after=accepted', {
    signal: asked.signal,
  });
  expect(next.options[0]?.label).toBe('Sales');
});
