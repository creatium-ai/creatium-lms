import type { Group } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGroups } from '../../../../../../_api/groups';
import { findHandGroups } from '../find-hand';

vi.mock('../../../../../../_api/groups', () => ({ fetchGroups: vi.fn() }));

const NOW = '2026-12-21T10:00:00.000Z';
const group = (id: string, source = 'manual'): Group => ({
  id,
  name: `Group ${id}`,
  description: null,
  source,
  memberCount: 0,
  createdAt: NOW,
  updatedAt: NOW,
});
const answer = (items: Group[], nextCursor: string | null = null) =>
  vi.mocked(fetchGroups).mockResolvedValue({ ok: true, data: { items, nextCursor } });

beforeEach(() => vi.mocked(fetchGroups).mockReset());

describe('finding a group to add people to', () => {
  it('asks the API for those made by hand only, so a page is full', async () => {
    answer([group('a')], 'more');
    expect(await findHandGroups('', null)).toEqual({
      kind: 'found',
      items: [{ id: 'a', name: 'Group a' }],
      next: 'more',
    });
    expect(fetchGroups).toHaveBeenCalledWith('source=manual&limit=20');
  });

  it('also in a search, and from where the page before ended', async () => {
    answer([]);
    await findHandGroups('club', 'more');
    expect(fetchGroups).toHaveBeenCalledWith('q=club&cursor=more&source=manual&limit=20');
  });

  it('offers no synced group when an older API sends one', async () => {
    answer([group('a', 'scim'), group('b')]);
    expect(await findHandGroups('', null)).toMatchObject({ items: [{ id: 'b' }] });
  });

  it('says so when the search failed, and asks nothing for a text that is none', async () => {
    vi.mocked(fetchGroups).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await findHandGroups('club', null)).toEqual({ kind: 'failed' });
    expect(await findHandGroups(7, null)).toEqual({ kind: 'found', items: [], next: null });
    expect(fetchGroups).toHaveBeenCalledTimes(1);
  });
});
