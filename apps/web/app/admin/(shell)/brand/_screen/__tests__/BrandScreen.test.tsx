import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView, PictureKind } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLookAction, changePictureAction, changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY, failureOf, PICTURE_NAMES, resetNameOf } from '../copy';
import { shrinkFor } from '../shrink';
import { whyNot } from '../why-not';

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

const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const NONE: BrandView = { name: null, look: null, theme: null, ...PICTURELESS };
const THEMES = [
  { id: 'atlas', name: 'Atlas', picture: '/standard.webp' },
  { id: 'paper', name: 'Paper', picture: '/standard.webp' },
  { id: 'studio', name: 'Room', picture: '/room.webp' },
] as const;
const BODY = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const PICKED = 'data:image/webp;base64,UklGRg==';
const FILE = new File(['x'], 'office.png', { type: 'image/png' });
const { signIn, background, adminHome } = PICTURE_NAMES;

const show = (current: Partial<BrandView> = {}, previewFonts = false) =>
  renderInTheme(
    <BrandScreen
      current={{ ...NONE, ...current }}
      themes={THEMES}
      fallback="atlas"
      logo="/original.svg"
      ownAddress
      previewFonts={previewFonts}
    />,
  );
const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const publish = () => button(COPY.publish);
/** What waits to be published, in words. */
const bar = () => screen.queryByText(/not live yet:/)?.textContent;
const placeOf = () => document.querySelector<HTMLElement>('[data-live-state]') as HTMLElement;
const card = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });
/** The picture is drawn beside its name, which says what it is. */
const sourceOf = (name: string) =>
  screen.getByText(name).closest('[data-over]')?.querySelector('img')?.getAttribute('src');
const choose = (name: string) =>
  userEvent.upload(
    screen.getByLabelText(new RegExp(`^Change ${name}$`), { selector: 'input' }),
    FILE,
  );
const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const goBack = (kind: PictureKind) => press(resetNameOf(kind));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(shrinkFor).mockResolvedValue(BODY);
});
afterEach(cleanup);

describe('the Brand page', () => {
  it('keeps the optional company font preview independent of publishing', async () => {
    show({}, true);
    await press('Change font');
    await userEvent.click(screen.getByRole('checkbox', { name: /license/ }));
    expect(within(card('Font')).getAllByText('Choose file')).toHaveLength(3);
    expect(publish()?.disabled).toBe(true);
    expect(changeLookAction).not.toHaveBeenCalled();
    expect(changePictureAction).not.toHaveBeenCalled();
  });

  it('has six cards, one Change button for each picture, and nothing to publish', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      COPY.website,
      COPY.logo,
      COPY.color,
      'Font',
      COPY.theme,
      'Pictures',
    ]);
    expect(button(`Change ${COPY.yourLogo}`)?.textContent).toBe('Change');
    for (const name of [signIn, background, adminHome]) {
      expect(button(`Change ${name}`)?.textContent).toBe('Change');
      expect(screen.queryByText(COPY.reset)).toBeNull();
    }
    expect(radio('Teal').checked).toBe(true);
    expect(sourceOf(COPY.yourLogo)).toBe('/original.svg');
    expect(sourceOf(background)).toBe('/standard.webp');
    expect(sourceOf(signIn)).toBe('/entry/team.webp');
    expect(publish()?.disabled).toBe(true);
    // What a file may be is said only once one is refused.
    expect(screen.queryByText(/PNG|SVG|px/)).toBeNull();
  });

  it('keeps only the theme hint and named color controls, without a sample', async () => {
    show();
    expect(screen.getByText(COPY.themeHint)).toBeTruthy();
    expect(screen.queryByText('One picture for each of these pages.')).toBeNull();
    expect(screen.queryByRole('img', { name: 'A button and a link in this color' })).toBeNull();
    await userEvent.click(radio('Black'));
    expect(radio('Black').checked).toBe(true);
    expect(radio('Teal').checked).toBe(false);
    expect(within(card(COPY.color)).queryByRole('link')).toBeNull();
  });

  it('publishes a color with the standard gold, and only that', async () => {
    const look = { ...STANDARD_LOOK, mainColor: '#1D2424' };
    vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...NONE, look } });
    show();
    await userEvent.click(radio('Black'));
    expect(changeLookAction).not.toHaveBeenCalled();
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
    expect(changeLookAction).toHaveBeenCalledWith(look);
    expect(changePictureAction).not.toHaveBeenCalled();
    expect(publish()?.disabled).toBe(true);
  });

  it('takes any other color, and has nothing to publish once the first is back', async () => {
    show();
    await press('Your own color');
    const dialog = within(await screen.findByRole('dialog', { name: 'Your own color' }));
    const hex = dialog.getAllByRole('textbox')[0] as HTMLElement;
    fireEvent.change(hex, { target: { value: '#7a1f2b' } });
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button('Your own color, #7A1F2B')).toBeTruthy();
    expect(radio('Teal').checked).toBe(false);
    expect(publish()?.disabled).toBe(false);
    await userEvent.click(radio('Teal'));
    expect(publish()?.disabled).toBe(true);
  });

  it('keeps the accent in use when Escape puts the color back', async () => {
    show({ look: { mainColor: '#7A1F2B', accentColor: '#2255CC' } });
    await userEvent.click(screen.getByRole('button', { name: /^Your own color/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Color code' }), {
      target: { value: '#1D2424' },
    });
    // Behind the open picker the page is hidden from assistive technology.
    await screen.findByRole('button', { name: COPY.publish, hidden: true });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(publish()?.disabled).toBe(true));
  });

  it('publishes a logo and every picture together', async () => {
    const own = { logo: '/logo', icon: '/icon', background: '/b', signIn: '/s', adminHome: '/a' };
    const brand: BrandView = { ...NONE, ...own };
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
    show();
    for (const name of [COPY.yourLogo, COPY.icon, signIn, background, adminHome]) {
      await choose(name);
      await waitFor(() => expect(sourceOf(name)).toBe(PICKED));
    }
    await press(COPY.publish);
    await waitFor(() => expect(sourceOf(adminHome)).toBe('/a'));
    expect(vi.mocked(changePictureAction).mock.calls).toEqual([
      ['logo', BODY],
      ['icon', BODY, 'none'],
      ['background', BODY],
      ['signIn', BODY],
      ['adminHome', BODY],
    ]);
  });

  it.each([
    ['icon', COPY.icon, '/maker-icon.svg'],
    ['background', background, '/standard.webp'],
    ['signIn', signIn, '/entry/team.webp'],
  ] as const)('goes back to the original %s picture', async (kind, name, original) => {
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: NONE });
    show({ [kind]: '/own' });
    await goBack(kind);
    expect(button(`Change ${name}`)).toBe(document.activeElement);
    expect(screen.queryByText(COPY.reset)).toBeNull();
    expect(sourceOf(name)).toBe(original);
    await press(COPY.publish);
    // An icon also says which version it replaces.
    const seen = kind === 'icon' ? ['none'] : [];
    expect(changePictureAction).toHaveBeenCalledWith(kind, null, ...seen);
  });

  it('shows a logo of its own on the tile it has in the menu, and the original as it was', () => {
    const groundOf = () => {
      const picture = screen.getByText(COPY.yourLogo).closest('[data-over]')?.querySelector('img');
      return getComputedStyle(picture?.parentElement as HTMLElement).backgroundColor;
    };
    const { unmount } = show({ logo: '/logo' });
    const own = groundOf();
    expect(own).toBe('rgb(253, 251, 247)');
    unmount();
    show();
    expect(groundOf()).not.toBe(own);
  });

  it('forgets a logo taken back before it was published', async () => {
    show();
    await choose(COPY.yourLogo);
    await goBack('logo');
    expect(publish()?.disabled).toBe(true);
  });

  it('has no sign-in picture where companies have no address of their own', () => {
    renderInTheme(
      <BrandScreen current={NONE} themes={THEMES} fallback="atlas" logo="/original.svg" />,
    );
    expect(button(`Change ${signIn}`)).toBeNull();
    expect(button(`Change ${background}`)).toBeTruthy();
  });

  it.each(['unreadable', 'tooLarge'] as const)(
    'says why a file could not be used: %s',
    async (why) => {
      vi.mocked(shrinkFor).mockResolvedValue(null);
      vi.mocked(whyNot).mockResolvedValue(why);
      show();
      await choose(signIn);
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(COPY[why]));
      expect(publish()?.disabled).toBe(true);
    },
  );

  it('shows a company’s storage limit in its own words, and keeps the picture', async () => {
    const message = 'Your company has used its 1 MB.';
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'company_limit', message });
    show();
    await choose(adminHome);
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message));
    expect(sourceOf(adminHome)).toBe(PICKED);
  });

  it('keeps what was chosen when publishing fails, so it can be tried again', async () => {
    vi.mocked(changeLookAction).mockRejectedValue(new Error('offline'));
    show();
    await userEvent.click(radio('Gold'));
    await press(COPY.publish);
    const words = failureOf('unreachable');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(words));
    expect(radio('Gold').checked).toBe(true);
    expect(publish()?.disabled).toBe(false);
  });

  it.each([
    [true, 'You opened another LMS. Only some of your changes were saved.'],
    [false, 'You opened another LMS. Nothing was changed.'],
  ])('says what was saved before another LMS was opened (some: %s)', async (some, words) => {
    vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: NONE });
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'company_changed' });
    show();
    if (some) {
      await userEvent.click(radio('Black'));
    }
    await choose(COPY.yourLogo);
    await press(COPY.publish);
    expect(await screen.findByText(words)).toBeTruthy();
    expect(changeLookAction).toHaveBeenCalledTimes(some ? 1 : 0);
    expect(button('Reload this page')).toBeTruthy();
  });

  it('remembers the part that was saved when a later one fails', async () => {
    const look = { ...STANDARD_LOOK, mainColor: '#1D2424' };
    vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...NONE, look } });
    vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'unreachable' });
    show();
    await userEvent.click(radio('Black'));
    await choose(COPY.yourLogo);
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));

    vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: NONE });
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: NONE });
    await userEvent.click(radio('Teal'));
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
    expect(vi.mocked(changeLookAction).mock.calls).toEqual([[look], [STANDARD_LOOK]]);
  });
});

describe('the learner theme', () => {
  it('is one choice of all themes, the default until one is picked', () => {
    show();
    const group = within(screen.getByRole('radiogroup', { name: COPY.theme }));
    expect(group.getAllByRole('radio')).toHaveLength(THEMES.length);
    expect([radio('Atlas').checked, radio('Room').checked]).toEqual([true, false]);
    cleanup();
    show({ theme: 'studio' });
    expect(radio('Room').checked).toBe(true);
  });

  it('is published with the page, and changes only what learners see', async () => {
    const brand: BrandView = { ...NONE, theme: 'studio' };
    vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'done', brand });
    show();
    await userEvent.click(radio('Room'));
    expect(sourceOf(background)).toBe('/room.webp');
    expect(bar()).toBe('1 change is not live yet: Learner theme');
    expect(changeThemeAction).not.toHaveBeenCalled();
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
    expect(vi.mocked(changeThemeAction).mock.calls).toEqual([['studio']]);
    expect(changeLookAction).not.toHaveBeenCalled();
    expect(publish()?.disabled).toBe(true);
  });

  it('is picked with the arrow keys, and has nothing to publish once it is back', async () => {
    show();
    radio('Atlas').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(radio('Paper').checked).toBe(true);
    expect(publish()?.disabled).toBe(false);
    await userEvent.keyboard('{ArrowLeft}');
    expect(publish()?.disabled).toBe(true);
  });
});

describe('what is not live yet', () => {
  it('is nothing at first, and the page says so', () => {
    show();
    expect(screen.queryByText('Everything here is live.')).toBeNull();
    expect([bar(), publish()?.disabled, button(COPY.undo)]).toEqual([undefined, true, null]);
    expect(screen.queryByText(COPY.notLive)).toBeNull();
    expect(screen.queryByText(COPY.live)).toBeNull();
  });

  it('is counted, named and marked where it is, also for a screen reader', async () => {
    show();
    await userEvent.click(radio('Room'));
    expect(within(card(COPY.theme)).getByText(COPY.notLive)).toBeTruthy();
    expect(screen.getByText(COPY.live).closest('label')?.textContent).toContain('Atlas');
    await choose(background);
    await waitFor(() =>
      expect(bar()).toBe('2 changes are not live yet: Learner theme, Learner home'),
    );
    expect(screen.getByRole('status', { name: COPY.state }).textContent).toBe(bar());
    expect(screen.getAllByText(COPY.notLive)).toHaveLength(3);
    expect(document.querySelector('[data-live-state] [aria-hidden="true"]')?.textContent).toBe(
      COPY.notLive,
    );
    expect(within(card(COPY.pictures)).getByText(COPY.notLive)).toBeTruthy();
    expect(screen.queryByText('Everything here is live.')).toBeNull();
  });

  it('is all taken back with Undo, which says so where the bar was', async () => {
    show({ theme: 'paper', logo: '/logo' });
    await userEvent.click(radio('Room'));
    await userEvent.click(radio('Gold'));
    await goBack('logo');
    await press(COPY.undo);
    expect([radio('Paper').checked, radio('Teal').checked]).toEqual([true, true]);
    expect(sourceOf(COPY.yourLogo)).toBe('/logo');
    expect([bar(), publish()?.disabled]).toEqual([undefined, true]);
    // The button went away with the bar, and the focus must not go with it.
    expect(document.activeElement?.textContent).toBe(COPY.undone);
    expect(changeThemeAction).not.toHaveBeenCalled();
  });

  it('leaves the focus on what it says once all is published', async () => {
    const brand: BrandView = { ...NONE, theme: 'studio' };
    vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'done', brand });
    show();
    await userEvent.click(radio('Room'));
    await press(COPY.publish);
    await waitFor(() => expect(document.activeElement?.textContent).toBe(COPY.published));
    await userEvent.click(radio('Paper'));
    expect(screen.queryByText(COPY.published)).toBeNull();
    expect(screen.getByText(COPY.live).closest('label')?.textContent).toContain('Room');
    // Going back by hand leaves the focus where it is.
    await userEvent.click(radio('Room'));
    expect(document.activeElement).toBe(radio('Room'));
  });

  it('keeps what is still to publish in the bar when only some was saved', async () => {
    const brand: BrandView = { ...NONE, theme: 'studio' };
    vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'done', brand });
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'failed' });
    show();
    await userEvent.click(radio('Room'));
    await choose(COPY.yourLogo);
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect(bar()).toBe('1 change is not live yet: Logo');
  });

  it('gives its place to why it failed, with the same two buttons', async () => {
    vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
    show();
    await userEvent.click(radio('Room'));
    await press(COPY.publish);
    const words = failureOf('failed');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(words));
    expect(screen.getAllByText(words), 'said once').toHaveLength(1);
    expect(within(placeOf()).getAllByRole('button')).toHaveLength(2);
    expect(document.activeElement).toBe(publish());
    await userEvent.click(radio('Paper'));
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('says there too why a picture was not taken, with nothing to publish', async () => {
    vi.mocked(shrinkFor).mockResolvedValue(null);
    vi.mocked(whyNot).mockResolvedValue('tooLarge');
    show();
    await choose(signIn);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(COPY.tooLarge));
    expect(within(placeOf()).getAllByRole('button')).toHaveLength(1);
    expect(publish()?.disabled).toBe(true);
  });
});

it('keeps the icon in the Logo card and previews the draft logo again on reset', async () => {
  show({ logo: '/wordmark', icon: '/own' });
  expect(within(card('Logo')).getByText('Tab icon')).toBeTruthy();
  expect(sourceOf(COPY.icon)).toBe('/own');
  await goBack('icon');
  expect(sourceOf(COPY.icon)).toBe('/wordmark');
  expect(bar()).toBe('1 change is not live yet: Tab icon');
  await choose(COPY.yourLogo);
  await waitFor(() => expect(sourceOf(COPY.icon)).toBe(PICKED));
  await press(COPY.undo);
  expect(sourceOf(COPY.icon)).toBe('/own');
  expect(changePictureAction).not.toHaveBeenCalled();
});
