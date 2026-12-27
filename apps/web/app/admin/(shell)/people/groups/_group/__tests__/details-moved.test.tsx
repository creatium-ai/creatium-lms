import type { Group } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aGroup, GROUP_ID } from '../../../../../../../test/groups';
import { renderInTheme } from '../../../../../../../test/render';
import { changeGroupAction } from '../../_actions/actions';
import { DetailsSection } from '../DetailsSection';
import { useGroupChanges } from '../useGroupChanges';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changeGroupAction: vi.fn() }));

const action = vi.mocked(changeGroupAction);
const OPENED = aGroup({ name: 'Sales', description: 'Who sells' });
const moved = (changes: Partial<Group>) =>
  ({ kind: 'moved', group: { ...OPENED, ...changes } }) as const;
const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const retype = async (name: string, text: string): Promise<void> => {
  await userEvent.clear(field(name));
  await userEvent.type(field(name), text);
};

function Section() {
  return <DetailsSection group={OPENED} canEdit changes={useGroupChanges()} />;
}
async function open(): Promise<void> {
  renderInTheme(<Section />);
  await click('Edit group');
}

beforeEach(() => action.mockReset());
afterEach(cleanup);

describe('a group that someone else changed while the form was open', () => {
  it('says what theirs is, keeps what was typed, and takes in the rest', async () => {
    action.mockResolvedValueOnce(moved({ name: 'Sales west', description: 'Theirs' }));
    action.mockResolvedValueOnce({ kind: 'saved', group: OPENED });
    await open();
    await retype('Name', 'Sales east');
    await click('Save');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Someone else changed this group meanwhile');
    expect(alert.textContent).toContain('Name is now “Sales west”.');
    expect(field('Name').value).toBe('Sales east');
    expect(field('Description').value).toBe('Theirs');

    await click('Save');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(action.mock.calls).toEqual([
      [GROUP_ID, { name: 'Sales east', was: { name: 'Sales' } }],
      [GROUP_ID, { name: 'Sales east', was: { name: 'Sales west' } }],
    ]);
  });

  it('says so of an emptied description', async () => {
    action.mockResolvedValue(moved({ description: null }));
    await open();
    await retype('Description', 'Mine');
    await click('Save');
    expect((await screen.findByRole('alert')).textContent).toContain('Description is now empty.');
    expect(field('Description').value).toBe('Mine');
  });
});
