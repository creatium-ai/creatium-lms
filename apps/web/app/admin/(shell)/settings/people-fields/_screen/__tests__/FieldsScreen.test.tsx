import type { OwnField } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aField, NUMBER, OFFICE, START } from '../../../../../../../test/own-fields';
import { renderInTheme } from '../../../../../../../test/render';
import { addFieldAction, orderFieldsAction } from '../../_actions/actions';
import type { FieldsView } from '../../_state/load';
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
const ORDER = '0123456789abcdef';
const ALL = [NUMBER, OFFICE, START];
const show = (view: FieldsView) => renderInTheme(<FieldsScreen entry={ENTRY} view={view} />);
const list = (fields: OwnField[] = ALL) =>
  show({ kind: 'list', list: { items: fields, order: ORDER } });
const rows = () =>
  within(screen.getByRole('list', { name: 'Fields for people' })).getAllByRole('listitem');
const names = () => rows().map((row) => row.querySelector('[data-name]')?.textContent);
const actor = userEvent.setup();
const dialog = () => within(screen.getByRole('dialog', { name: 'Add a field' }));
const input = (name: string) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => actor.click(dialog().getByRole('button', { name }));
const openForm = () => actor.click(screen.getByRole('button', { name: 'Add a field' }));
async function move(name: string, how: 'Move up' | 'Move down'): Promise<void> {
  await actor.click(screen.getByRole('button', { name: `Actions for ${name}` }));
  await actor.click(screen.getByRole('menuitem', { name: how }));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(addFieldAction).mockReset();
  vi.mocked(orderFieldsAction).mockReset();
});
afterEach(cleanup);

describe('the list', () => {
  it('says of each field what it holds and who sees it', () => {
    list([...ALL, aField(14, { name: 'Weekly hours', kind: 'number' })]);
    expect(rows().map((row) => row.textContent)).toEqual([
      'Employee numberText, no two the sameOnly admins see it',
      'OfficeList with 2 choicesManagers and auditors see it too',
      'Start dateDateOnly admins see it',
      'Weekly hoursNumberOnly admins see it',
    ]);
    expect(
      screen.getByText("4 of 20 fields. A person's page shows them in this order."),
    ).toBeTruthy();
  });

  it('says what fields are for when there is none', () => {
    list([]);
    expect(screen.getByText('No fields yet')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add a field' })).toHaveLength(1);
  });

  it('offers no more than it can hold', () => {
    list(Array.from({ length: 20 }, (_, n) => aField(n + 10)));
    expect(screen.queryByRole('button', { name: 'Add a field' })).toBeNull();
    expect(screen.getByText(/^20 of 20 fields/).textContent).toContain(
      'You cannot add another one. Delete one you do not need first.',
    );
  });

  it('says when it could not be read', () => {
    show({ kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } });
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a field' })).toBeNull();
  });
});

describe('the order', () => {
  it('is saved from what was seen, shown at once and read out', async () => {
    vi.mocked(orderFieldsAction).mockResolvedValue({
      kind: 'ordered',
      list: { items: [OFFICE, NUMBER, START], order: 'fedcba9876543210' },
    });
    list();
    await move('Office', 'Move up');
    expect(orderFieldsAction).toHaveBeenCalledWith({
      seenOrder: ORDER,
      ids: [OFFICE.id, NUMBER.id, START.id],
    });
    expect(names()).toEqual(['Office', 'Employee number', 'Start date']);
    expect(screen.getByText('Office is now 1 of 3.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Office' }));

    await move('Office', 'Move down');
    expect(vi.mocked(orderFieldsAction).mock.calls[1]?.[0]).toMatchObject({
      seenOrder: 'fedcba9876543210',
    });
  });

  it('keeps the focus on a field that goes down, whose row is taken off the page for it', async () => {
    vi.mocked(orderFieldsAction).mockResolvedValue({
      kind: 'ordered',
      list: { items: [OFFICE, NUMBER, START], order: 'fedcba9876543210' },
    });
    list();
    await move('Employee number', 'Move down');
    expect(names()).toEqual(['Office', 'Employee number', 'Start date']);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Actions for Employee number' }),
    );
  });

  it('cannot go past either end', async () => {
    list();
    await actor.click(screen.getByRole('button', { name: 'Actions for Employee number' }));
    const item = (name: string) => screen.getByRole('menuitem', { name });
    expect(item('Move up').getAttribute('aria-disabled')).toBe('true');
    expect(item('Move down').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('stays when somebody else changed the fields', async () => {
    vi.mocked(orderFieldsAction).mockResolvedValue({
      kind: 'refused',
      reason: 'moved',
      requestId: null,
    });
    list();
    await move('Office', 'Move up');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Someone else changed your fields meanwhile, so nothing was saved.',
    );
    expect(names()).toEqual(['Employee number', 'Office', 'Start date']);
  });
});

describe('adding a field', () => {
  it('sends its name, its kind and who sees it, once', async () => {
    vi.mocked(addFieldAction).mockResolvedValue({ kind: 'added', name: 'Badge' });
    list();
    await openForm();
    await actor.type(input('Name'), 'Badge');
    await actor.click(
      dialog().getByRole('switch', { name: 'No two people can have the same one' }),
    );
    await actor.click(dialog().getByRole('switch', { name: 'Managers and auditors see it' }));
    await press('Add field');
    expect(vi.mocked(addFieldAction).mock.calls).toEqual([
      [
        expect.objectContaining({
          ...{ name: 'Badge', kind: 'text', isUnique: true, managersSee: true },
          key: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        }),
      ],
    ]);
    expect(await screen.findAllByText('Badge was added.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says that an employee number is best a text, and that a kind stays', async () => {
    list();
    await openForm();
    expect(dialog().getByText(/as a number, 00123 becomes 123/)).toBeTruthy();
    expect(dialog().getByText(/cannot be changed later/)).toBeTruthy();
    await press('Date');
    expect(dialog().queryByText(/00123/)).toBeNull();
    expect(dialog().queryByRole('switch', { name: /No two people/ })).toBeNull();
  });

  it('says what can be changed later', async () => {
    list();
    await openForm();
    expect(dialog().getByText(/You can turn this off later, but not on\./)).toBeTruthy();
    expect(dialog().queryByText(/on this page yet/)).toBeNull();
  });

  it('takes the choices of a list one by one, in their order', async () => {
    vi.mocked(addFieldAction).mockResolvedValue({ kind: 'added', name: 'Site' });
    list();
    await openForm();
    await actor.type(input('Name'), 'Site');
    await press('List');
    await actor.type(input('Choice 1'), 'Berlin{Enter}Lisbon{Enter}Porto');
    expect(document.activeElement).toBe(input('Choice 3'));
    await press('Actions for Porto');
    await actor.click(screen.getByRole('menuitem', { name: 'Move up' }));
    await press('Actions for Berlin');
    await actor.click(screen.getByRole('menuitem', { name: 'Remove' }));
    await press('Add field');
    expect(vi.mocked(addFieldAction).mock.calls[0]?.[0]).toMatchObject({
      kind: 'choice',
      options: ['Porto', 'Lisbon'],
    });
  });

  it('takes a pasted list, and says what was there already', async () => {
    list();
    await openForm();
    await press('List');
    await actor.type(input('Choice 1'), 'Berlin');
    await press('Paste a list');
    await actor.click(input('One choice on each line'));
    await actor.paste('Lisbon\nBERLIN\nPorto');
    await press('Add these');
    expect([1, 2, 3].map((n) => input(`Choice ${n}`).value)).toEqual(['Berlin', 'Lisbon', 'Porto']);
    expect(dialog().getByText('2 choices were added. 1 was in the list already.')).toBeTruthy();
  });

  it('says at its field what is wrong, and sends nothing', async () => {
    list();
    await openForm();
    await actor.type(input('Name'), 'office');
    await press('Add field');
    expect(dialog().getByText('You already have a field with this name.')).toBeTruthy();
    expect(document.activeElement).toBe(input('Name'));
    expect(addFieldAction).not.toHaveBeenCalled();
  });

  it('keeps what was typed and its key when the answer is lost', async () => {
    vi.mocked(addFieldAction).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(addFieldAction).mockResolvedValue({ kind: 'added', name: 'Badge' });
    list();
    await openForm();
    await actor.type(input('Name'), 'Badge');
    await press('Add field');
    expect((await dialog().findByRole('alert')).textContent).toMatch(/may have been saved/);
    await press('Add field');
    const keys = vi
      .mocked(addFieldAction)
      .mock.calls.map(([body]) => (body as { key: string }).key);
    expect(keys[1]).toBe(keys[0]);
  });

  it('leads to the field that a lost try made, when the form was changed since', async () => {
    vi.mocked(addFieldAction).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(addFieldAction).mockResolvedValue({
      kind: 'refused',
      reason: 'made_otherwise',
      requestId: null,
    });
    list();
    await openForm();
    await actor.type(input('Name'), 'Badge');
    await press('Add field');
    await dialog().findByRole('alert');
    await actor.type(input('Name'), ' number');
    await press('Add field');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('alert').textContent).toContain(
      'What you changed after that was not saved. You can change the field in the list.',
    );
  });

  it('gets another key when somebody deleted the first one', async () => {
    vi.mocked(addFieldAction).mockResolvedValue({
      kind: 'refused',
      reason: 'made_and_gone',
      requestId: null,
    });
    list();
    await openForm();
    await actor.type(input('Name'), 'Badge');
    await press('Add field');
    expect((await dialog().findByRole('alert')).textContent).toContain(
      'Someone deleted this field meanwhile. Nothing was created.',
    );
    await press('Add field');
    const keys = vi
      .mocked(addFieldAction)
      .mock.calls.map(([body]) => (body as { key: string }).key);
    expect(keys[1]).not.toBe(keys[0]);
  });
});
