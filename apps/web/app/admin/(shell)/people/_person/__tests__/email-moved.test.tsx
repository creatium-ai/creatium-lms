import type { Person } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson, PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { changePersonAction } from '../../_actions/actions';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

const action = vi.mocked(changePersonAction);
const { id, permissions } = personWith('admin');
const INVITED = aPerson({ status: 'invited', hasSignedIn: false, email: 'first@example.org' });
const THEIRS = { ...INVITED, displayName: 'Their name', email: 'theirs@example.org' };
const moved = (person: Person | null) =>
  ({ kind: 'refused', reason: 'email_moved', person }) as const;

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
async function saveEmail(email: string): Promise<void> {
  await userEvent.clear(field('Email'));
  await userEvent.type(field('Email'), email);
  await click('Save');
}
async function open(): Promise<void> {
  const view = { kind: 'person', person: INVITED } as const;
  renderInTheme(<PersonScreen view={view} viewer={{ id, permissions }} added={false} />);
  await click('Edit details');
}
const sent = (call: number) => action.mock.calls[call]?.[1];

beforeEach(() => action.mockReset());
afterEach(cleanup);

it('keeps a typed name for review and sends the new baseline on a second save', async () => {
  action.mockResolvedValueOnce({ kind: 'refused', reason: 'name_moved', person: THEIRS });
  action.mockResolvedValueOnce({ kind: 'done', person: { ...THEIRS, displayName: 'My name' } });
  await open();
  await userEvent.clear(field('Name'));
  await userEvent.type(field('Name'), 'My name');
  await click('Save');

  expect((await screen.findByRole('alert')).textContent).toContain('Name is now “Their name”.');
  expect(field('Name').value).toBe('My name');
  expect(field('Email').value).toBe(THEIRS.email);
  expect(action).toHaveBeenCalledTimes(1);
  await click('Save');
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(action.mock.calls).toEqual(
    [INVITED.displayName, THEIRS.displayName].map((displayName) => [
      PERSON_ID,
      { kind: 'edit', changes: { displayName: 'My name', was: { displayName } } },
    ]),
  );
});

describe('an email that someone else changed while the form was open', () => {
  it('is told beside what was typed, and the next save goes over it on purpose', async () => {
    action.mockResolvedValueOnce(moved(THEIRS));
    action.mockResolvedValueOnce({
      kind: 'done',
      person: { ...THEIRS, email: 'mine@example.org' },
    });
    await open();

    await saveEmail('mine@example.org');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Someone else changed this person meanwhile');
    expect(alert.textContent).toContain('Email is now “theirs@example.org”.');
    expect(alert.textContent).toContain('Their other changes are in the form too.');
    expect(field('Email').value).toBe('mine@example.org');
    expect(field('Name').value).toBe('Their name');
    expect(screen.queryByText(/You now see them as they are/)).toBeNull();

    await click('Save');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    const change = (was: string) => ({
      kind: 'edit',
      changes: { email: 'mine@example.org', was: { email: was } },
    });
    expect(action.mock.calls).toEqual([
      [PERSON_ID, change('first@example.org')],
      [PERSON_ID, change('theirs@example.org')],
    ]);
  });

  it('can be one that nobody could read again: what was typed stays', async () => {
    action.mockResolvedValue(moved(null));
    await open();
    await saveEmail('mine@example.org');
    expect((await screen.findByRole('alert')).textContent).toContain('What you typed stays here.');
    expect(field('Email').value).toBe('mine@example.org');
  });

  it('is nobody else’s when a save of its own that got no answer had stored it', async () => {
    action.mockResolvedValueOnce({ kind: 'unreachable' });
    action.mockResolvedValueOnce(moved({ ...INVITED, email: 'second@example.org' }));
    action.mockResolvedValueOnce({ kind: 'done', person: INVITED });
    await open();
    await saveEmail('second@example.org');
    await saveEmail('third@example.org');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(sent(2)).toMatchObject({
      changes: { email: 'third@example.org', was: { email: 'second@example.org' } },
    });
  });
});
