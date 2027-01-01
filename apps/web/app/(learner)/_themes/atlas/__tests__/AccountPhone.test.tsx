import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../../test/connections';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { readConnectors } from '../../../_client/my-settings';
import { disconnect, saveMyName, startSignIn } from '../../../_client/learner-api';
import { leaveFor } from '../../../_connections/away';
import { connectorOf } from '../../../_connections/connection-copy';
import { PHONE } from '../CourseSearch';
import { EMAIL, LMS, NAME, page } from './account-page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', async (original) => ({
  ...(await original<object>()),
  saveMyName: vi.fn(),
  disconnect: vi.fn(),
  startSignIn: vi.fn(),
}));

vi.mock('../../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const DETAILS = 'Your details';
const DATA = 'Your data';
const DOWNLOAD = 'Download my data';
const EDIT = 'Edit your name';
const SIGN_OUT = 'Sign out';
const AT = '2026-12-08T09:00:00.000Z';
const DRAFT = 'Ines Reed';
const APPS = /Connected apps/;
const notes = connectorOf(connection({ provider: 'notes', name: 'Lake notes' }));
const media = Object.assign(new EventTarget(), { matches: true, media: PHONE });
const main = () => within(screen.getByRole('main'));
const link = (name: string | RegExp) => main().getByRole('link', { name });
const BUTTON = 'button';
const button = (name: string | RegExp) => main().getByRole(BUTTON, { name });
const expanded = () => button(APPS).getAttribute('aria-expanded') === 'true';
const press = (name: string | RegExp) => fireEvent.click(button(name));
const field = () => main().getByRole<HTMLInputElement>('textbox', { name: 'Your name' });

function resize(phone: boolean) {
  media.matches = phone;
  act(() => {
    media.dispatchEvent(new Event('change'));
  });
}

beforeEach(() => {
  resetNavigation('/settings');
  media.matches = true;
  vi.stubGlobal('matchMedia', (query: string) =>
    query === PHONE ? media : Object.assign(new EventTarget(), { matches: false, media: query }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('uses an icon back to Home, names the account and posts to the supplied sign-out path', () => {
  renderInTheme(page());
  const back = link('Back to Home');
  expect(back.textContent).toBe('');
  expect(back.getAttribute('href')).toBe('/learner');
  expect(main().getByRole('heading', { level: 1 }).textContent).toBe('Settings');
  expect(main().getByRole('heading', { name: NAME })).toBeTruthy();
  expect(
    main()
      .getAllByText(EMAIL)
      .some((node) => !node.closest('[hidden]')),
  ).toBe(true);
  expect(link('Admin area')).toBeTruthy();
  const form = button(SIGN_OUT).closest('form')!;
  expect(form.method).toBe('post');
  expect(form.getAttribute('action')).toBe('/exit');
  expect(new FormData(form).get('returnTo')).toBe('/learner');
});

it('offers only available sections and keeps directory names read-only', () => {
  renderInTheme(page({}, false));
  expect(
    main()
      .getAllByRole(BUTTON)
      .map((b) => b.textContent),
  ).toEqual([DETAILS, DATA]);
  press(DETAILS);
  expect(main().queryByRole(BUTTON, { name: EDIT })).toBeNull();
  press(DATA);
  expect(button(DOWNLOAD)).toBeTruthy();
});

it('keeps one export in flight and its error across rotations', async () => {
  const response = Promise.withResolvers<Response>();
  const send = vi.fn((_: string) => response.promise);
  // The bell at the top asks for its own number.
  const exports = () => send.mock.calls.filter(([url]) => url.endsWith('/data-export'));
  vi.stubGlobal('fetch', send);
  renderInTheme(page());
  press(DATA);
  press(DOWNLOAD);
  resize(false);
  expect(button(DOWNLOAD).getAttribute('aria-disabled')).toBe('true');
  press(DOWNLOAD);
  expect(exports()).toHaveLength(1);
  await act(async () => response.resolve(new Response(null, { status: 500 })));
  const error = /The file could not be made/;
  expect(main().getByText(error)).toBeTruthy();
  resize(true);
  const message = main().getByRole('status', { name: 'Download' });
  expect(message.textContent).toMatch(error);
});

it('keeps a draft across toggles and rotation and reports a saved name', async () => {
  vi.mocked(saveMyName).mockResolvedValue({
    ok: true,
    data: { displayName: DRAFT, canChange: true },
  });
  renderInTheme(page());
  press(DETAILS);
  press(EDIT);
  fireEvent.change(field(), { target: { value: DRAFT } });
  press(DETAILS);
  press(DATA);
  press(DETAILS);
  expect(field().value).toBe(DRAFT);
  resize(false);
  expect(main().queryByText(DETAILS)).toBeNull();
  expect(field().value).toBe(DRAFT);
  resize(true);
  expect(field().value).toBe(DRAFT);
  press('Save');
  expect(await main().findByText(`Your name is now ${DRAFT}.`)).toBeTruthy();
  await waitFor(() => expect(button(EDIT)).toBe(document.activeElement));
});

it('shows the warning after an unfinished sign-in and lets the learner close it', () => {
  leaveFor(notes);
  renderInTheme(page({ connectors: [notes] }));
  expect(expanded()).toBe(true);
  expect(main().getByRole('alert').textContent).toMatch(/Lake notes was not connected/);
  press(APPS);
  expect(expanded()).toBe(false);
});

it('reopens the row if connecting fails after the learner closes it', async () => {
  vi.mocked(startSignIn).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 500, requestId: null },
  });
  renderInTheme(page({ connectors: [notes] }));
  press(APPS);
  press('Connect Lake notes');
  press(APPS);
  expect(expanded()).toBe(false);
  const warning = await main().findByRole('alert');
  expect(warning.textContent).toMatch(/Lake notes could not be opened/);
  expect(expanded()).toBe(true);
});

it('keeps the receipt and updates the count after a disconnect', async () => {
  vi.mocked(disconnect).mockResolvedValue({ ok: true, data: null });
  vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items: [] } });
  const app = connectorOf(connected({ name: 'Lake notes' }));
  const props = { connectors: [app], justConnected: app.name };
  const { rerender } = renderInTheme(page(props));
  await waitFor(() => expect(button(APPS).textContent).toContain('1'));
  expect(expanded()).toBe(true);
  rerender(page({ connectors: props.connectors }));
  expect(main().getByText('Lake notes is connected.')).toBeTruthy();
  press('Disconnect Lake notes');
  const dialog = within(screen.getByRole('alertdialog'));
  fireEvent.click(dialog.getByRole(BUTTON, { name: 'Disconnect' }));
  expect(await main().findByText('Lake notes is disconnected.')).toBeTruthy();
  await waitFor(() => expect(button(APPS).textContent).toContain('0'));
  rerender(page());
  expect(main().getByText(/is disconnected/)).toBeTruthy();
});

it('marks each row whose panel has a heading with the same words, and no other', () => {
  const acceptedAt = { acceptedAt: AT, acceptedVersion: 1, version: 1 };
  const policy = { id: LMS[0]!.id, title: 'Code of conduct', url: null, ...acceptedAt };
  const all = { calendar: { since: null }, google: AT, lms: LMS, policies: [policy] };
  renderInTheme(page({ ...all, connectors: [notes] }));
  const rows = main()
    .getAllByRole(BUTTON)
    .filter((row) => row.hasAttribute('aria-controls'));
  const words = rows.map((row) => row.firstChild?.textContent);
  expect(words).toEqual(expect.arrayContaining(['Sign-in', 'My LMSs', 'Calendar', 'Policies']));
  for (const [index, row] of rows.entries()) {
    const panel = document.getElementById(row.getAttribute('aria-controls')!)!;
    const headings = [...panel.querySelectorAll('h2')].map((heading) => heading.textContent);
    expect(panel.hasAttribute('data-repeats')).toBe(headings.includes(words[index]!));
  }
});

it('keeps calendar recovery, sign-in, LMS switching and the desktop download', () => {
  const { rerender } = renderInTheme(
    page({ calendar: 'failed', google: AT, desktopApp: true, lms: LMS }),
  );
  expect(button('Try again')).toBeTruthy();
  expect(link('Desktop app')).toBeTruthy();
  press('Sign-in');
  expect(main().getByRole('region', { name: 'Sign-in' })).toBeTruthy();
  press('My LMSs');
  expect(link(/Reader/)).toBeTruthy();
  rerender(page({ calendar: { since: null } }));
  expect(button('Make a link')).toBeTruthy();
});
