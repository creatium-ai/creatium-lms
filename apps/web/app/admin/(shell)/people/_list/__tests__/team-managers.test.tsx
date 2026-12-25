import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aListedPerson, held, NO_FACTS } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { fetchPeople } from '../../../../../_api/people';
import { ListResults } from '../ListResults';
import { listHref, parseListState, toApiQuery, type ListState } from '../list-state';
import { loadList, type PersonRow } from '../load';

vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../../_actions/invite-actions', () => ({
  resendInviteAction: vi.fn(),
  cancelInviteAction: vi.fn(),
}));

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
  const view = await loadList(FIRST, personWith('admin'));
  const [row] = view.kind === 'people' ? view.people : [];
  if (!row) {
    throw new Error('no people');
  }
  return row;
}
const show = (row: Partial<PersonRow>) =>
  renderInTheme(
    <ListResults
      people={[
        {
          id: aListedPerson().id,
          name: 'Priya Raman',
          email: 'priya.raman@example.org',
          status: 'active',
          roles: [],
          invitable: false,
          invite: null,
          ...NO_FACTS,
          ...row,
        },
      ]}
      busy={false}
      invites={null}
    />,
  );
const inRow = () => within(screen.getByRole('listitem'));

afterEach(cleanup);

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
  it('holds the first teams by name and how many more there are', async () => {
    const row = await rowOf({ unitRoles: [over('Finance', 'Operations', 'Sales', 'Support')] });
    expect(row.roles).toEqual([]);
    expect(row.over).toEqual([
      { role: 'manager', names: ['Finance', 'Operations', 'Sales'], more: 1 },
    ]);
  });

  it('leaves the teams out for who manages everything', async () => {
    const row = await rowOf({ roles: [held('manager')], unitRoles: [over('Sales')] });
    expect(row.over).toEqual([]);
  });

  it.each([
    [['Operations'], 0, 'Manager over Operations'],
    [['Operations', 'Support'], 0, 'Manager over Operations, Support'],
    [['Finance', 'Operations', 'Sales'], 2, 'Manager over Finance, Operations, Sales and 2 more'],
  ])('%j and %d more reads as %s', (names, more, text) => {
    show({ over: [{ role: 'manager', names, more }] });
    expect(inRow().getByText('Manager')).toBeTruthy();
    expect(inRow().getByText(text)).toBeTruthy();
    expect(inRow().queryByText('Learner')).toBeNull();
  });

  it('shows the role across the organisation too, each once', () => {
    show({ roles: ['author'], over: [{ role: 'manager', names: ['Sales'], more: 0 }] });
    expect(inRow().getByText('Creator')).toBeTruthy();
    expect(inRow().getAllByText('Manager')).toHaveLength(1);
  });

  it('says nothing of teams for a person who manages none', () => {
    show({});
    expect(inRow().getByText('Learner')).toBeTruthy();
    expect(inRow().queryByText(/ over /)).toBeNull();
  });
});
