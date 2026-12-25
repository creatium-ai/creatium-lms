import { describe, expect, it, vi } from 'vitest';
import { aListedPerson, held } from '../../../../../../test/people';
import { fetchPeople } from '../../../../../_api/people';
import { listHref, parseListState, toApiQuery, type ListState } from '../list-state';
import { loadList, type PersonRow } from '../load';

vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

const FIRST: ListState = { q: null, status: null, role: null, after: null };
const unit = (name: string) => ({ id: aListedPerson().id, name });
const over = (...names: string[]) => ({
  role: 'manager',
  items: names.slice(0, 3).map(unit),
  total: names.length,
});

async function rowOf(person: Parameters<typeof aListedPerson>[0]): Promise<PersonRow> {
  vi.mocked(fetchPeople).mockResolvedValueOnce({
    ok: true,
    data: { items: [aListedPerson(person)], nextCursor: null },
  });
  const view = await loadList(FIRST);
  const [row] = view.kind === 'people' ? view.people : [];
  if (!row) {
    throw new Error('no people');
  }
  return row;
}
describe('the managers filter', () => {
  it('asks the API for managers of everything and of a team, and keeps its address', () => {
    const managers: ListState = { ...FIRST, role: 'manager' };
    expect(toApiQuery(managers)).toBe('role=any_manager&limit=50');
    expect(listHref(managers)).toBe('/admin/people?role=manager');
  });

  it('is shown for an address that uses the name the API has for it', () => {
    expect(parseListState({ role: 'any_manager' }).role).toBe('manager');
  });
});

describe('the row of someone who manages a team', () => {
  it('holds that role, as it would over everything', async () => {
    const row = await rowOf({ unitRoles: [over('Finance', 'Operations')] });
    expect(row.roles).toEqual(['manager']);
  });

  it('holds each role once, the strongest first', async () => {
    const row = await rowOf({
      roles: [held('manager'), held('author'), held('new_role')],
      unitRoles: [over('Sales')],
    });
    expect(row.roles).toEqual(['author', 'manager', 'new_role']);
  });
});
