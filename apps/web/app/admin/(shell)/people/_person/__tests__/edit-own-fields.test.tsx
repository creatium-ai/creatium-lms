import type { OwnField, OwnValue, Person } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { HOURS, LISBON, NUMBER, OFFICE, START } from '../../../../../../test/own-fields';
import { aPerson, PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { changePersonAction } from '../../_actions/actions';
import type { ChangeResult } from '../../_actions/change';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

const action = vi.mocked(changePersonAction);
const BERLIN = OFFICE.options[0]?.id ?? '';
const VALUES: OwnValue[] = [
  { id: NUMBER.id, value: 'E-1' },
  { id: HOURS.id, value: 40 },
  { id: OFFICE.id, value: LISBON },
];
const personOf = (ownFields = VALUES): Person => aPerson({ ownFields });
const done = (ownFields: OwnValue[]) => ({ kind: 'done', person: personOf(ownFields) }) as const;
const refused = (
  reason: 'own_moved' | 'own_taken' | 'own_choice_gone' | 'own_field_gone',
  field: OwnField,
  now = VALUES,
): ChangeResult => ({
  kind: 'refused',
  reason,
  person: personOf(now),
  keys: [`own:${field.id}`],
});

const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
async function type(name: string, text: string): Promise<void> {
  await userEvent.clear(box(name));
  if (text !== '') {
    await userEvent.type(box(name), text);
  }
}
async function choose(option: string): Promise<void> {
  await userEvent.click(screen.getByRole('combobox', { name: /Office/ }));
  await userEvent.click(screen.getByRole('option', { name: option }));
}
async function open(
  fields: OwnField[] = [NUMBER, HOURS, OFFICE, START],
  person = personOf(),
): Promise<void> {
  renderInTheme(
    <PersonScreen
      view={{ kind: 'person', person }}
      viewer={personWith('admin')}
      added={false}
      ownFields={{ kind: 'fields', fields }}
    />,
  );
  await click('Edit details');
}
const sent = (call = 0) => action.mock.calls[call];

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue(done(VALUES));
});
afterEach(cleanup);

describe('the company\u2019s own fields in the form', () => {
  it('hold what the person has, and are not shown a second time beside it', async () => {
    await open();
    expect([box('Employee number').value, box('Weekly hours').value]).toEqual(['E-1', '40']);
    expect(screen.getByRole('combobox', { name: /Office/ }).textContent).toContain('Lisbon');
    expect(screen.getByLabelText<HTMLInputElement>('Start date').value).toBe('');
    expect(screen.getAllByRole('region', { name: 'Details' })).toHaveLength(1);
    await click('Cancel');
    expect(within(screen.getByRole('region', { name: 'Details' })).getByText('E-1')).toBeTruthy();
  });

  it('say who else sees them', async () => {
    await open();
    expect(
      screen.getByText('Managers and auditors can also see Office. Only admins see the rest.'),
    ).toBeTruthy();
    cleanup();
    await open([NUMBER]);
    expect(screen.getByText('Only admins see this field.')).toBeTruthy();
    cleanup();
    await open([OFFICE, { ...START, managersSee: true }]);
    expect(screen.getByText('Managers and auditors can also see these fields.')).toBeTruthy();
  });
});

describe('saving them', () => {
  it('sends only what was changed, each as its kind and with what was seen', async () => {
    await open();
    await type('Weekly hours', ' 37.50 ');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2025-03-03' } });
    await choose('Berlin');
    await click('Save');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    const wanted = [
      { id: HOURS.id, value: 37.5 },
      { id: OFFICE.id, value: BERLIN },
      { id: START.id, value: '2025-03-03' },
    ];
    const seen = [
      { id: HOURS.id, value: 40 },
      { id: OFFICE.id, value: LISBON },
      { id: START.id, value: null },
    ];
    expect(action.mock.calls).toEqual([
      [PERSON_ID, { kind: 'edit', changes: { ownFields: wanted, was: { ownFields: seen } } }],
    ]);
  });

  it('takes a value away when its field is emptied, or none is chosen', async () => {
    await open();
    await type('Employee number', '');
    await choose('None');
    await click('Save');
    expect(sent()?.[1]).toMatchObject({
      changes: {
        ownFields: [
          { id: NUMBER.id, value: null },
          { id: OFFICE.id, value: null },
        ],
      },
    });
  });

  it('sends the name with them, in one save', async () => {
    await open();
    await type('Name', 'Farid H');
    await type('Employee number', 'E-2');
    await click('Save');
    expect(action).toHaveBeenCalledTimes(1);
    expect(sent()?.[1]).toMatchObject({
      changes: { displayName: 'Farid H', ownFields: [{ id: NUMBER.id, value: 'E-2' }] },
    });
  });

  it('sends nothing when it comes to the same', async () => {
    await open();
    await type('Weekly hours', '40.0');
    await type('Employee number', ' E-1 ');
    await click('Save');
    expect(action).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('a value that cannot be saved', () => {
  it.each(['forty', '1,000', '1.23456', '123456789012'])(
    'is said at its field before it is sent: %s hours',
    async (text) => {
      await open();
      await type('Weekly hours', text);
      await click('Save');
      expect(box('Weekly hours').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(box('Weekly hours'));
      expect(
        screen.getByText(
          'Enter a number, such as 1250 or 37.5: up to 11 digits, and 4 after the point.',
        ),
      ).toBeTruthy();
      expect(action).not.toHaveBeenCalled();
    },
  );

  it('is a date that is only half typed, which the browser gives as nothing', async () => {
    await open();
    const date = screen.getByLabelText<HTMLInputElement>('Start date');
    Object.defineProperty(date, 'validity', { value: { badInput: true } });
    await type('Employee number', 'E-2');
    await click('Save');
    expect(screen.getByText('Enter the whole date, or clear it.')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('is one that somebody else has, and nobody is named', async () => {
    action.mockResolvedValue(refused('own_taken', NUMBER));
    await open();
    await type('Employee number', 'E-7');
    await click('Save');
    expect(
      await screen.findByText('Somebody already has this, and no two people can have the same.'),
    ).toBeTruthy();
    expect(box('Employee number').getAttribute('aria-invalid')).toBe('true');
    expect(box('Employee number').value).toBe('E-7');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is said above the form when nobody knows which one it was', async () => {
    action.mockResolvedValue({ ...refused('own_taken', NUMBER), keys: [] } as ChangeResult);
    await open();
    await type('Employee number', 'E-7');
    await click('Save');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Somebody already has one of these',
    );
    expect(box('Employee number').getAttribute('aria-invalid')).not.toBe('true');
    expect(box('Employee number').value).toBe('E-7');
  });

  it('is a text of nothing that can be seen', async () => {
    await open();
    fireEvent.change(box('Employee number'), { target: { value: '\u2800' } });
    await click('Save');
    expect(screen.getByText(/only ones that can be seen/)).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('is a choice that was deleted meanwhile', async () => {
    action.mockResolvedValue(refused('own_choice_gone', OFFICE));
    await open();
    await choose('Berlin');
    await click('Save');
    expect(
      await screen.findByText('This choice was deleted meanwhile. Choose another one.'),
    ).toBeTruthy();
  });

  it('is one the API found wrong', async () => {
    action.mockResolvedValue({ kind: 'invalid', fields: [`own:${NUMBER.id}`] });
    await open();
    await type('Employee number', 'E-2');
    await click('Save');
    expect(await screen.findByText(/^Use up to 200 characters/)).toBeTruthy();
  });
});

describe('a field that another admin changed while the form was open', () => {
  const THEIRS = [
    { id: NUMBER.id, value: 'E-9' },
    { id: HOURS.id, value: 20 },
    { id: OFFICE.id, value: BERLIN },
  ];

  it('is told beside what was typed, and the next save goes over it on purpose', async () => {
    action.mockResolvedValueOnce(refused('own_moved', OFFICE, THEIRS));
    await open();
    await choose('None');
    await click('Save');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Office is now “Berlin”.');
    expect(alert.textContent).toContain('Their other changes are in the form too.');
    expect(box('Employee number').value).toBe('E-9');
    expect(box('Weekly hours').value).toBe('20');
    expect(screen.queryByText(/You now see them as they are/)).toBeNull();

    await click('Save');
    expect(sent(1)?.[1]).toEqual({
      kind: 'edit',
      changes: {
        ownFields: [{ id: OFFICE.id, value: null }],
        was: { ownFields: [{ id: OFFICE.id, value: BERLIN }] },
      },
    });
  });

  it('is not said of a change of one\u2019s own', async () => {
    const [number, ...others] = VALUES;
    action.mockResolvedValueOnce(done([...others, { id: number?.id ?? '', value: 'E-2' }]));
    await open();
    await type('Employee number', 'E-2');
    await click('Save');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.queryByText(/Someone else changed this person/)).toBeNull();
  });

  it('can be gone altogether, which is said once', async () => {
    action.mockResolvedValueOnce(refused('own_field_gone', HOURS, VALUES.slice(0, 1)));
    await open();
    await type('Weekly hours', '20');
    await click('Save');
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      'One of these fields was deleted meanwhile, so nothing was saved. Save again to keep the rest.',
    ]);
  });

  it('is not asked about when both chose the same', async () => {
    action.mockResolvedValueOnce(done(THEIRS));
    await open();
    await type('Employee number', 'E-9');
    await click('Save');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.getByText(/Someone else changed this person while/)).toBeTruthy();
  });
});

describe('what nobody touched', () => {
  const NAMELESS = { ...personOf(), displayName: null, hasSignedIn: false };
  const isOpen = () => screen.queryByRole('form', { name: 'Edit details' }) !== null;

  it('does not stop a save: a person without a name', async () => {
    await open(undefined, NAMELESS);
    await type('Employee number', 'E-2');
    await click('Save');
    const [to, from] = ['E-2', 'E-1'].map((value) => [{ id: NUMBER.id, value }]);
    expect(action.mock.calls).toEqual([
      [PERSON_ID, { kind: 'edit', changes: { ownFields: to, was: { ownFields: from } } }],
    ]);
  });

  it('does not keep the form open when nothing was changed', async () => {
    await open(undefined, NAMELESS);
    await click('Save');
    expect(isOpen()).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it('does not stop a save: a number from before, longer than one can be now', async () => {
    const old = [{ id: HOURS.id, value: 0.123456 }];
    await open(undefined, personOf(old));
    await type('Employee number', 'E-2');
    await click('Save');
    expect(sent()?.[1]).toMatchObject({
      changes: { ownFields: [{ id: NUMBER.id, value: 'E-2' }] },
    });
  });

  it('is not a date half typed in a field that was empty, with no other change', async () => {
    await open();
    const date = screen.getByLabelText<HTMLInputElement>('Start date');
    Object.defineProperty(date, 'validity', { value: { badInput: true } });
    await click('Save');
    expect(screen.getByText('Enter the whole date, or clear it.')).toBeTruthy();
    expect(date.getAttribute('aria-invalid')).toBe('true');
    expect(isOpen()).toBe(true);
    expect(action).not.toHaveBeenCalled();
  });

  it('is not a name that was there and is emptied', async () => {
    await open();
    await type('Name', '');
    await click('Save');
    expect(box('Name').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box('Name'));
    expect(action).not.toHaveBeenCalled();
  });
});
