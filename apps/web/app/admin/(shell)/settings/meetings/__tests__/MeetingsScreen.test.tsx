import type { MeetingServerSettings } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { meetingsAction } from '../actions';
import { CHECKED, FIELD_ERRORS, LOST_SECRET, NOT_READY, UNREADABLE } from '../copy';
import { MeetingsScreen } from '../MeetingsScreen';

vi.mock('../actions', () => ({ meetingsAction: vi.fn() }));
const action = vi.mocked(meetingsAction);

const ADDRESS = 'https://meet.example.test/bigbluebutton';
const SECRET = 'made-up-secret-0001';
const CHANGED_AT = '2026-12-19T20:00:00.000Z';
const empty: MeetingServerSettings = { status: 'ready', server: null };
const server = {
  provider: 'bigbluebutton',
  address: ADDRESS,
  changedAt: CHANGED_AT,
  changedBy: 'Asha Rao',
  unreadable: false,
} as const;
const saved: MeetingServerSettings = { status: 'ready', server };
const show = (view: MeetingServerSettings | null) => renderInTheme(<MeetingsScreen view={view} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const address = () => screen.getByLabelText<HTMLInputElement>('Server address');

beforeEach(() => void action.mockReset());
afterEach(cleanup);

it('saves a server and takes its secret off the page', async () => {
  action.mockResolvedValue({ kind: 'saved', settings: saved });
  show(empty);
  await userEvent.type(address(), ADDRESS);
  const secret = screen.getByLabelText('Secret');
  expect(secret.getAttribute('type')).toBe('password');
  await userEvent.type(secret, SECRET);
  await press('Save');
  const body = { address: ADDRESS, secret: SECRET, seenChangedAt: 'none' };
  expect(action).toHaveBeenCalledWith({ do: 'save', body });
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(screen.queryByLabelText(/secret/i)).toBeNull();
  expect(document.body.innerHTML).not.toContain(SECRET);
});

it('asks for the secret again once the address is another', async () => {
  show(saved);
  expect(screen.queryByLabelText('New secret')).toBeNull();
  await userEvent.type(address(), '/');
  // The same server, as some print it.
  expect(screen.queryByLabelText('New secret')).toBeNull();
  await userEvent.type(address(), 'other');
  expect(screen.getByLabelText('New secret')).toBeTruthy();
});

it('checks the saved server, and says what is wrong', async () => {
  action.mockResolvedValue({ kind: 'checked', result: 'secret_refused' });
  show(saved);
  await press('Check connection');
  const body = { address: ADDRESS, seenChangedAt: CHANGED_AT };
  expect(action).toHaveBeenCalledWith({ do: 'check', body });
  expect((await screen.findByRole('alert')).textContent).toBe(CHECKED.secret_refused);
});

it('marks the fields that are not right', async () => {
  action.mockResolvedValue({ kind: 'invalid', fields: ['address', 'secret'] });
  show(empty);
  await press('Save');
  expect(await screen.findByText(FIELD_ERRORS.address)).toBeTruthy();
  expect(screen.getByText(FIELD_ERRORS.secret)).toBeTruthy();
});

it('removes the server only after a question', async () => {
  action.mockResolvedValue({ kind: 'saved', settings: empty });
  show(saved);
  await press('Remove server');
  expect(action).not.toHaveBeenCalled();
  const asked = within(screen.getByRole('alertdialog'));
  await userEvent.click(asked.getByRole('button', { name: 'Remove server' }));
  expect(action).toHaveBeenCalledWith({ do: 'remove', seenChangedAt: CHANGED_AT });
  expect(await screen.findByText('Removed.')).toBeTruthy();
  expect(address().value).toBe('');
});

it('says when a secret is lost, and when nothing can be saved', () => {
  show({ status: 'ready', server: { ...server, unreadable: true } });
  expect(screen.getByText(LOST_SECRET)).toBeTruthy();
  expect(screen.getByLabelText('New secret')).toBeTruthy();
  cleanup();
  show({ status: 'internal_only', server });
  expect(screen.getByText(NOT_READY.internal_only)).toBeTruthy();
  expect(screen.queryByLabelText('Server address')).toBeNull();
  expect(screen.getByRole('button', { name: 'Remove server' })).toBeTruthy();
  cleanup();
  show(null);
  expect(screen.getByText(UNREADABLE)).toBeTruthy();
});
