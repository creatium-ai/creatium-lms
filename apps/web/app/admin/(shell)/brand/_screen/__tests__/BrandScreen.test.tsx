import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView, PictureKind } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { SIGN_IN_PHOTO } from '../../../../_entry/photo';
import home from '../../../../_ui/photos/home.webp';
import { changeLookAction, changePictureAction, changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY, failureOf, PICTURE_NAMES, resetNameOf } from '../copy';
import { LAYOUT_COPY } from '../layout-copy';
import { shrinkFor } from '../shrink';
import { whyNot } from '../why-not';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  changeLayoutAction: vi.fn(),
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
vi.mock('../../../../_ui/photos/home.webp', () => ({ default: { src: '/home.webp' } }));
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

/** What the pretend server has. */
let stored: typeof STANDARD_LOOK = STANDARD_LOOK;
const show = (current: Partial<BrandView> = {}, previewFonts = false) => {
  stored = current.look ?? STANDARD_LOOK;
  return renderInTheme(
    <BrandScreen
      current={{ ...NONE, ...current }}
      themes={THEMES}
      fallback="atlas"
      logo="/original.svg"
      ownAddress
      previewFonts={previewFonts}
    />,
  );
};
const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const publish = () => button(COPY.publish);
/** Colors and the theme save themselves, a moment after the last change. */
const says = (words: string) => screen.findByText(words, {}, { timeout: 3000 });
/** On a slow machine a visit to the picker can take more than one save, so what counts is the end. */
const savedLook = (look: typeof STANDARD_LOOK) =>
  waitFor(() => expect(stored).toEqual(look), { timeout: 3000 });
const pickIn = (value: string) =>
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value } });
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
const changeName = (name: string) =>
  [COPY.logo, COPY.icon].some((label) => label === name)
    ? 'Change ' + name
    : 'Change ' + name.toLowerCase() + ' picture';
const goBack = async (kind: PictureKind) => {
  const name = { logo: COPY.logo, icon: COPY.icon, ...PICTURE_NAMES }[kind];
  await press(changeName(name));
  await press(resetNameOf(kind));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(shrinkFor).mockResolvedValue(BODY);
  vi.mocked(changeLookAction).mockImplementation(async (colors) => {
    stored = { ...stored, ...(colors as object) };
    return { kind: 'done', brand: { ...NONE, look: stored } };
  });
  vi.mocked(changeThemeAction).mockImplementation(async (theme) => ({
    kind: 'done',
    brand: { ...NONE, theme: theme as BrandView['theme'] },
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the Brand page', () => {
  it('keeps the optional company font preview independent of publishing', async () => {
    show({}, true);
    await press('Change font');
    await userEvent.click(screen.getByRole('checkbox', { name: /license/ }));
    expect(within(card('Brand settings')).getAllByText('Choose file')).toHaveLength(3);
    expect(publish()).toBeNull();
    expect(changeLookAction).not.toHaveBeenCalled();
    expect(changePictureAction).not.toHaveBeenCalled();
  });

  it('has one settings card with whole rows, thumbnail buttons and nothing to publish', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      COPY.theme,
      LAYOUT_COPY.title,
      COPY.pictures,
    ]);
    expect(screen.queryByText('Change')).toBeNull();
    expect(
      within(card('Brand settings'))
        .getAllByRole('button')
        .map((row) => row.textContent),
    ).toEqual(['Logo', 'Tab icon', '+Your own colors', 'Main color#10515A', 'Second color#D9A73E']);
    expect(within(card('Brand settings')).getByText('Font')).toBeTruthy();
    for (const name of [signIn, adminHome]) {
      expect(button(changeName(name))?.textContent).toBe(name);
      expect(button(changeName(name))?.querySelector('img')).toBeTruthy();
    }
    expect(screen.queryByText(COPY.reset)).toBeNull();
    expect(radio('Teal and gold').checked).toBe(true);
    expect(sourceOf(COPY.yourLogo)).toBe('/original.svg');
    expect(publish()).toBeNull();
    // What a file may be is said only once one is refused.
    expect(screen.queryByText(/PNG|SVG|px/)).toBeNull();
  });

  it.each(['paper', 'atlas', 'studio'] as const)(
    'matches EntryPage, HomeBanner and the %s home without company pictures',
    (theme) => {
      show({ theme });
      expect(sourceOf(signIn)).toBe(SIGN_IN_PHOTO);
      expect(sourceOf(adminHome)).toBe(home.src);
      if (theme === 'studio') {
        expect(sourceOf(background)).toBe('/room.webp');
      } else {
        expect(sourceOf(background)).toBeUndefined();
        expect(button('Change standard background picture')?.textContent).toBe(
          'Standard Background',
        );
      }
    },
  );

  it('keeps only the theme hint and named color controls, without a sample', async () => {
    show();
    expect(screen.getByText(COPY.themeHint)).toBeTruthy();
    expect(screen.queryByText('One picture for each of these pages.')).toBeNull();
    expect(screen.queryByRole('img', { name: 'A button and a link in this color' })).toBeNull();
    await userEvent.click(radio('Navy and orange'));
    expect(radio('Navy and orange').checked).toBe(true);
    expect(radio('Teal and gold').checked).toBe(false);
    expect(within(card('Brand settings')).queryByRole('link')).toBeNull();
  });

  it('saves both colors of the selected palette by itself, and only that', async () => {
    const look = { mainColor: '#1F3A68', accentColor: '#E07A3F' };
    show();
    await userEvent.click(radio('Navy and orange'));
    expect(changeLookAction).not.toHaveBeenCalled();
    expect([publish(), screen.queryByText(COPY.notLive)]).toEqual([null, null]);
    expect(screen.getByText(COPY.saving).getAttribute('role')).toBe('status');
    expect((await says(COPY.saved)).getAttribute('role')).toBe('status');
    expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(look, undefined, [STANDARD_LOOK]);
    expect(changePictureAction).not.toHaveBeenCalled();
    expect(publish()).toBeNull();
  });

  it('takes back the last change with Undo beside the colors, and saves that', async () => {
    show();
    await userEvent.click(radio('Navy and orange'));
    await says(COPY.saved);
    await userEvent.click(radio('Plum and coral'));
    await waitFor(() => expect(changeLookAction).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await press(COPY.undoNames.look);
    expect(radio('Navy and orange').checked).toBe(true);
    // The button goes away, and the focus must not go with it.
    expect(document.activeElement?.textContent).not.toBe('');
    await says(COPY.undone);
    expect(changeLookAction).toHaveBeenCalledTimes(3);
    expect(vi.mocked(changeLookAction).mock.lastCall?.[0]).toEqual({
      mainColor: '#1F3A68',
      accentColor: '#E07A3F',
    });
    expect(button(COPY.undoNames.look)).toBeNull();
  });

  it('takes any other color at once when the picker closes', async () => {
    show();
    await press('Main color, #10515A');
    const dialog = within(await screen.findByRole('dialog', { name: 'Colors' }));
    const hex = dialog.getAllByRole('textbox')[0] as HTMLElement;
    fireEvent.change(hex, { target: { value: '#7a1f2b' } });
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button('Main color, #7A1F2B')).toBeTruthy();
    expect(radio('Teal and gold').checked).toBe(false);
    expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(
      { mainColor: '#7A1F2B' },
      STANDARD_LOOK.accentColor,
      [STANDARD_LOOK],
    );
    expect(await says(COPY.saved)).toBeTruthy();
  });

  it('keeps the accent in use when Escape puts the color back', async () => {
    show({ look: { mainColor: '#7A1F2B', accentColor: '#2255CC' } });
    await userEvent.click(screen.getByRole('button', { name: /^Main/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Color code' }), {
      target: { value: '#1D2424' },
    });
    // Behind the open picker the page is hidden from assistive technology.
    expect(button('Main color, #7A1F2B')).toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(button('Main color, #7A1F2B')).toBeTruthy());
    expect(button('Second color, #2255CC')).toBeTruthy();
    expect(changeLookAction).not.toHaveBeenCalled();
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
    ['background', background, undefined],
    ['signIn', signIn, SIGN_IN_PHOTO],
    ['adminHome', adminHome, home.src],
  ] as const)('goes back to the original %s picture', async (kind, name, original) => {
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: NONE });
    show({ [kind]: '/own' });
    await goBack(kind);
    const label = kind === 'background' ? 'Change standard background picture' : changeName(name);
    expect(button(label)).toBe(document.activeElement);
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
    expect(publish()).toBeNull();
  });

  it('has no sign-in picture where companies have no address of their own', () => {
    renderInTheme(
      <BrandScreen current={NONE} themes={THEMES} fallback="atlas" logo="/original.svg" />,
    );
    expect(button(changeName(signIn))).toBeNull();
    expect(button('Change standard background picture')).toBeTruthy();
  });

  it.each(['unreadable', 'tooLarge'] as const)(
    'says why a file could not be used: %s',
    async (why) => {
      vi.mocked(shrinkFor).mockResolvedValue(null);
      vi.mocked(whyNot).mockResolvedValue(why);
      show();
      await choose(signIn);
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(COPY[why]));
      expect(publish()).toBeNull();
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

  it('keeps what was chosen when saving fails, and tries again when asked', async () => {
    vi.mocked(changeLookAction).mockRejectedValueOnce(new Error('offline'));
    show();
    await userEvent.click(radio('Plum and coral'));
    const alert = await says('No answer came back, so it may not be saved.');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(radio('Plum and coral').checked).toBe(true);
    await press(COPY.tryAgain);
    await says(COPY.saved);
    expect(changeLookAction).toHaveBeenCalledTimes(2);
    expect(button(COPY.tryAgain)).toBeNull();
  });

  it.each([
    [true, 'You opened another LMS. Only some of your changes were saved.'],
    [false, 'You opened another LMS. Nothing was changed.'],
  ])('says what was saved before another LMS was opened (some: %s)', async (some, words) => {
    if (some) {
      vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'done', brand: NONE });
    }
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'company_changed' });
    show();
    await choose(COPY.yourLogo);
    if (some) {
      await choose(background);
    }
    await press(COPY.publish);
    expect(await screen.findByText(words)).toBeTruthy();
    expect(changePictureAction).toHaveBeenCalledTimes(some ? 2 : 1);
    expect(button('Reload this page')).toBeTruthy();
  });

  it('remembers the part that was saved when a later one fails', async () => {
    const brand: BrandView = { ...NONE, logo: '/logo' };
    vi.mocked(changePictureAction)
      .mockResolvedValueOnce({ kind: 'done', brand })
      .mockResolvedValueOnce({ kind: 'unreachable' })
      .mockResolvedValueOnce({ kind: 'done', brand: { ...brand, background: '/b' } });
    show();
    await choose(COPY.yourLogo);
    await choose(background);
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
    expect(vi.mocked(changePictureAction).mock.calls.map(([kind]) => kind)).toEqual([
      'logo',
      'background',
      'background',
    ]);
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

  it('is saved by itself, and changes only what learners see', async () => {
    show();
    await userEvent.click(radio('Room'));
    expect(sourceOf(background)).toBe('/room.webp');
    expect([bar(), publish()]).toEqual([undefined, null]);
    expect(changeThemeAction).not.toHaveBeenCalled();
    const note = await says(COPY.saved);
    expect(card(COPY.theme).contains(note), 'said beside the theme').toBe(true);
    expect(vi.mocked(changeThemeAction).mock.calls).toEqual([['studio', [null]]]);
    expect(changeLookAction).not.toHaveBeenCalled();
    await press(COPY.undoNames.theme);
    await says(COPY.undone);
    expect(radio('Atlas').checked).toBe(true);
    expect(vi.mocked(changeThemeAction).mock.lastCall).toEqual(['atlas', ['studio']]);
  });

  it('is picked with the arrow keys, and saves nothing once it is back', async () => {
    show();
    radio('Atlas').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(radio('Paper').checked).toBe(true);
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(screen.queryByText(COPY.saving)).toBeNull(), { timeout: 3000 });
    expect(screen.queryByText(COPY.saved)).toBeNull();
    expect(changeThemeAction).not.toHaveBeenCalled();
  });
});

describe('what is not live yet', () => {
  it('is nothing at first, and the page says so', () => {
    show();
    expect(screen.queryByText('Everything here is live.')).toBeNull();
    expect([bar(), publish(), button(COPY.undo)]).toEqual([undefined, null, null]);
    expect(screen.queryByText(COPY.notLive)).toBeNull();
    expect(screen.queryByText(COPY.live)).toBeNull();
  });

  it('is counted, named and marked where it is, also for a screen reader', async () => {
    show();
    await choose(COPY.yourLogo);
    await choose(background);
    await waitFor(() => expect(bar()).toBe('2 changes are not live yet: Logo, Background'));
    expect(screen.getByRole('status', { name: COPY.state }).textContent).toBe(bar());
    expect(screen.getAllByText(COPY.notLive)).toHaveLength(3);
    expect(document.querySelector('[data-live-state] [aria-hidden="true"]')?.textContent).toBe(
      COPY.notLive,
    );
    expect(
      screen.getByRole('button', { name: changeName(background), description: COPY.notLive }),
    ).toBeTruthy();
    expect(screen.queryByText('Everything here is live.')).toBeNull();
  });

  it('is all taken back with Undo, which leaves what saves itself', async () => {
    const own: Partial<BrandView> = { theme: 'paper', logo: '/logo' };
    const look = { mainColor: '#6B2D5C', accentColor: '#E88D7D' };
    vi.mocked(changeLookAction).mockResolvedValue({
      kind: 'done',
      brand: { ...NONE, ...own, look },
    });
    show(own);
    await userEvent.click(radio('Plum and coral'));
    await goBack('logo');
    await press(COPY.undo);
    expect(radio('Plum and coral').checked).toBe(true);
    expect(sourceOf(COPY.yourLogo)).toBe('/logo');
    expect([bar(), publish()]).toEqual([undefined, null]);
    // The button went away with the bar, and the focus must not go with it.
    expect(document.activeElement?.textContent).toBe(COPY.undone);
    expect(changePictureAction).not.toHaveBeenCalled();
    await says(COPY.saved);
    expect(changeLookAction).toHaveBeenCalledOnce();
  });

  it('leaves the focus on what it says once all is published', async () => {
    const brand: BrandView = { ...NONE, logo: '/logo' };
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
    show();
    await choose(COPY.yourLogo);
    await press(COPY.publish);
    await waitFor(() => expect(document.activeElement?.textContent).toBe(COPY.published));
    await userEvent.click(radio('Paper'));
    expect(screen.queryByText(COPY.published)).toBeNull();
    expect(document.activeElement).toBe(radio('Paper'));
  });

  it('keeps what is still to publish in the bar when only some was saved', async () => {
    vi.mocked(changePictureAction)
      .mockResolvedValueOnce({ kind: 'done', brand: { ...NONE, logo: '/logo' } })
      .mockResolvedValueOnce({ kind: 'failed' });
    show();
    await choose(COPY.yourLogo);
    await choose(background);
    await press(COPY.publish);
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect(bar()).toBe('1 change is not live yet: Background');
  });

  it('gives its place to why it failed, with the same two buttons', async () => {
    vi.mocked(changePictureAction).mockResolvedValue({ kind: 'failed' });
    show();
    await choose(COPY.yourLogo);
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
    expect(within(placeOf()).queryAllByRole('button')).toHaveLength(0);
  });
});

/** Every picture is read, and has this size. */
const pictureSize = (naturalWidth: number, naturalHeight: number) => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal(
    'Image',
    class extends Image {
      override decode = async () => {};
    },
  );
  const picture = HTMLImageElement.prototype;
  vi.spyOn(picture, 'naturalWidth', 'get').mockReturnValue(naturalWidth);
  vi.spyOn(picture, 'naturalHeight', 'get').mockReturnValue(naturalHeight);
};

it.each([
  ['a wide', 300, 60],
  ['a high', 60, 300],
])('shows the default tab icon beside %s logo, as the tab does', async (_shape, width, height) => {
  pictureSize(width, height);
  show({ logo: '/wordmark' });
  await act(async () => {});
  expect(sourceOf(COPY.icon)).toBe('/maker-icon.svg');
  await choose(COPY.yourLogo);
  await waitFor(() => expect(sourceOf(COPY.yourLogo)).toBe(PICKED));
  expect(sourceOf(COPY.icon)).toBe('/maker-icon.svg');
});

it('keeps the icon in the Logo card and previews the draft logo again on reset', async () => {
  pictureSize(64, 60);
  show({ logo: '/wordmark', icon: '/own' });
  expect(within(card('Brand settings')).getByText('Tab icon')).toBeTruthy();
  expect(sourceOf(COPY.icon)).toBe('/own');
  await goBack('icon');
  await waitFor(() => expect(sourceOf(COPY.icon)).toBe('/wordmark'));
  expect(bar()).toBe('1 change is not live yet: Tab icon');
  await choose(COPY.yourLogo);
  await waitFor(() => expect(sourceOf(COPY.icon)).toBe(PICKED));
  await press(COPY.undo);
  expect(sourceOf(COPY.icon)).toBe('/own');
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('opens either color, marks custom pairs and saves deliberate gold', async () => {
  show();
  radio('Teal and gold').focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(radio('Navy and orange').checked).toBe(true);
  await press('Main color, #1F3A68');
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value: '#443584' } });
  await press('Done');
  await press('Second color, #E07A3F');
  expect(button('Second')?.getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('How buttons will look')).toBeNull();
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value: '#D9A73E' } });
  await press('Done');
  const look = { mainColor: '#443584', accentColor: '#D8A63D' };
  expect(
    within(screen.getByRole('radiogroup', { name: 'Colors' })).queryByRole('radio', {
      checked: true,
    }),
  ).toBeNull();
  expect(button('Your own colors')?.getAttribute('aria-pressed')).toBe('true');
  expect(button('Second color, #D8A63D')).toBeTruthy();
  await savedLook(look);
});
it('remembers explicit gold when Main is picked in a later session', async () => {
  show();
  await press('Second color, #D9A73E');
  const code = screen.getByLabelText('Color code');
  await userEvent.clear(code);
  await userEvent.type(code, 'D9A73E');
  await press('Done');
  await press('Main color, #10515A');
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value: '#443584' } });
  await press('Done');
  expect(button('Second color, #D8A63D')).toBeTruthy();
});

it('resets Second inside the picker and Escape preserves the legacy tint', async () => {
  show({ look: { mainColor: '#FF0000', accentColor: STANDARD_LOOK.accentColor } });
  await press('Second color, #FF6666');
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value: '#D9A73E' } });
  await userEvent.keyboard('{Escape}');
  expect(button('Second color, #FF6666')).toBeTruthy();
  await userEvent.click(radio('Slate and blue'));
  await press('Second color, #3C8DBC');
  await press('Reset');
  await press('Done');
  expect(button('Main color, #27323A')).toBeTruthy();
  expect(button('Second color, #3C8DBC')).toBeNull();
});

it('previews both colors, cancels the pair and keeps the palette from before', async () => {
  show();
  await userEvent.click(radio('Navy and orange'));
  const pictures = Array.from(
    document.querySelectorAll('[aria-label="Learner theme"] label > svg'),
  );
  expect(pictures).toHaveLength(3);
  const drawings = () => pictures.map((picture) => picture.innerHTML);
  const before = drawings();
  await press('Your own colors');
  expect(screen.queryByText('From your website')).toBeNull();
  const enter = (value: string) =>
    fireEvent.change(screen.getByLabelText('Color code'), { target: { value } });
  enter('2f5d8a');
  const main = drawings();
  await press('Second');
  enter('#ff0');
  expect(screen.getByText('Shown a little darker so words stay readable.')).toBeTruthy();
  drawings().forEach((drawing, at) => {
    expect(drawing).not.toBe(main[at]);
    expect(main[at]).not.toBe(before[at]);
  });
  await userEvent.keyboard('{Escape}');
  expect(drawings()).toEqual(before);
  expect(radio('Navy and orange').checked).toBe(true);
  expect(button('Your own colors')).toBe(document.activeElement);
  await savedLook({ mainColor: '#1F3A68', accentColor: '#E07A3F' });
});

it('blocks switching with an incomplete code and clears the typed draft on Reset', async () => {
  show();
  await press('Your own colors');
  const code = screen.getByLabelText<HTMLInputElement>('Color code');
  await userEvent.clear(code);
  await userEvent.type(code, '12345');
  await press('Second');
  await press('Done');
  expect(document.activeElement).toBe(code);
  expect(code.value).toBe('12345');
  expect(code.getAttribute('aria-invalid')).toBe('true');
  await press('Reset');
  expect(screen.getByDisplayValue(STANDARD_LOOK.mainColor)).toBeTruthy();
  await press('Done');
  await savedLook(STANDARD_LOOK);
  expect(radio('Teal and gold').checked).toBe(true);
});

it('rejects a bad code and keeps the two valid colors on Done', async () => {
  show();
  const look = { mainColor: '#AABBCC', accentColor: '#112244' };
  await press('Your own colors');
  const enter = (value: string) =>
    fireEvent.change(screen.getByLabelText('Color code'), { target: { value } });
  enter('abc');
  await press('Second');
  enter('112244');
  const shade = screen.getByRole('slider', { name: 'Shade and brightness' });
  screen.getByLabelText('Color code').focus();
  enter('12345X');
  await userEvent.keyboard('{Tab}');
  await press('Done');
  expect(screen.getByText('Use a code like #1A2B3C.')).toBeTruthy();
  expect(shade.getAttribute('aria-valuetext')).toBe('#112244');
  enter('#124');
  await press('Done');
  expect(button('Your own colors')?.getAttribute('aria-pressed')).toBe('true');
  await savedLook(look);
});

/** A click beside the open picker. */
const pressOutside = () => {
  const backdrop = document.querySelector('.MuiBackdrop-root') as HTMLElement;
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
};

it('keeps the colors on a press outside the picker, and never saves a code that is no color', async () => {
  show();
  await press('Main color, #10515A');
  pickIn('#7a1f2b');
  pickIn('#12345X');
  pressOutside();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(button('Main color, #7A1F2B')).toBeTruthy();
  await says(COPY.saved);
  expect(vi.mocked(changeLookAction).mock.calls.map(([colors]) => colors)).toEqual([
    { mainColor: '#7A1F2B' },
  ]);
});

it('saves the old color again when Escape comes after a pause in the picker', async () => {
  show();
  await press('Main color, #10515A');
  pickIn('#7a1f2b');
  await waitFor(() => expect(changeLookAction).toHaveBeenCalledOnce(), { timeout: 3000 });
  await userEvent.keyboard('{Escape}');
  await says(COPY.undone);
  expect(vi.mocked(changeLookAction).mock.lastCall?.[0]).toEqual({
    mainColor: STANDARD_LOOK.mainColor,
  });
  expect(button('Main color, #10515A')).toBeTruthy();
  expect(button(COPY.undoNames.look)).toBeNull();
});
