import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { changeLookAction, changePictureAction, changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY, resetNameOf } from '../copy';
import { shrinkFor } from '../shrink';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
vi.mock('../shrink', () => ({ shrinkFor: vi.fn() }));
vi.mock('../why-not', () => ({ whyNot: vi.fn() }));

/** As this tab was opened. */
const OPENED: BrandView = {
  name: null,
  look: null,
  theme: 'paper',
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};
const THEMES = [
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
] as const;
const BODY = { contentType: 'image/webp', data: 'AAAA' } as const;
const NAVY = { mainColor: '#1F3A68', accentColor: '#E07A3F' };
const PLUM = { mainColor: '#6B2D5C', accentColor: '#E88D7D' };

const screenOf = (current: BrandView) => (
  <BrandScreen current={current} themes={THEMES} fallback="paper" logo="/original.svg" />
);
const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const waits = () => screen.getByRole('status', { name: COPY.state }).textContent;
const canPublish = () =>
  screen.queryByRole<HTMLButtonElement>('button', { name: COPY.publish })?.disabled === false;
const logo = () =>
  screen.getByText(COPY.yourLogo).closest('[data-over]')?.querySelector('img')?.getAttribute('src');
const chooseLogo = async () => {
  vi.mocked(shrinkFor).mockResolvedValueOnce(BODY);
  const field = screen.getByLabelText(`Change ${COPY.yourLogo}`, { selector: 'input' });
  await userEvent.upload(field, new File(['x'], 'logo.png', { type: 'image/png' }));
  await waitFor(() => expect(logo()).toBe('data:image/webp;base64,AAAA'));
};
/** Colors and the theme save themselves. */
const saves = async () => {
  await screen.findByText(COPY.saved, {}, { timeout: 3000 });
};
const publishAll = async () => {
  await press(COPY.publish);
  await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'failed' });
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
});
afterEach(cleanup);

it('resets only the icon seen before publishing, even after a color save reveals a new icon', async () => {
  const version = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
  const brand = { ...OPENED, look: NAVY, icon: '/icon?v=new', iconVersion: 'new' };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'icon_changed' });
  renderInTheme(screenOf({ ...OPENED, icon: `/icon?v=${version}`, iconVersion: version }));
  await press('Change Tab icon');
  await press(resetNameOf('icon'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await userEvent.click(radio('Navy and orange'));
  await saves();
  await press(COPY.publish);
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledWith('icon', null, version));
  expect(screen.getByRole('alert').textContent).toContain('Reload');
  await press(COPY.publish);
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledTimes(2));
  expect(changePictureAction).toHaveBeenLastCalledWith('icon', null, version);
});

it('keeps the original version while an icon file is being read across another save', async () => {
  const version = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
  const pending = Promise.withResolvers<typeof BODY>();
  const brand = { ...OPENED, look: NAVY, icon: '/icon?v=new', iconVersion: 'new' };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'icon_changed' });
  vi.mocked(shrinkFor).mockReturnValueOnce(pending.promise);
  renderInTheme(screenOf({ ...OPENED, icon: `/icon?v=${version}`, iconVersion: version }));
  const file = new File(['x'], 'icon.png', { type: 'image/png' });
  await userEvent.upload(screen.getByLabelText('Change Tab icon', { selector: 'input' }), file);
  await userEvent.click(radio('Navy and orange'));
  await saves();
  await act(async () => pending.resolve(BODY));
  await press(COPY.publish);
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledWith('icon', BODY, version));
});

it('goes along with a theme another tab published, when only a logo was changed here', async () => {
  const brand: BrandView = { ...OPENED, theme: 'studio', logo: '/logo?v=1' };
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'done', brand });
  renderInTheme(screenOf(OPENED));
  await chooseLogo();
  await publishAll();
  expect([radio('Room').checked, waits(), canPublish()]).toEqual([true, '', false]);
  expect(changeThemeAction).not.toHaveBeenCalled();
});

it('goes along with a color another tab published, when only the theme was changed here', async () => {
  const brand: BrandView = { ...OPENED, theme: 'studio', look: NAVY };
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'done', brand });
  renderInTheme(screenOf(OPENED));
  await userEvent.click(radio('Room'));
  await saves();
  expect([radio('Navy and orange').checked, waits(), canPublish()]).toEqual([true, '', false]);
  expect(changeLookAction).not.toHaveBeenCalled();
});

it.each([true, false])('keeps a newer Second when saving Main (theme first: %s)', async (theme) => {
  const brand: BrandView = { ...OPENED, theme: theme ? 'studio' : 'paper', look: NAVY };
  vi.mocked(changeThemeAction).mockResolvedValueOnce({
    kind: 'done',
    brand: { ...brand, look: { ...NAVY, mainColor: PLUM.mainColor } },
  });
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  renderInTheme(screenOf({ ...OPENED, look: PLUM }));
  if (theme) {
    await userEvent.click(radio('Room'));
  }
  await press('Main color, ' + PLUM.mainColor);
  const input = screen.getByLabelText('Color code');
  fireEvent.change(input, { target: { value: NAVY.mainColor } });
  await press('Done');
  await saves();
  expect(vi.mocked(changeLookAction).mock.calls.map((call) => call.slice(0, 2))).toEqual([
    [{ mainColor: NAVY.mainColor }, theme ? NAVY.accentColor : PLUM.accentColor],
  ]);
  expect(radio('Navy and orange').checked).toBe(true);
  expect(canPublish()).toBe(false);
});

it('shows a logo another tab published, when only a color was changed here', async () => {
  const brand: BrandView = { ...OPENED, look: NAVY, logo: '/logo?v=1' };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  renderInTheme(screenOf(OPENED));
  await userEvent.click(radio('Navy and orange'));
  await saves();
  expect([logo(), waits(), canPublish()]).toEqual(['/logo?v=1', '', false]);
});

it('does not take away a logo of another tab because one was dropped here and taken back', async () => {
  const brand: BrandView = { ...OPENED, look: NAVY, logo: '/logo?v=1' };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  renderInTheme(screenOf(OPENED));
  await chooseLogo();
  await press('Change Logo');
  await press(resetNameOf('logo'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await userEvent.click(radio('Navy and orange'));
  await saves();
  expect([logo(), waits(), canPublish()]).toEqual(['/logo?v=1', '', false]);
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('keeps what was changed here, also where another tab published something else', async () => {
  const brand: BrandView = { ...OPENED, theme: 'studio', look: NAVY };
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'done', brand });
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'failed' });
  renderInTheme(screenOf(OPENED));
  await userEvent.click(radio('Room'));
  await userEvent.click(radio('Plum and coral'));
  await screen.findByText(COPY.notSaved, {}, { timeout: 3000 });
  expect(vi.mocked(changeLookAction).mock.calls.map(([look]) => look)).toEqual([PLUM]);
  expect(radio('Plum and coral').checked).toBe(true);
});

it('never saves over a color someone else changed meanwhile, and offers to reload', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'brand_changed' });
  renderInTheme(screenOf(OPENED));
  await userEvent.click(radio('Plum and coral'));
  expect(await screen.findByText(/Someone else changed this/, {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reload this page' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: COPY.tryAgain })).toBeNull();
  expect(radio('Plum and coral').checked).toBe(true);
});

it('stays with what was published when an older page is drawn after it', async () => {
  const brand: BrandView = { ...OPENED, theme: 'studio' };
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'done', brand });
  const { rerender } = renderInTheme(screenOf(OPENED));
  await userEvent.click(radio('Room'));
  await saves();
  rerender(screenOf({ ...OPENED, look: null }));
  expect([radio('Room').checked, waits(), canPublish()]).toEqual([true, '', false]);
});
