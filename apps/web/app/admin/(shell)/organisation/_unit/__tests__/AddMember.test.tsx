import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aUnit } from '../../../../../../test/org-units';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { findPeopleAction } from '../../../people/_pick/actions';
import { AddMember } from '../AddMember';

vi.mock('../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));

afterEach(cleanup);

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

it.each(['active', 'deactivated'] as const)(
  'uses the shown %s person when a canceled search returns an older version',
  async (status) => {
    const find = vi.mocked(findPeopleAction);
    find.mockReset();
    const current = aPerson({ displayName: 'Current person', status });
    const earlier = aPerson({
      displayName: 'Earlier name',
      status: status === 'active' ? 'deactivated' : 'active',
    });
    const canceled = Promise.withResolvers<Awaited<ReturnType<typeof findPeopleAction>>>();
    find
      .mockReturnValueOnce(canceled.promise)
      .mockResolvedValueOnce({ kind: 'found', items: [current], next: null });
    const run = vi.fn();
    renderInTheme(
      <AddMember
        unit={aUnit({ kind: 'team' })}
        open
        onOpen={vi.fn()}
        changes={{ busy: false, answer: null, run, reload: vi.fn() }}
      />,
    );
    const user = userEvent.setup();
    await user.click(button(/^Person/));
    expect(find).toHaveBeenLastCalledWith('', null);
    await user.type(screen.getByRole('combobox', { name: 'Find a person' }), 'current');
    await screen.findByRole('option', { name: /Current person/ });
    await act(async () => canceled.resolve({ kind: 'found', items: [earlier], next: null }));
    expect(screen.queryByRole('option', { name: /Earlier name/ })).toBeNull();
    await user.keyboard('{ArrowDown}{Enter}');

    expect(button(/^Person/).textContent).toContain('Current person');
    expect(button('Add to team').disabled).toBe(status === 'deactivated');
    expect(run).not.toHaveBeenCalled();
  },
);
