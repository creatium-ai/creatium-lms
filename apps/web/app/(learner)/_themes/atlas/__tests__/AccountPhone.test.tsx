import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected } from '../../../../../test/connections';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { readConnectors } from '../../../_client/my-settings';
import { disconnect, saveMyName } from '../../../_client/learner-api';
import { connectorOf } from '../../../_connections/connection-copy';
import type { SettingsProps } from '../../types';
import { PHONE } from '../CourseSearch';
import { Frame } from '../Frame';
import { Settings } from '../Settings';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', async (original) => ({
  ...(await original<object>()),
  saveMyName: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock('../../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const EMAIL = 'ines@example.org';
const NAME = 'Ines Moreau';
const DETAILS = 'Your details';
const DATA = 'Your data';
const EDIT = 'Edit your name';
const SIGN_OUT = 'Sign out';
const AT = '2026-12-08T09:00:00.000Z';
const DRAFT = 'Ines Reed';
const APPS = /Connected apps/;
const media = Object.assign(new EventTarget(), { matches: true, media: PHONE });
const main = () => within(screen.getByRole('main'));
const link = (name: string | RegExp) => main().getByRole('link', { name });
const BUTTON = 'button';
const button = (name: string | RegExp) => main().getByRole(BUTTON, { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const field = () => main().getByRole<HTMLInputElement>('textbox', { name: 'Your name' });

function page(props: Partial<SettingsProps> = {}, canChangeName = true) {
  return (
    <Frame
      person={{ name: NAME, hasAdminAccess: canChangeName }}
      account={{ email: EMAIL, canChangeName }}
      brand={{ logo: 'Lake', owner: 'Lake', picture: null }}
      background={null}
      look={null}
      signOutPath={canChangeName ? '/exit' : null}
    >
      <Settings connectors={[]} {...props} />
    </Frame>
  );
}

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
  expect(button('Download my data')).toBeTruthy();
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
  expect(button(EDIT)).toBe(document.activeElement);
});

it('keeps the receipt and updates the count after a disconnect', async () => {
  vi.mocked(disconnect).mockResolvedValue({ ok: true, data: null });
  vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items: [] } });
  const app = connectorOf(connected({ name: 'Lake notes' }));
  const props = { connectors: [app], justConnected: app.name };
  const { rerender } = renderInTheme(page(props));
  expect(button(APPS).textContent).toContain('1');
  expect(button(APPS).getAttribute('aria-expanded')).toBe('true');
  rerender(page({ connectors: props.connectors }));
  expect(main().getByText('Lake notes is connected.')).toBeTruthy();
  press('Disconnect Lake notes');
  const dialog = within(screen.getByRole('alertdialog'));
  fireEvent.click(dialog.getByRole(BUTTON, { name: 'Disconnect' }));
  expect(await main().findByText('Lake notes is disconnected.')).toBeTruthy();
  expect(button(APPS).textContent).toContain('0');
  rerender(page());
  expect(main().getByText(/is disconnected/)).toBeTruthy();
});

it('keeps calendar recovery, sign-in, LMS switching and the desktop download', () => {
  const lms = [
    {
      name: 'Brook',
      id: 'lake',
      role: 'Reader',
      open: true,
      runs: false,
      logo: null,
      address: null,
    },
  ];
  const { rerender } = renderInTheme(
    page({ calendar: 'failed', google: AT, desktopApp: true, lms }),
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
