import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { useIsOnLight } from '../../../../../_brand/logo-ground';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLookAction, changePictureAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY } from '../copy';
import { shrinkFor } from '../shrink';
import { suggestBrand, suggestPictures } from '../website';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_brand/logo-ground', () => ({ useIsOnLight: vi.fn() }));
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
vi.mock('../../../../_ui/photos/home.webp', () => ({ default: { src: '/home.webp' } }));
vi.mock('../website', () => ({ suggestBrand: vi.fn(), suggestPictures: vi.fn() }));
vi.mock('../shrink', () => ({ shrinkFor: vi.fn() }));

const current = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};
const photo = { contentType: 'image/png', data: 'AHg=', width: 1800, height: 1200 } as const;
const saved = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const show = async (ownAddress = false, iconVersion?: string) => {
  renderInTheme(
    <BrandScreen
      current={iconVersion ? { ...current, icon: '/icon', iconVersion } : current}
      fallback="atlas"
      themes={[]}
      logo="/original.svg"
      ownAddress={ownAddress}
    />,
  );
  fireEvent.change(await screen.findByLabelText('Company website'), {
    target: { value: 'sample.example' },
  });
};
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { photos: [photo], logos: [] },
  });
  vi.mocked(shrinkFor).mockResolvedValue(saved);
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: current });
  // Colors picked by hand save themselves.
  vi.mocked(changeLookAction).mockImplementation(async (colors) => ({
    kind: 'done',
    brand: { ...current, look: { ...STANDARD_LOOK, ...(colors as object) } },
  }));
});
afterEach(cleanup);

const look = {
  kind: 'ready' as const,
  value: {
    brand: {
      colors: {
        main: '#123456',
        second: '#DD8034',
        accent: null,
        page: null,
        card: null,
        text: null,
      },
      strongest: [],
      headingFont: null,
      bodyFont: null,
      corners: null,
    },
  },
};
const logos = {
  kind: 'ready' as const,
  value: { logos: [photo], photos: [photo, { ...photo, data: 'YQ==' }] },
};
const start = () => click('Get my brand');
const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const both = 'Logo and colors added';
const found = () => screen.findByRole('button', { name: 'Change website' });
const logo = () =>
  screen.getByText('Logo').closest('[data-over]')?.querySelector('img')?.getAttribute('src');

describe('a website on the Brand page', () => {
  it('submits both routes on Enter, stages only logo and color and returns focus on Change', async () => {
    vi.mocked(suggestBrand).mockResolvedValue(look);
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await show();
    expect(suggestBrand).not.toHaveBeenCalled();
    expect(suggestPictures).not.toHaveBeenCalled();
    await click('Second color, #D9A73E');
    await userEvent.keyboard('{Escape}');
    screen.getByLabelText('Company website').focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByText(both);
    for (const request of [suggestBrand, suggestPictures]) {
      expect(request).toHaveBeenCalledExactlyOnceWith(
        { address: 'sample.example' },
        expect.any(AbortSignal),
      );
    }
    expect(shrinkFor).toHaveBeenCalledExactlyOnceWith('logo', expect.any(File));
    expect(logo()).toBe('data:image/webp;base64,UklGRg==');
    expect(radio('From your website').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Second color, #DD8034' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Wine and copper' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Slate and blue' })).toBeNull();
    await click('Your own colors');
    expect(screen.getByRole('radiogroup', { name: 'From your website' })).toBeTruthy();
    await userEvent.click(radio('#DD8034'));
    expect(screen.getByDisplayValue('#DD8034')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(radio('From your website').checked).toBe(true);
    // A suggestion waits to be looked at. What a person picks saves itself.
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    expect(changeLookAction).not.toHaveBeenCalled();
    await userEvent.click(radio('Green and mustard'));
    expect(radio('Green and mustard').checked).toBe(true);
    await screen.findByText(COPY.saved, {}, { timeout: 3000 });
    expect(changeLookAction).toHaveBeenCalledOnce();
    expect(changePictureAction).not.toHaveBeenCalled();
    await click('Change website');
    expect(document.activeElement).toBe(screen.getByDisplayValue('sample.example'));
    await click(COPY.undo);
    expect(logo()).toBe('/original.svg');
    // It is live already, and has an Undo of its own.
    expect(radio('Green and mustard').checked).toBe(true);
    expect(screen.getByPlaceholderText<HTMLInputElement>('yourcompany.com').value).toBe('');
  });
  it('offers dots without changing the color when the site has no main color', async () => {
    const brand = look.value.brand;
    vi.mocked(suggestBrand).mockResolvedValue({
      kind: 'ready',
      value: {
        brand: {
          ...brand,
          colors: { ...brand.colors, main: null, second: null },
          strongest: ['#123456'],
        },
      },
    });
    await show();
    await start();
    await screen.findByText('Choose a color');
    expect(radio('Teal and gold').checked).toBe(true);
    expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
    await click('Change website');
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await start();
    await screen.findByText('Logo added');
    expect(radio('Teal and gold').checked).toBe(true);
  });
  it('says when only photos were found', async () => {
    await show();
    await start();
    await screen.findByText('Photos found');
  });
  it('keeps the successful part and says what failed', async () => {
    vi.mocked(suggestBrand).mockResolvedValue(look);
    vi.mocked(suggestPictures).mockRejectedValue(new Error());
    await show();
    await start();
    await screen.findByText('Colors added');
    expect(
      screen.getByText(
        'We could not read this website. Check the address, or add your logo below.',
      ),
    ).toBeTruthy();
    expect(radio('From your website').checked).toBe(true);
    await click('Change website');
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'busy' });
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await start();
    await screen.findByText('Logo added');
    expect(screen.getByText(/Please wait/)).toBeTruthy();
    expect(logo()).toContain(saved.data);
  });
  it.each([
    ['invalid', 'Check the website address and try again.'],
    ['failed', 'We could not read this website. Check the address, or add your logo below.'],
  ] as const)('keeps the address open to correct when it is %s', async (kind, problem) => {
    vi.mocked(suggestBrand).mockResolvedValue({ kind });
    vi.mocked(suggestPictures).mockResolvedValue({ kind });
    await show();
    await start();
    expect((await screen.findByText(problem)).getAttribute('role')).toBe('alert');
    const address = screen.getByLabelText<HTMLInputElement>('Company website');
    expect(address.value).toBe('sample.example');
    expect(address.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText(/^From /)).toBeNull();
    vi.mocked(suggestBrand).mockResolvedValue(look);
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    fireEvent.change(address, { target: { value: 'right.example' } });
    expect(screen.queryByText(problem)).toBeNull();
    await start();
    await screen.findByText(both);
    expect(screen.getByText('From right.example')).toBeTruthy();
  });
  it('offers the chooser directly with no results', async () => {
    vi.mocked(suggestPictures).mockResolvedValue({
      kind: 'ready',
      value: { photos: [], logos: [] },
    });
    await show();
    await start();
    await screen.findByText('Nothing found.');
    const input = screen.getByLabelText('Change Logo', { selector: 'input' });
    const choose = vi.spyOn(input, 'click');
    await click('Change Logo');
    expect(choose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('protects edits made after lookup started, even a color put back by hand', async () => {
    let finish = () => {};
    vi.mocked(suggestBrand).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(look);
        }),
    );
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await show();
    await start();
    expect(suggestPictures).toHaveBeenCalledOnce();
    expect(
      screen
        .getByRole('button', { name: /Reading the website/ })
        .closest('form')
        ?.getAttribute('aria-busy'),
    ).toBe('true');
    await userEvent.click(radio('Plum and coral'));
    await userEvent.click(radio('Teal and gold'));
    const row = screen.getByText('Logo').closest('[data-over]') as HTMLElement;
    const file = new File(['manual'], 'my.png', { type: 'image/png' });
    fireEvent.drop(row, { dataTransfer: { files: [file] } });
    await act(async () => finish());
    await found();
    expect(shrinkFor).toHaveBeenCalledExactlyOnceWith('logo', file);
    expect(screen.queryByText(/added$/)).toBeNull();
    expect(radio('Teal and gold').checked).toBe(true);
    expect(logo()).toContain(saved.data);
  });
  it('ignores a late answer and Undo invalidates an ongoing search', async () => {
    let finish = () => {};
    vi.mocked(suggestPictures).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(logos);
        }),
    );
    vi.mocked(suggestBrand).mockResolvedValue(look);
    await show();
    await start();
    fireEvent.change(screen.getByLabelText('Company website'), {
      target: { value: 'other.example' },
    });
    await act(async () => finish());
    expect(shrinkFor).not.toHaveBeenCalled();
    await start();
    const file = new File(['x'], 'home.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText('Change Background', { selector: 'input' }), file);
    await click(COPY.undo);
    await act(async () => finish());
    expect(shrinkFor).toHaveBeenCalledExactlyOnceWith('background', file);
    expect(radio('Teal and gold').checked).toBe(true);
  });
  it('uses the selected destination only on confirmation, then permits publishing during lookup', async () => {
    await show();
    await start();
    await found();
    expect(screen.queryByRole('button', { name: 'Change sign-in page picture' })).toBeNull();
    await click('Change standard background picture');
    await screen.findByText(/Pick only pictures your company may use/);
    expect(shrinkFor).not.toHaveBeenCalled();
    await click('Use picture');
    expect(shrinkFor).toHaveBeenCalledWith('background', expect.any(File));
    expect(changePictureAction).not.toHaveBeenCalled();
    await click('Change website');
    vi.mocked(suggestBrand).mockReturnValueOnce(new Promise(() => {}));
    await start();
    await click(COPY.publish);
    await waitFor(() =>
      expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('background', saved),
    );
  });
  it('keeps pale logos visible, restores focus on Escape and allows keyboard confirmation', async () => {
    vi.mocked(useIsOnLight).mockReturnValue(false);
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await show();
    await start();
    await found();
    const change = screen.getByRole('button', { name: 'Change Logo' });
    await userEvent.click(change);
    await screen.findByRole('dialog', { name: 'Logo' });
    expect(useIsOnLight).toHaveBeenCalledWith('data:image/png;base64,AHg=');
    expect(document.querySelector('img[data-logo]:not([data-on-light])')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(radio('logo 1')));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(change));
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Upload a logo' });
    await waitFor(() => expect(document.activeElement).toBe(radio('logo 1')));
    await userEvent.keyboard('{Tab}{Tab}{Enter}');
    await waitFor(() => expect(shrinkFor).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.activeElement).toBe(change));
  });
  it('offers sign-in only with its own address and uses the second photo by keyboard', async () => {
    vi.mocked(suggestPictures).mockResolvedValue(logos);
    await show(true);
    await start();
    await found();
    await click('Change sign-in page picture');
    await screen.findByRole('button', { name: 'Upload a picture' });
    await waitFor(() => expect(document.activeElement).toBe(radio('picture 1')));
    await userEvent.keyboard('{ArrowRight}');
    expect(radio('picture 2').checked).toBe(true);
    await click('Use picture');
    expect(shrinkFor).toHaveBeenLastCalledWith('signIn', expect.any(File));
    expect(changePictureAction).not.toHaveBeenCalled();
  });
});

it('does not apply a logo decoded after the address changes', async () => {
  let finish = () => {};
  vi.mocked(suggestPictures).mockResolvedValue(logos);
  vi.mocked(shrinkFor).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(saved);
      }),
  );
  await show();
  await start();
  await waitFor(() => expect(shrinkFor).toHaveBeenCalledOnce());
  fireEvent.change(screen.getByLabelText('Company website'), {
    target: { value: 'other.example' },
  });
  await act(async () => finish());
  expect(logo()).toBe('/original.svg');
  expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
});
it('allows uploading a local file from the picker without applying a website photo', async () => {
  await show();
  await start();
  await found();
  const file = screen.getByLabelText('Change Admin home', { selector: 'input' });
  const choose = vi.spyOn(file, 'click');
  await click('Change admin home picture');
  await click('Upload a picture');
  expect(choose).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(shrinkFor).not.toHaveBeenCalled();
  await userEvent.upload(file, new File(['local'], 'local.png', { type: 'image/png' }));
  expect(shrinkFor).toHaveBeenCalledExactlyOnceWith(
    'adminHome',
    expect.objectContaining({ name: 'local.png' }),
  );
});

it('stages the website icon independently and publishes it only when asked', async () => {
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [], photos: [photo], icon: saved },
  });
  await show();
  await start();
  await screen.findByText('Tab icon added');
  expect(shrinkFor).toHaveBeenCalledExactlyOnceWith('icon', expect.any(File));
  expect(logo()).toBe('/original.svg');
  expect(changePictureAction).not.toHaveBeenCalled();
  await click(COPY.publish);
  await waitFor(() =>
    expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('icon', saved, 'none'),
  );
  await screen.findByText('Photos found');
  expect(screen.queryByText('Tab icon added')).toBeNull();
});

it('keeps the icon version from lookup when a color save reveals another icon', async () => {
  const logoRead = Promise.withResolvers<typeof saved>();
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { ...logos.value, icon: saved },
  });
  vi.mocked(shrinkFor).mockImplementation(async (kind) =>
    kind === 'logo' ? logoRead.promise : saved,
  );
  const brand = {
    ...current,
    icon: '/new',
    iconVersion: 'new',
    look: { mainColor: '#1F3A68', accentColor: '#E07A3F' },
  };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand });
  vi.mocked(changePictureAction).mockImplementation(async (kind) =>
    kind === 'icon' ? { kind: 'icon_changed' } : { kind: 'done', brand },
  );
  await show(false, 'original');
  await start();
  await waitFor(() => expect(shrinkFor).toHaveBeenCalledWith('icon', expect.any(File)));
  await userEvent.click(radio('Navy and orange'));
  await screen.findByText(COPY.saved, {}, { timeout: 3000 });
  await act(async () => logoRead.resolve(saved));
  await screen.findByText('Logo and tab icon added');
  await click(COPY.publish);
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledWith('icon', saved, 'original'));
  expect(screen.getByRole('alert').textContent).toContain('Reload');
});

it('stages nothing when a website icon cannot be decoded', async () => {
  vi.mocked(suggestBrand).mockResolvedValue(look);
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { ...logos.value, icon: saved },
  });
  vi.mocked(shrinkFor).mockImplementation(async (kind) => (kind === 'icon' ? null : saved));
  await show();
  await start();
  await screen.findByText(COPY.unreadable);
  expect(logo()).toBe('/original.svg');
  expect(screen.getByRole('button', { name: 'Main color, #10515A' })).toBeTruthy();
  await click('Change website');
  expect(radio('Teal and gold').checked).toBe(true);
  expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
});

it('names only the website changes still in the draft', async () => {
  vi.mocked(suggestBrand).mockResolvedValue(look);
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { ...logos.value, icon: saved },
  });
  await show();
  await start();
  await screen.findByText('Logo, tab icon, and colors added');
  await userEvent.click(radio('Green and mustard'));
  await screen.findByText('Logo and tab icon added');
  await click('Change Logo');
  await click('Reset: use the original logo');
  await screen.findByText('Tab icon added');
  await click('Change Tab icon');
  await click('Reset: use the default tab icon');
  await screen.findByText('Choose a color');
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('discards the decoded icon and color if the address changes while the logo is pending', async () => {
  const logoRead = Promise.withResolvers<typeof saved>();
  vi.mocked(suggestBrand).mockResolvedValue(look);
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { ...logos.value, icon: saved },
  });
  vi.mocked(shrinkFor).mockImplementation(async (kind) =>
    kind === 'logo' ? logoRead.promise : saved,
  );
  await show();
  await start();
  await waitFor(() => expect(shrinkFor).toHaveBeenCalledWith('icon', expect.any(File)));
  fireEvent.change(screen.getByLabelText('Company website'), {
    target: { value: 'other.example' },
  });
  await act(async () => logoRead.resolve(saved));
  expect(document.querySelector('[data-kind="icon"] img')?.getAttribute('src')).toBe(
    '/maker-icon.svg',
  );
  expect(logo()).toBe('/original.svg');
  expect(radio('Teal and gold').checked).toBe(true);
  expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
});

it('keeps a pending manual upload when a website suggestion is canceled', async () => {
  const manual = Promise.withResolvers<typeof saved>();
  const logoRead = Promise.withResolvers<typeof saved>();
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { ...logos.value, icon: saved },
  });
  vi.mocked(shrinkFor).mockReturnValueOnce(manual.promise).mockReturnValueOnce(logoRead.promise);
  await show();
  const file = new File(['x'], 'icon.png', { type: 'image/png' });
  await userEvent.upload(screen.getByLabelText('Change Tab icon', { selector: 'input' }), file);
  await start();
  await waitFor(() => expect(shrinkFor).toHaveBeenCalledTimes(3));
  fireEvent.change(screen.getByLabelText('Company website'), {
    target: { value: 'other.example' },
  });
  await act(async () => logoRead.resolve(saved));
  await act(async () => manual.resolve(saved));
  await click(COPY.publish);
  await waitFor(() =>
    expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('icon', saved, 'none'),
  );
});

it('discards an icon still being decoded when the search is canceled', async () => {
  const pending = Promise.withResolvers<typeof saved>();
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [], photos: [], icon: saved },
  });
  vi.mocked(shrinkFor).mockReturnValueOnce(pending.promise);
  await show();
  await start();
  await waitFor(() => expect(shrinkFor).toHaveBeenCalledExactlyOnceWith('icon', expect.any(File)));
  fireEvent.change(screen.getByLabelText('Company website'), {
    target: { value: 'other.example' },
  });
  expect(vi.mocked(suggestPictures).mock.calls[0]?.[1]?.aborted).toBe(true);
  await act(async () => pending.resolve(saved));
  expect(document.querySelector('[data-kind="icon"] img')?.getAttribute('src')).toBe(
    '/maker-icon.svg',
  );
  expect(screen.queryByText('Tab icon added')).toBeNull();
  expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
});

it('keeps a manually chosen tab icon while the website is being read', async () => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof suggestPictures>>>();
  vi.mocked(suggestPictures).mockReturnValue(pending.promise);
  await show();
  await start();
  const file = new File(['local'], 'my.png', { type: 'image/png' });
  await userEvent.upload(screen.getByLabelText('Change Tab icon', { selector: 'input' }), file);
  await act(async () =>
    pending.resolve({ kind: 'ready', value: { logos: [photo], photos: [], icon: saved } }),
  );
  await screen.findByText('Logo added');
  expect(shrinkFor).toHaveBeenCalledTimes(2);
  expect(shrinkFor).toHaveBeenCalledWith('icon', file);
});

it('keeps explicit gold after Done when the website supplies Main later', async () => {
  const pending = Promise.withResolvers<typeof look>();
  vi.mocked(suggestBrand).mockReturnValueOnce(pending.promise);
  await show();
  await start();
  await click('Second color, #D9A73E');
  const code = screen.getByLabelText('Color code');
  await userEvent.clear(code);
  await userEvent.type(code, '#D9A73E');
  await click('Done');
  await act(async () => pending.resolve(look));
  await screen.findByRole('button', { name: 'Main color, #123456' });
  expect(screen.getByRole('button', { name: 'Second color, #D8A63D' })).toBeTruthy();
  const pair = { mainColor: '#123456', accentColor: '#D8A63D' };
  vi.mocked(changeLookAction).mockResolvedValueOnce({
    kind: 'done',
    brand: { ...current, look: pair },
  });
  await click(COPY.publish);
  // On a slow machine the second color saved itself before the website answered.
  const sent = vi.mocked(changeLookAction).mock.calls.map(([colors]) => colors);
  expect(Object.assign({}, ...sent)).toEqual(pair);
});

const pickSecondDuringLookup = async () => {
  const pending = Promise.withResolvers<typeof look>();
  vi.mocked(suggestBrand).mockReturnValueOnce(pending.promise);
  await show();
  await start();
  await click('Second color, #D9A73E');
  fireEvent.change(screen.getByLabelText('Color code'), { target: { value: '#CC2266' } });
  await click('Done');
  return () => act(async () => pending.resolve(look));
};

it.each(['before', 'during'])(
  'guards a picker conflict %s Publish of a website color',
  async (when) => {
    const saving = Promise.withResolvers<{ kind: 'brand_changed' }>();
    vi.mocked(changeLookAction).mockReturnValueOnce(saving.promise);
    vi.mocked(changeLookAction).mockResolvedValue({ kind: 'brand_changed' });
    const finishLookup = await pickSecondDuringLookup();
    await waitFor(() => expect(changeLookAction).toHaveBeenCalledTimes(1));
    const refuse = () => act(async () => saving.resolve({ kind: 'brand_changed' }));
    if (when === 'before') {
      await refuse();
      await screen.findByText(/Someone else changed this/);
    }
    await finishLookup();
    await screen.findByText('Color added');
    await click(COPY.publish);
    if (when === 'during') {
      await refuse();
    }
    await waitFor(() => expect(changeLookAction).toHaveBeenCalledTimes(2));
    expect(changeLookAction).toHaveBeenLastCalledWith(
      { mainColor: '#123456', accentColor: '#CC2266' },
      undefined,
      [STANDARD_LOOK],
    );
  },
);

it('clears the failed picker notice once Publish saves both colors', async () => {
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'failed' });
  const finishLookup = await pickSecondDuringLookup();
  await screen.findByText(COPY.notSaved);
  await finishLookup();
  await screen.findByText('Color added');
  await click(COPY.publish);
  await screen.findByText(COPY.published);
  expect(screen.queryByText(COPY.notSaved)).toBeNull();
  expect(screen.queryByRole('button', { name: COPY.tryAgain })).toBeNull();
  expect(changeLookAction).toHaveBeenCalledTimes(2);
});

it('keeps a second color picked while reading and still offers the original website pair', async () => {
  const finishLookup = await pickSecondDuringLookup();
  await finishLookup();
  await screen.findByText('Color added');
  expect(screen.getByRole('button', { name: 'Second color, #CC2266' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Main color, #123456' })).toBeTruthy();
  expect(radio('From your website').checked).toBe(false);
  await userEvent.click(radio('From your website'));
  expect(screen.getByRole('button', { name: 'Second color, #DD8034' })).toBeTruthy();
});
