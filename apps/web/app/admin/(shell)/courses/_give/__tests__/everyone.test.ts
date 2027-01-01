// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGroupMembers } from '../../../../../_api/groups';
import { fetchMembers } from '../../../../../_api/org-units';
import { fetchPeople } from '../../../../../_api/people';
import { findEveryone } from '../everyone';

vi.mock('../../../../../_api/groups', () => ({ fetchGroupMembers: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchMembers: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../../../../../_api/course-modules', () => ({ WAS_PUBLISHED: 'body.wasPublished' }));

const ID = '11111111-1111-4111-8111-111111111111';
const LIST = { kind: 'list', q: null, status: null, role: null };
const row = (id: string, status = 'active', displayName: string | null = `Name ${id}`) => ({
  ...{ id, status, displayName, email: `${id}@example.test` },
});
const page = (items: object[], nextCursor: string | null = null) =>
  ({ ok: true, data: { items, nextCursor } }) as never;
const hundred = (at: number, status?: string) =>
  Array.from({ length: 100 }, (_, n) => row(`p${at}-${n}`, status));

beforeEach(() => vi.resetAllMocks());

describe('everyone of a list', () => {
  it('reads every page of the same filter, and leaves out who is deactivated', async () => {
    vi.mocked(fetchPeople)
      .mockResolvedValueOnce(page([row('a'), row('b', 'deactivated')], 'more'))
      .mockResolvedValueOnce(page([row('a'), row('c', 'invited', null)]));
    expect(await findEveryone({ ...LIST, q: 'ana', role: 'manager' })).toEqual({
      kind: 'people',
      people: [
        { id: 'a', name: 'Name a' },
        { id: 'c', name: 'c@example.test' },
      ],
    });
    const asked = vi.mocked(fetchPeople).mock.calls.map(([query]) => new URLSearchParams(query));
    expect(asked.map((query) => query.get('cursor'))).toEqual([null, 'more']);
    for (const query of asked) {
      expect(query.get('q')).toBe('ana');
      // A manager of one team counts as one in this list too.
      expect(query.get('role')).toBe('any_manager');
      expect(query.get('limit')).toBe('100');
    }
  });

  it('takes 500 and stops as soon as there are more', async () => {
    let at = 0;
    vi.mocked(fetchPeople).mockImplementation(async () => {
      at += 1;
      return page(hundred(at), at === 5 ? null : 'more');
    });
    expect(await findEveryone(LIST)).toMatchObject({ kind: 'people', people: { length: 500 } });
    at = 10;
    vi.mocked(fetchPeople).mockClear();
    expect(await findEveryone(LIST)).toEqual({ kind: 'too_many' });
    expect(fetchPeople).toHaveBeenCalledTimes(6);
  });

  it('does not read past deactivated people for ever', async () => {
    vi.mocked(fetchPeople).mockResolvedValue(page(hundred(0, 'deactivated'), 'more'));
    expect(await findEveryone(LIST)).toEqual({ kind: 'too_many' });
    expect(fetchPeople).toHaveBeenCalledTimes(20);
  });

  it('gives nobody when one page could not be read', async () => {
    vi.mocked(fetchPeople)
      .mockResolvedValueOnce(page([row('a')], 'more'))
      .mockResolvedValueOnce({ ok: false, kind: 'forbidden' } as never);
    expect(await findEveryone(LIST)).toEqual({ kind: 'forbidden' });
  });
});

it('reads the people of a group', async () => {
  vi.mocked(fetchGroupMembers).mockResolvedValue(page([row('a')]));
  expect(await findEveryone({ kind: 'group', id: ID })).toMatchObject({ kind: 'people' });
  expect(fetchGroupMembers).toHaveBeenCalledExactlyOnceWith(ID, 'limit=100');
});

it('reads the people of a team, and of those inside it when they are shown', async () => {
  vi.mocked(fetchMembers).mockResolvedValue(page([row('a')]));
  expect(await findEveryone({ kind: 'team', id: ID, below: true })).toMatchObject({
    people: [{ id: 'a' }],
  });
  expect(fetchMembers).toHaveBeenCalledExactlyOnceWith(ID, { descendants: true, limit: 100 });
});

it.each([null, {}, { kind: 'group', id: '../people' }, { kind: 'all' }])(
  'asks nothing for %o',
  async (from) => {
    expect(await findEveryone(from)).toMatchObject({ kind: 'failed' });
    expect(fetchGroupMembers).not.toHaveBeenCalled();
  },
);
