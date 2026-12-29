import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../test/me';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe, type MeResult } from '../../../_api/me';
import { loadBrand } from '../../../_api/brand';
import { fetchMailStatus } from '../../../_api/invites';
import { loadMailSettings } from '../../../_api/mail';
import { fetchSetup } from '../../../_api/setup';
import Setup, { generateMetadata } from '../page';
import { DONE, FRESH, PLAIN } from './kit';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/setup', () => ({ fetchSetup: vi.fn() }));
vi.mock('../../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../../_api/invites', () => ({ fetchMailStatus: vi.fn() }));
vi.mock('../../../_api/mail', () => ({ loadMailSettings: vi.fn() }));
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({}));
vi.mock('../../_ui/maker-ground.webp', () => ({ default: { src: '/paper.webp' } }));
vi.mock('../../(shell)/courses/_cover/photos/desk-sunset.webp', () => ({
  default: { src: '/photo.webp' },
}));
vi.mock('../../../(learner)/_themes/studio/room.webp', () => ({
  default: { src: '/room.webp' },
}));

beforeEach(() => {
  resetNavigation('/admin/setup');
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
  vi.mocked(loadBrand).mockResolvedValue(PLAIN);
  vi.mocked(fetchMailStatus).mockResolvedValue({ ok: false, kind: 'forbidden' });
  vi.mocked(loadMailSettings).mockResolvedValue({ ok: false, kind: 'forbidden' });
});
afterEach(cleanup);

it('opens setup without duplicate React keys', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  const errors = vi.spyOn(console, 'error');
  try {
    renderInTheme(await Setup());
    expect(errors.mock.calls.map(([message]) => message)).not.toContainEqual(
      expect.stringContaining('same key'),
    );
  } finally {
    errors.mockRestore();
  }
});

it.each<[MeResult, string]>([
  [signedInAs(), 'You do not have admin access'],
  [signedInAs('manager'), 'You do not have access to this page'],
  [{ kind: 'deactivated' }, 'Your account is turned off'],
  [{ kind: 'unavailable', reason: 'auth' }, 'The sign-in server is not answering'],
  [{ kind: 'error', requestId: 'req-1' }, 'Something went wrong'],
])('uses the usual admin state and skips setup for %j', async (me, heading) => {
  vi.mocked(loadMe).mockResolvedValue(me);
  renderInTheme(await Setup());
  expect(screen.getByRole('heading', { level: 1, name: heading })).toBeTruthy();
  const title = heading.includes('this page') ? 'No access' : heading;
  expect(await generateMetadata()).toEqual({ title: `${title} · Your LMS admin` });
  expect(fetchSetup).not.toHaveBeenCalled();
});

it('has the name of the company in the browser tab, once it has one', async () => {
  expect(await generateMetadata()).toEqual({ title: 'Set up your LMS · Your LMS admin' });
  vi.mocked(loadBrand).mockResolvedValue({ ...PLAIN, name: 'Harbor' });
  expect(await generateMetadata()).toEqual({ title: 'Set up your LMS · Harbor admin' });
});

const OTHER = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const setupOf = (id: string) =>
  Setup({ searchParams: Promise.resolve({ step: 'brand', new: id }) });

it.each<MeResult>([signedInAs('it_admin'), signedInAs()])(
  'opens the new LMS it was for again when another one is open meanwhile',
  async (me) => {
    vi.mocked(loadMe).mockResolvedValue(me);
    await expect(setupOf(OTHER)).rejects.toThrow();
    expect(navigation.redirect).toHaveBeenCalledExactlyOnceWith(
      `/account/lms/open?id=${OTHER}&setup=new`,
    );
    expect(fetchSetup).not.toHaveBeenCalled();
  },
);

it('stays when the LMS it is for is the one that is open', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  const me = signedInAs('it_admin');
  vi.mocked(loadMe).mockResolvedValue(me);
  renderInTheme(await setupOf(me.kind === 'ok' ? me.me.organisationId : ''));
  expect(screen.getByRole('textbox', { name: 'Company website' })).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeTruthy();
});

it('is the sign-in page for a signed-out person, and comes back to setup', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  const { container } = renderInTheme(await Setup());
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  const returnTo = container.querySelector<HTMLInputElement>('input[name="returnTo"]');
  expect(returnTo?.value).toBe('/admin/setup');
  expect(fetchSetup).not.toHaveBeenCalled();
});

it('reads setup before rendering for a person with just platform.manage', async () => {
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: { ...personWith(), permissions: ['platform.manage'] },
  });
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  const page = await Setup();
  expect(fetchSetup).toHaveBeenCalledOnce();
  renderInTheme(page);
  expect(screen.queryByRole('textbox', { name: 'Company website' })).toBeNull();
  expect(screen.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeTruthy();
});

it('skips email settings when the account can use several LMSs', async () => {
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: { ...personWith('admin'), manyLms: true },
  });
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  renderInTheme(await Setup());
  expect(screen.getByRole('list', { name: 'Setup steps' }).children).toHaveLength(3);
  expect(loadMailSettings).not.toHaveBeenCalled();
});

it('offers a retry and the safe reference if saved answers could not be read', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: false, kind: 'unreadable', requestId: 'req-52' });
  renderInTheme(await Setup());
  expect(screen.getByText('req-52')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByRole('radiogroup')).toBeNull();
});

it('shows the signed-out screen if the session ends between the checks', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: false, kind: 'signed_out' });
  renderInTheme(await Setup());
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
});

it('focuses Ready when the server revalidates setup with a new version after saving', async () => {
  vi.mocked(fetchSetup)
    .mockResolvedValueOnce({ ok: true, data: FRESH })
    .mockResolvedValueOnce({ ok: true, data: DONE });
  navigation.search = '?step=people';
  const { rerender } = renderInTheme(await Setup());
  navigation.search = '?step=ready';
  rerender(await Setup());
  expect(screen.getByRole('heading', { name: 'Your LMS is ready' })).toBe(document.activeElement);
});

it.each([
  [{ source: 'none' }, 4],
  [{ source: 'saved' }, 4],
  [{ source: 'server' }, 3],
  // What cannot be saved is not asked for.
  [{ source: 'none', needsKey: true }, 3],
] as const)('with email settings %o setup has %d steps', async (data, count) => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  vi.mocked(loadMailSettings).mockResolvedValue({ ok: true, data });
  renderInTheme(await Setup());
  expect(screen.getByRole('list', { name: 'Setup steps' }).children).toHaveLength(count);
});

it.each([
  ['paper', '/photo.webp'],
  ['studio', '/room.webp'],
  ['atlas', '/photo.webp'],
] as const)('shows a photo in the preview of the %s theme, not its paper', async (theme, src) => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FRESH });
  vi.mocked(loadBrand).mockResolvedValue({ ...PLAIN, theme });
  const { container } = renderInTheme(await Setup());
  expect(container.innerHTML).toContain(src);
  expect(container.innerHTML).not.toContain('/paper.webp');
});
