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
    if (url.endsWith('/admin/course-emails')) {
      return Response.json({ enabled: false, problem: null, notSent: 0, unsure: 0 });
    }
    if (url.endsWith('/admin/reminders')) {
      const reminders = {
        enabled: false,
        managers: false,
        completions: false,
        daysBefore: [7, 1],
        daysAfter: [1, 7],
      };
      return Response.json({ ...reminders, problem: null, notSent: 0, unsure: 0 });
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

it('does not lead an admin who invites to a mail server they cannot change', async () => {
  answer(personWith('admin'), 403);
  await open();
  expect(row()).toBeTruthy();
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
  expect(row()).toBeTruthy();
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

it('has only course emails and reminders where companies share a mail server', async () => {
  answer(personWith('admin'), 403);
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('switch', { name: 'Course emails' })).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'Due date reminders' })).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect((await page.generateMetadata()).title).toMatch(/^Email/);
});

it('checks the permission before fetching a directly opened Email page', async () => {
  const send = answer(lesserAdmin());
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'You do not have access to this page' })).toBeTruthy();
  expect((await page.generateMetadata()).title).toMatch(/^No access/);
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('does not even ask for mail settings on a known shared install', async () => {
  const send = answer({ ...personWith('admin'), manyLms: true }, 403);
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('switch', { name: 'Course emails' })).toBeTruthy();
  expect(send.mock.calls.map(([url]) => url)).not.toContain('https://api.example.org/admin/mail');
});

it('opens Email directly for a permitted admin', async () => {
  answer();
  const page = await import('../page');
  renderInTheme(await page.default());
  expect(screen.getByRole('heading', { name: 'Email' })).toBeTruthy();
  expect(screen.getByRole('radiogroup', { name: 'Who sends your email?' })).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'Course emails' })).toBeTruthy();
  expect((await page.generateMetadata()).title).toMatch(/^Email/);
});

it('bounds the mail lookup', async () => {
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
  expect(screen.getByRole('link', { name: 'Audit log' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Invite people' }));
  expect(screen.getByRole('textbox', { name: 'Emails' })).toBeTruthy();
  expect(link()).toBeNull();
});
