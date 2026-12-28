import type { PersonTeams } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

const SALES = { id: 'u1', name: 'Sales' };
const SUPPORT = { id: 'u2', name: 'Support' };

const show = (teams?: PersonTeams) =>
  renderInTheme(
    <PersonScreen
      view={{ kind: 'person', person: aPerson({ teams }) }}
      viewer={personWith('manager')}
      added={false}
    />,
  );
const card = () => within(screen.getByRole('region', { name: 'Teams' }));

afterEach(cleanup);

describe('the teams on a person\u2019s page', () => {
  it('are links to each team', () => {
    show({ items: [SALES, SUPPORT], total: 2 });
    const links = within(card().getByRole('list', { name: 'Teams' })).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Sales', '/admin/organisation?unit=u1'],
      ['Support', '/admin/organisation?unit=u2'],
    ]);
    expect(card().queryByText(/more/)).toBeNull();
  });

  it('are counted beyond the first few', () => {
    show({ items: [SALES, SUPPORT], total: 4 });
    expect(card().getByText('and 2 more')).toBeTruthy();
  });

  it('are said to be none', () => {
    show({ items: [], total: 0 });
    expect(card().getByText('No team')).toBeTruthy();
    expect(card().queryByRole('list')).toBeNull();
  });

  it('are not spoken of when the API does not give them', () => {
    show();
    expect(screen.queryByRole('region', { name: 'Teams' })).toBeNull();
  });
});
