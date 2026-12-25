import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lesserAdmin, personWith } from '../../../../../../test/me';
import { request, resetRequest } from '../../../../../../test/next-headers';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import * as adminApi from '../../../../../_api/admin-call';
import { ACCESS_TOKEN_COOKIE } from '../../../../../_auth/session';
import { SettingsRows } from '../../../../_ui/settings';
import AdminShellLayout from '../../../layout';
import { InviteButton } from '../../../people/_invite/InviteDialog';
import { loadInviteSetup } from '../../../people/_invite/setup';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);

const PATH = '/admin/settings/email';
const row = () => screen.queryByRole('link', { name: 'Email' });
const link = () => screen.queryByRole('link', { name: 'Set up email' });

function answer(me = personWith('admin'), status = 200) {
  const send = vi.fn(async (url: string) => {
    if (url.endsWith('/me')) {
      return Response.json(me);
    }
    if (url.endsWith('/admin/mail')) {
      return status === 200
        ? Response.json({ source: 'none' })
        : Response.json({ error: { code: 'forbidden' } }, { status });
    }
    return Response.json({ error: { code: 'not_found' } }, { status: 404 });
  });
  vi.stubGlobal('fetch', send);
  return send;
}

async function open(me = personWith('admin'), mailReady = false) {
  const setup = await loadInviteSetup(me);
  const children = (
    <>
      <SettingsRows tab="company" states={{}} />
      <InviteButton setup={{ ...setup, mailReady }} />
    </>
  );
  renderInTheme(await AdminShellLayout({ children }));
}

beforeEach(() => {
  resetRequest();
  resetNavigation('/admin/settings');
  request.cookies[ACCESS_TOKEN_COOKIE] = 'test-session';
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('offers Email in Settings and in the no-mail notice when this install permits it', async () => {
  answer();
  await open();
  expect(row()?.getAttribute('href')).toBe(PATH);
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(link()?.getAttribute('href')).toBe(PATH);
});

it('hides both entries when the API refuses this install', async () => {
  answer(personWith('admin'), 403);
  await open();
  expect(row()).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(link()).toBeNull();
});

it('does not ask about email settings for a person without platform.manage', async () => {
  const send = answer(lesserAdmin());
  await open(lesserAdmin());
  expect(row()).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(link()).toBeNull();
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('skips the mail lookup in the shell and on People when the account can use several LMSs', async () => {
  const me = { ...personWith('admin'), manyLms: true as const };
  const send = answer(me, 403);
  await open(me);
  const people = await import('../../../people/page');
  await people.default();
  expect(row()).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(link()).toBeNull();
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('leaves the invite form alone once mail works', async () => {
  answer();
  await open(undefined, true);
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(link()).toBeNull();
});

it('refuses a direct visit even for a platform admin when the install disallows it', async () => {
  answer(personWith('admin'), 403);
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'You do not have access to this page' })).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect((await page.generateMetadata()).title).toMatch(/^No access/);
});

it('checks the permission before fetching a directly opened Email page', async () => {
  const send = answer(lesserAdmin());
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'You do not have access to this page' })).toBeTruthy();
  expect((await page.generateMetadata()).title).toMatch(/^No access/);
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('refuses a direct visit without asking for mail settings on a known shared install', async () => {
  const send = answer({ ...personWith('admin'), manyLms: true }, 403);
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'You do not have access to this page' })).toBeTruthy();
  expect((await page.generateMetadata()).title).toMatch(/^No access/);
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('opens Email directly for a permitted admin', async () => {
  answer();
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'Email' })).toBeTruthy();
  expect(screen.getByRole('radiogroup', { name: 'Who sends your email?' })).toBeTruthy();
  expect((await page.generateMetadata()).title).toMatch(/^Email/);
});

it('bounds the mail lookup while drawing the shell', async () => {
  answer();
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  await open();
  expect(timeout).toHaveBeenCalledWith(1500);
});

it('keeps other settings and invites usable when reading mail settings throws', async () => {
  answer();
  const call = adminApi.callAdminApi;
  vi.spyOn(adminApi, 'callAdminApi').mockImplementation((request) =>
    request.path === '/admin/mail' ? Promise.reject(new Error('no answer')) : call(request),
  );
  await open();
  expect(row()).toBeNull();
  expect(screen.getByRole('link', { name: 'Audit log' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(screen.getByRole('textbox', { name: 'Emails' })).toBeTruthy();
  expect(link()).toBeNull();
});
