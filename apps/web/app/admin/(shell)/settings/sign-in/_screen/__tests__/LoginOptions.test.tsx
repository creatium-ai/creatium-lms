import { cleanup, fireEvent, screen, within, waitFor } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { LoginOptions } from '../LoginOptions';
import { saveSettings } from '../../_actions/settings';
vi.mock('../../_actions/settings', () => ({ saveSettings: vi.fn() }));
const update = {
  emailCode: false,
  password: true,
  google: false,
  sso: false,
  adminMfa: false,
  version: 3,
};
const initial = {
  ...update,
  available: { emailCode: true, google: true, sso: true },
  editable: true,
  mfaRequired: false,
};
const toggle = (name: string) => screen.getByRole('switch', { name });
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it.each([
  ['Email code', 'Set up email codes'],
  ['Google', 'Connect Google'],
  ['Company SSO', 'Connect company SSO'],
])('offers setup only for disconnected %s', async (name, title) => {
  renderInTheme(
    <LoginOptions
      settings={{ ...initial, available: { emailCode: false, google: false, sso: false } }}
    />,
  );
  expect(toggle(name).hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'How to connect ' + name }));
  const modal = screen.getByRole('dialog', { name: title });
  expect(within(modal).getAllByRole('listitem')).toHaveLength(3);
  fireEvent.click(within(modal).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
it('preserves the last usable method even if a second disconnected method was on', () => {
  renderInTheme(
    <LoginOptions
      settings={{ ...initial, sso: true, available: { ...initial.available, sso: false } }}
    />,
  );
  fireEvent.click(toggle('Email and password'));
  expect(screen.getByRole('alert').textContent).toMatch(/at least one/);
  expect(saveSettings).not.toHaveBeenCalled();
});
it('honours a server requirement for administrator verification', () => {
  renderInTheme(<LoginOptions settings={{ ...initial, mfaRequired: true, adminMfa: true }} />);
  expect(toggle('Authenticator app').hasAttribute('disabled')).toBe(true);
});
it('sends only writable fields, guards against double submits and rolls back on conflicts', async () => {
  vi.mocked(saveSettings).mockResolvedValue({ kind: 'conflict' });
  renderInTheme(<LoginOptions settings={initial} />);
  expect(screen.queryByText('How to connect')).toBeNull();
  fireEvent.click(toggle('Email code'));
  fireEvent.click(toggle('Google'));
  expect(saveSettings).toHaveBeenCalledTimes(1);
  expect(saveSettings).toHaveBeenCalledWith({ ...update, emailCode: true });
  expect((await screen.findByRole('alert')).textContent).toMatch(/Another admin/);
  expect(toggle('Email code').getAttribute('aria-checked')).toBe('false');
});
it('uses the version returned by the server on the next save', async () => {
  vi.mocked(saveSettings)
    .mockResolvedValueOnce({ kind: 'saved', settings: { ...initial, google: true, version: 4 } })
    .mockRejectedValueOnce(new Error());
  renderInTheme(<LoginOptions settings={initial} />);
  fireEvent.click(toggle('Google'));
  await waitFor(() => expect(toggle('Google').getAttribute('aria-checked')).toBe('true'));
  fireEvent.click(toggle('Email and password'));
  const modal = screen.getByRole('alertdialog');
  expect(modal.textContent).toMatch(/Google.*private window/i);
  fireEvent.click(within(modal).getByRole('button', { name: 'Turn off passwords' }));
  expect(saveSettings).toHaveBeenLastCalledWith({
    ...update,
    google: true,
    password: false,
    version: 4,
  });
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not confirm/);
});

it.each([
  ['Email and password', { emailCode: true, mfaRequired: true }],
  ['Email and password', { emailCode: true, adminMfa: true }],
  ['Authenticator app', { emailCode: true, password: false }],
] as const)('blocks %s changes that break authenticator enrollment', (name, changes) => {
  renderInTheme(<LoginOptions settings={{ ...initial, ...changes }} />);
  fireEvent.click(toggle(name));
  expect(screen.getByRole('alert').textContent).toMatch(/password.*authenticator/i);
  expect(saveSettings).not.toHaveBeenCalled();
});

it.each([
  ['Authenticator app', /admins, IT admins and auditors/i, 'Require authenticator', 'adminMfa'],
  ['Email and password', /Email code.*private window/i, 'Turn off passwords', 'password'],
] as const)(
  'confirms %s before saving and supports cancellation',
  async (name, warning, action, key) => {
    const settings = { ...initial, emailCode: true };
    vi.mocked(saveSettings).mockResolvedValue({
      kind: 'saved',
      settings: { ...settings, [key]: !settings[key], version: 4 },
    });
    renderInTheme(<LoginOptions settings={settings} />);
    fireEvent.click(toggle(name));
    const modal = screen.getByRole('alertdialog');
    expect(modal.textContent).toMatch(warning);
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(saveSettings).not.toHaveBeenCalled();
    fireEvent.click(toggle(name));
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(saveSettings).toHaveBeenCalledExactlyOnceWith({
      ...update,
      emailCode: true,
      [key]: !settings[key],
    });
  },
);
