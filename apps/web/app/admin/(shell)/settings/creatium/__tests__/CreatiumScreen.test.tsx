import type { CreatiumSettings } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { creatiumAction } from '../actions';
import { CreatiumScreen } from '../CreatiumScreen';

vi.mock('../actions', () => ({ creatiumAction: vi.fn() }));
const action = vi.mocked(creatiumAction);

const KEY = 'sk_live_made-up-0001';
const CHANGED_AT = '2026-12-19T20:00:00.000Z';
const empty: CreatiumSettings = { status: 'ready', key: null };
const saved = {
  status: 'ready',
  key: {
    lastFour: '0001',
    changedAt: CHANGED_AT,
    changedBy: 'Asha Rao',
    unreadable: false,
  },
} satisfies CreatiumSettings;
const show = (view: CreatiumSettings | null) => renderInTheme(<CreatiumScreen view={view} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  action.mockReset();
});
afterEach(cleanup);

it('saves a key and takes it off the page', async () => {
  action.mockResolvedValue({ kind: 'saved', settings: saved });
  show(empty);
  const field = screen.getByLabelText('API key');
  expect(field.getAttribute('type')).toBe('password');
  expect(field.getAttribute('autocomplete')).toBe('off');
  await userEvent.type(field, KEY);
  await press('Save');
  expect(action).toHaveBeenCalledWith({
    do: 'save',
    body: { key: KEY, seenChangedAt: 'none' },
  });
  expect(await screen.findByText('Saved, ends in 0001')).toBeTruthy();
  expect(screen.queryByLabelText(/API key/)).toBeNull();
  expect(document.body.innerHTML).not.toContain(KEY);
});

it('says what authors can do with the key, before it is saved and after', () => {
  for (const view of [empty, saved]) {
    show(view);
    expect(screen.getByText(/spends this account’s tokens/).textContent).toContain(
      'anyone who has it',
    );
    expect(screen.getByText(/may ask learners to use their microphone/)).toBeTruthy();
    cleanup();
  }
});

it('marks a key that is not one of Creatium’s, and keeps what was typed', async () => {
  action.mockResolvedValue({ kind: 'invalid' });
  show(empty);
  expect(screen.getByText(/starts with sk_live_ or ck_live_/)).toBeTruthy();
  await userEvent.type(screen.getByLabelText('API key'), 'other');
  await press('Save');
  expect(
    await screen.findByText(/Paste the whole Creatium key.*sk_live_ or ck_live_/),
  ).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('API key').value).toBe('other');
});

it('checks the saved key, and says when Creatium refuses it', async () => {
  action.mockResolvedValue({ kind: 'checked', result: 'key_refused' });
  show(saved);
  await press('Check key');
  expect(action).toHaveBeenCalledWith({ do: 'check', body: { seenChangedAt: CHANGED_AT } });
  expect((await screen.findByRole('alert')).textContent).toMatch(/plan includes API access/);
});

it('asks to reload if the saved key check needs a key but the field is closed', async () => {
  action.mockResolvedValue({ kind: 'invalid' });
  show(saved);
  await press('Check key');
  expect(action).toHaveBeenCalledExactlyOnceWith({
    do: 'check',
    body: { seenChangedAt: CHANGED_AT },
  });
  expect(screen.queryByLabelText(/API key/)).toBeNull();
  expect((await screen.findByRole('alert')).textContent).toBe(
    'The saved key could not be checked. Reload to see its current status.',
  );
});

it('disables checks of an unreadable key until a replacement is entered', async () => {
  action.mockResolvedValue({ kind: 'checked', result: 'ok' });
  show({ ...saved, key: { ...saved.key, unreadable: true } });
  const check = screen.getByRole<HTMLButtonElement>('button', { name: 'Check key' });
  expect(check.disabled).toBe(true);
  await press('Replace');
  expect(check.disabled).toBe(true);
  await userEvent.type(screen.getByLabelText('New API key'), KEY);
  await press('Check key');
  expect(action).toHaveBeenCalledWith({ do: 'check', body: { key: KEY } });
});

it('removes a key only after a question', async () => {
  action.mockResolvedValue({ kind: 'saved', settings: empty });
  show(saved);
  await press('Remove key');
  expect(action).not.toHaveBeenCalled();
  const dialog = within(screen.getByRole('alertdialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Remove key' }));
  expect(action).toHaveBeenCalledWith({ do: 'remove', seenChangedAt: CHANGED_AT });
  expect(await screen.findByLabelText('API key')).toBeTruthy();
});

it('says that the key was changed meanwhile, and keeps what was typed', async () => {
  action.mockResolvedValue({ kind: 'stale' });
  show(saved);
  await press('Replace');
  await userEvent.type(screen.getByLabelText('New API key'), KEY);
  await press('Save');
  const body = { key: KEY, seenChangedAt: CHANGED_AT };
  expect(action).toHaveBeenCalledWith({ do: 'save', body });
  expect((await screen.findByRole('alert')).textContent).toMatch(/Something changed since/);
  expect(screen.getByLabelText<HTMLInputElement>('New API key').value).toBe(KEY);
});

it('says that an action did not work when the page got no answer', async () => {
  action.mockRejectedValue(new Error('offline'));
  show(saved);
  await press('Check key');
  expect((await screen.findByRole('alert')).textContent).toMatch(/did not work/);
});

it('lets a key be removed but not saved on an install that may not use one', () => {
  show({ ...saved, status: 'internal_only' });
  expect(screen.getByText(/internal only/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove key' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Save|Replace|Check/ })).toBeNull();
});

it('says that the settings could not be read', () => {
  show(null);
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});
