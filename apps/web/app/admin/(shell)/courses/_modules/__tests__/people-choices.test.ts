import { beforeEach, expect, it, vi } from 'vitest';
import { fetchGroups } from '../../../../../_api/groups';
import { fetchOwnFields } from '../../../../../_api/own-fields';
import { MOST_GROUPS } from '../people';
import { loadPeopleChoices } from '../people-choices';

vi.mock('server-only', () => ({}));
vi.mock('../../../../../_api/groups', () => ({ fetchGroups: vi.fn() }));
vi.mock('../../../../../_api/own-fields', () => ({ fetchOwnFields: vi.fn() }));

const pageOf = (query: string, last: number) => {
  const at = Number(new URLSearchParams(query).get('cursor') ?? 0);
  const limit = Number(new URLSearchParams(query).get('limit'));
  const items = Array.from({ length: limit }, (_, place) => ({
    id: String(at + place),
    name: `Group ${at + place}`,
  }));
  return { ok: true, data: { items, nextCursor: at + limit < last ? String(at + limit) : null } };
};
beforeEach(() => {
  vi.mocked(fetchOwnFields).mockResolvedValue({ ok: true, data: { items: [] } } as never);
});

it.each([
  [MOST_GROUPS, undefined],
  [MOST_GROUPS + 1, true],
])('of %i groups, says whether some are left out: %s', async (count, hasMore) => {
  vi.mocked(fetchGroups).mockImplementation((query) =>
    Promise.resolve(pageOf(query ?? '', count) as never),
  );
  const found = await loadPeopleChoices();
  expect(found?.groups).toHaveLength(MOST_GROUPS);
  expect(found?.hasMore).toBe(hasMore);
});
