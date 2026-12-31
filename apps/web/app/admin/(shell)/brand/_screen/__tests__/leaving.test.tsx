import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { changePictureAction, changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../shrink', () => ({
  shrinkFor: async () => ({ contentType: 'image/png', data: 'AQ==' }),
}));
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));

const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const PAPER: BrandView = { name: null, look: null, theme: 'paper', ...PICTURELESS };
const THEMES = [
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
] as const;

const question = () => screen.queryByRole('alertdialog', { name: 'Leave without publishing?' });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const chooseIcon = async () => {
  await userEvent.upload(
    screen.getByLabelText('Change Tab icon', { selector: 'input' }),
    new File(['icon'], 'tab.png', { type: 'image/png' }),
  );
  await screen.findByRole('button', { name: 'Publish' });
};
const chooseRoom = () => userEvent.click(screen.getByRole('radio', { name: 'Room' }));
/** A click on a link of the menu. In a test no page is loaded, so only a held click is stopped. */
async function goToPeople(): Promise<boolean> {
  let isHeld = true;
  const notice = (event: Event) => {
    isHeld = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', notice);
  await userEvent.click(screen.getByRole('link', { name: 'People' }));
  document.removeEventListener('click', notice);
  return isHeld;
}

beforeEach(() => {
  resetNavigation('/admin/brand');
  vi.mocked(changeThemeAction).mockReset();
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
  renderInTheme(
    <>
      <a href="/admin/people">People</a>
      <BrandScreen current={PAPER} themes={THEMES} fallback="atlas" logo="/original.svg" />
    </>,
  );
});
afterEach(cleanup);

it('holds a link for an unpublished tab icon until Undo', async () => {
  await chooseIcon();
  expect(await goToPeople()).toBe(true);
  await userEvent.click(within(question()!).getByRole('button', { name: 'Stay here' }));
  await press('Undo');
  expect(await goToPeople()).toBe(false);
});

it('lets go at once while everything is live, also after Undo', async () => {
  expect(await goToPeople()).toBe(false);
  await chooseIcon();
  await press('Undo');
  expect(await goToPeople()).toBe(false);
  expect(question()).toBeNull();
});

it('asks before changes that are not live are lost, and keeps them for who stays', async () => {
  await chooseIcon();
  expect(await goToPeople()).toBe(true);
  expect(question()?.textContent).toContain('is not live yet, and it will be lost');
  await userEvent.click(within(question()!).getByRole('button', { name: 'Stay here' }));
  expect(navigation.push).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
});

it('goes to the page that was asked for once the answer is to leave', async () => {
  await chooseIcon();
  await goToPeople();
  await userEvent.click(within(question()!).getByRole('button', { name: 'Leave' }));
  expect(navigation.push).toHaveBeenCalledWith('/admin/people');
});

it('asks before the tab is closed too', async () => {
  const close = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(close()).toBe(false);
  await chooseRoom();
  expect(close()).toBe(true);
});

it('says what is lost while it is being published', async () => {
  vi.mocked(changePictureAction).mockReturnValue(new Promise(() => undefined));
  await chooseIcon();
  await press('Publish');
  expect(await goToPeople()).toBe(true);
  expect(
    screen.getByRole('alertdialog', { name: 'Leave while it is being published?' }).textContent,
  ).toContain('you will not see whether your changes are live');
});

const unsaved = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' });

it('saves the last change before it goes on, without a question', async () => {
  const brand: BrandView = { ...PAPER, theme: 'studio' };
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'done', brand });
  await chooseRoom();
  expect(await goToPeople()).toBe(true);
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/admin/people'));
  expect(changeThemeAction).toHaveBeenCalledExactlyOnceWith('studio', ['paper']);
  expect([question(), unsaved()]).toEqual([null, null]);
});

it('asks when the last change could not be saved', async () => {
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
  await chooseRoom();
  await goToPeople();
  await waitFor(() => expect(unsaved()).toBeTruthy());
  expect(navigation.push).not.toHaveBeenCalled();
  await userEvent.click(within(unsaved()!).getByRole('button', { name: 'Leave' }));
  expect(navigation.push).toHaveBeenCalledWith('/admin/people');
});

it('does not hold anyone for a save without an end', async () => {
  vi.mocked(changeThemeAction).mockReturnValue(new Promise(() => undefined));
  await chooseRoom();
  await goToPeople();
  await waitFor(() => expect(unsaved()).toBeTruthy(), { timeout: 4500 });
});

it('still sends a change when the page goes away before it was saved', async () => {
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
  await chooseRoom();
  expect(changeThemeAction).not.toHaveBeenCalled();
  cleanup();
  expect(changeThemeAction).toHaveBeenCalledOnce();
});
