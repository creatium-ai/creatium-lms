import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { aChild, aUnit } from '../../../../../../test/org-units';
import { show } from '../../../../../../test/org-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  changeUnitAction: vi.fn(),
  changeMemberAction: vi.fn(),
}));

const teamsUnder = (count: number) => {
  const unit = aUnit({ name: 'South', childCount: count });
  const teams = Array.from({ length: count }, (_, n) =>
    aChild(unit, { name: `Team ${String(n + 1).padStart(2, '0')}`, memberCount: n }),
  );
  return { unit, teams };
};
const line = () => screen.getByRole('button', { name: /^Teams inside/ });
const list = () => within(screen.getByRole('list', { name: 'Teams inside' }));

beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('lists a few teams at once, each a link to its page', () => {
  const { unit, teams } = teamsUnder(4);
  show([unit, ...teams], { unit });
  expect(line().getAttribute('aria-expanded')).toBe('true');
  expect(
    list()
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]),
  ).toEqual(teams.map(({ id, name }) => [name, `/admin/organisation?unit=${id}`]));
});

it('says who is in each, and that there is more under it', () => {
  const unit = aUnit({ name: 'South', childCount: 2 });
  const harbour = aChild(unit, { name: 'Harbour', memberCount: 4 });
  const mill = aChild(unit, { name: 'Mill', memberCount: 1, childCount: 3 });
  show([unit, harbour, mill], { unit });
  expect(
    list()
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Harbour4 people', 'Mill1 person, 3 teams']);
});

it('keeps many behind one line, and reads on from there', async () => {
  const { unit, teams } = teamsUnder(30);
  const { user } = show([unit, ...teams], { unit });
  expect(line().textContent).toBe('Teams insideTeam 01 and 29 more');
  expect(screen.queryByRole('list', { name: 'Teams inside' })).toBeNull();
  await user.click(line());
  expect(list().getAllByRole('link')).toHaveLength(25);
  await user.click(screen.getByRole('button', { name: 'Show more teams' }));
  await waitFor(() => expect(list().getAllByRole('link')).toHaveLength(30));
  expect(document.activeElement).toBe(list().getByRole('link', { name: 'Team 26' }));
});

it('is not there for a team with none inside', () => {
  const { unit } = teamsUnder(0);
  show([unit], { unit });
  expect(screen.queryByRole('region', { name: 'Teams inside' })).toBeNull();
});
