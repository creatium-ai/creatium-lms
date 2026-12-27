import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { useIsOnLight } from '../../../../../_brand/logo-ground';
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
vi.mock('../website', () => ({ suggestBrand: vi.fn(), suggestPictures: vi.fn() }));
vi.mock('../shrink', () => ({ shrinkFor: vi.fn() }));

const current = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  adminHome: null,
};
const photo = { contentType: 'image/png', data: 'AHg=', width: 1800, height: 1200 } as const;
const saved = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const show = async (ownAddress = false) => {
  renderInTheme(
    <BrandScreen
      current={current}
      fallback="atlas"
      themes={[]}
      logo="/original.svg"
      ownAddress={ownAddress}
    />,
  );
  await userEvent.click(screen.getByText('Use your company website'));
  fireEvent.change(await screen.findByLabelText('Company website'), {
    target: { value: 'sample.example' },
  });
};
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { photos: [photo], logos: [] },
  });
  vi.mocked(shrinkFor).mockResolvedValue(saved);
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: current });
});
afterEach(cleanup);

describe('a website on the Brand page', () => {
  it('keeps lookup controls out of the closed panel and retains the address when reopened', async () => {
    await show();
    const toggle = screen.getByText('Use your company website');
    expect(toggle.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(toggle);
    await waitFor(() => expect(screen.queryByLabelText('Company website')).toBeNull());
    await userEvent.click(toggle);
    expect(await screen.findByDisplayValue('sample.example')).toBeTruthy();
    expect(suggestBrand).not.toHaveBeenCalled();
    expect(suggestPictures).not.toHaveBeenCalled();
  });
  it('lets an admin select a suggested color without publishing', async () => {
    vi.mocked(suggestBrand).mockResolvedValue({
      kind: 'ready',
      value: {
        brand: {
          colors: {
            main: '#123456',
            second: null,
            accent: null,
            page: null,
            text: null,
            card: null,
          },
          strongest: [],
          headingFont: null,
          bodyFont: null,
          corners: null,
        },
      },
    });
    await show();
    await click('Find colors');
    expect(suggestPictures).not.toHaveBeenCalled();
    const swatch = await screen.findByRole('button', { name: '#123456' });
    expect(screen.getByText('1 color found.').getAttribute('role')).toBe('status');
    expect(swatch.textContent).toBe('');
    await userEvent.click(swatch);
    expect(screen.getByRole('button', { name: '#123456' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(changeLookAction).not.toHaveBeenCalled();
    expect(changePictureAction).not.toHaveBeenCalled();
  });
  it('uses the selected destination only after Publish and hides sign-in on a shared address', async () => {
    await show();
    await click('Find pictures');
    await click('Learner home');
    expect(screen.getByText('1 picture found.').getAttribute('role')).toBe('status');
    expect(screen.queryByRole('button', { name: 'Sign-in page' })).toBeNull();
    await click('Use photo 1 for Learner home');
    expect(shrinkFor).toHaveBeenCalledWith('background', expect.any(File));
    expect(changePictureAction).not.toHaveBeenCalled();
    // Publishing an earlier choice must still work while another search is pending.
    vi.mocked(suggestBrand).mockReturnValueOnce(new Promise(() => {}));
    await click('Find colors');
    expect(suggestBrand).toHaveBeenCalledTimes(1);
    await click(COPY.publish);
    await waitFor(() =>
      expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('background', saved),
    );
  });
  it('puts a pale logo on the menu color and keeps keyboard focus while choosing it', async () => {
    vi.mocked(useIsOnLight).mockReturnValue(false);
    vi.mocked(suggestPictures).mockResolvedValue({
      kind: 'ready',
      value: { logos: [photo], photos: [] },
    });
    vi.mocked(shrinkFor).mockReturnValueOnce(new Promise(() => {}));
    await show();
    await click('Find pictures');
    const button = await screen.findByRole('button', { name: 'Use logo 1' });
    expect(useIsOnLight).toHaveBeenCalledWith('data:image/png;base64,AHg=');
    expect(button.querySelector('img[data-logo]:not([data-on-light])')).toBeTruthy();
    button.focus();
    await userEvent.keyboard('{Enter}{Enter}');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    expect(shrinkFor).toHaveBeenCalledTimes(1);
  });
  it('offers the sign-in picture only on a company address', async () => {
    await show(true);
    await click('Find pictures');
    await click('Sign-in page');
    await click('Use photo 1 for Sign-in page');
    expect(shrinkFor).toHaveBeenCalledWith('signIn', expect.any(File));
    expect(changePictureAction).not.toHaveBeenCalled();
  });
});
