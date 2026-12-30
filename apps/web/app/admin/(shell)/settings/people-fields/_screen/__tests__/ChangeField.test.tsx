import type { OwnField } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LISBON, NUMBER, OFFICE } from '../../../../../../../test/own-fields';
import { renderInTheme } from '../../../../../../../test/render';
import { askUseAction, changeFieldAction, deleteFieldAction } from '../../_actions/actions';
import type { ChangeResult } from '../../_actions/change-field';
import { FieldsScreen } from '../FieldsScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  addFieldAction: vi.fn(),
  askUseAction: vi.fn(),
  changeFieldAction: vi.fn(),
  deleteFieldAction: vi.fn(),
  orderFieldsAction: vi.fn(),
}));

const ENTRY = {
  key: 'people-fields',
  label: 'Fields for people',
  path: '/admin/settings/people-fields',
  icon: 'users',
  summary: 'What is kept about people',
} as const;
const BERLIN = OFFICE.options[0]?.id ?? '';
const HASH = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const change = vi.mocked(changeFieldAction);
const remove = vi.mocked(deleteFieldAction);
const actor = userEvent.setup();

const form = () => within(screen.getByRole('dialog', { name: /^Change / }));
const question = () => within(screen.getByRole('alertdialog'));
const input = (name: string) => form().getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => actor.click(form().getByRole('button', { name }));
const answer = (name: string) => actor.click(question().getByRole('button', { name }));
async function choose(field: OwnField, item: string): Promise<void> {
  renderInTheme(
    <FieldsScreen
      entry={ENTRY}
      view={{ kind: 'list', list: { items: [NUMBER, OFFICE], order: '0123456789abcdef' } }}
    />,
  );
  await actor.click(screen.getByRole('button', { name: `Actions for ${field.name}` }));
  await actor.click(screen.getByRole('menuitem', { name: item }));
}
async function rename(name: string): Promise<void> {
  await actor.clear(input('Name'));
  await actor.type(input('Name'), name);
}
async function removeLisbon(): Promise<void> {
  await press('Actions for Lisbon');
  await actor.click(screen.getByRole('menuitem', { name: 'Remove' }));
  await press('Save');
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  [askUseAction, changeFieldAction, deleteFieldAction].forEach((one) => vi.mocked(one).mockReset());
});
afterEach(cleanup);

describe('changing a field', () => {
  it('sends only what was changed, and says that it was saved', async () => {
    change.mockResolvedValue({ kind: 'changed', name: 'Site' });
    await choose(OFFICE, 'Change');
    expect(form().queryByRole('button', { name: 'Date' })).toBeNull();
    expect(form().getByText(/A new name for a choice/)).toBeTruthy();
    await rename('Site');
    await press('Save');
    expect(change.mock.calls).toEqual([[OFFICE.id, { revision: 0, name: 'Site' }]]);
    expect(await screen.findAllByText('Site was saved.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sends nothing when all is as it was', async () => {
    await choose(OFFICE, 'Change');
    await press('Save');
    expect(change).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps its own name free for it, but not that of another field', async () => {
    change.mockResolvedValue({ kind: 'changed', name: 'OFFICE' });
    await choose(OFFICE, 'Change');
    await rename('Employee number');
    await press('Save');
    expect(form().getByText('You already have a field with this name.')).toBeTruthy();
    await rename('OFFICE');
    await press('Save');
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('asks before two people can have the same, as that is for good', async () => {
    change.mockResolvedValue({ kind: 'changed', name: NUMBER.name });
    await choose(NUMBER, 'Change');
    await actor.click(form().getByRole('switch', { name: 'No two people can have the same one' }));
    await press('Save');
    expect(change).not.toHaveBeenCalled();
    expect(question().getByText(/You cannot turn it on again/)).toBeTruthy();
    await answer('Turn it off');
    expect(change).toHaveBeenCalledWith(NUMBER.id, { revision: 0, isUnique: false });
  });

  it('does not offer to turn that on', async () => {
    renderInTheme(
      <FieldsScreen
        entry={ENTRY}
        view={{
          kind: 'list',
          list: { items: [{ ...NUMBER, isUnique: false }], order: '0123456789abcdef' },
        }}
      />,
    );
    await actor.click(screen.getByRole('button', { name: 'Actions for Employee number' }));
    await actor.click(screen.getByRole('menuitem', { name: 'Change' }));
    expect(form().queryByRole('switch', { name: /No two people/ })).toBeNull();
  });
});

describe('taking a choice away that people have', () => {
  const lost = (people: number, peopleHash: string): ChangeResult => ({
    kind: 'people',
    lost: [{ id: LISBON, people }],
    peopleHash,
  });

  it('asks with the number, and sends the same again with whom it is about', async () => {
    change.mockResolvedValueOnce(lost(2, HASH));
    change.mockResolvedValueOnce({ kind: 'changed', name: OFFICE.name });
    await choose(OFFICE, 'Change');
    await removeLisbon();
    expect(
      question().getByText(
        '2 people have “Lisbon”. They will then have nothing in Office. This cannot be undone.',
      ),
    ).toBeTruthy();
    expect(question().getByText(/This cannot be undone/)).toBeTruthy();
    await answer('Delete for 2 people');
    const body = { revision: 0, options: [{ id: BERLIN, name: 'Berlin' }] };
    expect(change.mock.calls).toEqual([
      [OFFICE.id, body],
      [OFFICE.id, { ...body, seenPeopleHash: HASH }],
    ]);
    expect(await screen.findAllByText('Office was saved.')).toBeTruthy();
  });

  it('asks again, and does not send by itself, when it is about others by then', async () => {
    change.mockResolvedValueOnce(lost(2, HASH));
    change.mockResolvedValueOnce(lost(1, OTHER));
    await choose(OFFICE, 'Change');
    await removeLisbon();
    await answer('Delete for 2 people');
    expect(
      await screen.findByText(
        /1 person has “Lisbon”\. This person will then have nothing in Office\./,
      ),
    ).toBeTruthy();
    expect(question().getByText(/It is about other people by now/)).toBeTruthy();
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('leaves all as it was after a no, with the form still open', async () => {
    change.mockResolvedValueOnce(lost(2, HASH));
    await choose(OFFICE, 'Change');
    await removeLisbon();
    await answer('Cancel');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(input('Choice 1').value).toBe('Berlin');
    expect(change).toHaveBeenCalledTimes(1);
  });
});

describe('a field that another admin changed while the form was open', () => {
  it('shows theirs beside mine, and saves over it on purpose', async () => {
    const now = { ...OFFICE, revision: 3, name: 'Location', managersSee: false };
    change.mockResolvedValueOnce({ kind: 'moved', field: now });
    change.mockResolvedValueOnce({ kind: 'changed', name: 'Site' });
    await choose(OFFICE, 'Change');
    await rename('Site');
    await press('Save');
    const alert = await form().findByRole('alert');
    expect(alert.textContent).toContain('Name is now “Location”.');
    expect(alert.textContent).toContain('Their other changes are in the form too.');
    expect(input('Name').value).toBe('Site');
    expect(form().getByRole('switch', { name: 'Managers and auditors see it' }).ariaChecked).toBe(
      'false',
    );
    await press('Save');
    expect(change.mock.calls[1]).toEqual([OFFICE.id, { revision: 3, name: 'Site' }]);
  });

  it('goes on by itself when theirs is about something else', async () => {
    const now = { ...OFFICE, revision: 3, managersSee: false };
    change.mockResolvedValueOnce({ kind: 'moved', field: now });
    change.mockResolvedValueOnce({ kind: 'changed', name: 'Site' });
    await choose(OFFICE, 'Change');
    await rename('Site');
    await press('Save');
    expect(await screen.findAllByText('Site was saved.')).toBeTruthy();
    expect(change.mock.calls[1]).toEqual([OFFICE.id, { revision: 3, name: 'Site' }]);
  });

  it('does not ask for ever while the API is busy with the same version', async () => {
    change.mockResolvedValue({ kind: 'moved', field: OFFICE });
    await choose(OFFICE, 'Change');
    await rename('Site');
    await press('Save');
    expect((await form().findByRole('alert')).textContent).toContain('nothing was saved');
    expect(change).toHaveBeenCalledTimes(1);
  });
});

describe('deleting a field', () => {
  const people = (count: number, peopleHash: string | null = HASH) =>
    vi.mocked(askUseAction).mockResolvedValue({ kind: 'people', people: count, peopleHash });

  it('asks with how many people have something in it', async () => {
    people(312);
    remove.mockResolvedValue({ kind: 'deleted' });
    await choose(OFFICE, 'Delete');
    expect(await screen.findByRole('alertdialog', { name: 'Delete Office?' })).toBeTruthy();
    expect(question().getByText(/^312 people have something in this field\./)).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();
    await answer('Delete for 312 people');
    expect(remove).toHaveBeenCalledWith(OFFICE.id, { revision: 0, peopleHash: HASH });
    expect(await screen.findAllByText('Office was deleted.')).toBeTruthy();
  });

  it('says that nobody has anything in it', async () => {
    people(0, null);
    remove.mockResolvedValue({ kind: 'deleted' });
    await choose(OFFICE, 'Delete');
    expect(await screen.findByText(/^Nobody has anything in this field\./)).toBeTruthy();
    await answer('Delete field');
    expect(remove).toHaveBeenCalledWith(OFFICE.id, { revision: 0 });
  });

  it('asks again when it is about other people by then', async () => {
    people(2);
    remove.mockResolvedValue({ kind: 'people', people: 3, peopleHash: OTHER });
    await choose(OFFICE, 'Delete');
    await screen.findByRole('alertdialog');
    await answer('Delete for 2 people');
    expect(await screen.findByText(/It is about other people by now/)).toBeTruthy();
    expect(remove).toHaveBeenCalledTimes(1);
    await answer('Delete for 3 people');
    expect(remove.mock.calls[1]).toEqual([OFFICE.id, { revision: 0, peopleHash: OTHER }]);
  });

  it('says so when somebody changed the field since', async () => {
    people(2);
    remove.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    await choose(OFFICE, 'Delete');
    await screen.findByRole('alertdialog');
    await answer('Delete for 2 people');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Someone else changed your fields meanwhile',
    );
  });
});
