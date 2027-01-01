import { field, logo, pictures, site } from './website-kit';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { PAUSE_MS } from '../../(shell)/brand/_screen/use-auto-read';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { button, openWizard, press, radio } from './kit';

const ADDRESS = 'sample.example';
const ADDED = 'Logo, tab icon, and colors added';
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const status = () => screen.getByRole('status').textContent;
const shownLogo = () => button('Change logo').querySelector('img')?.getAttribute('src');
const addresses = () =>
  vi.mocked(suggestBrand).mock.calls.map(([input]) => (input as { address: string }).address);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the brand in setup, without a click', () => {
  it.each([ADDRESS, ` https://www.${ADDRESS}/about `, 'http://sample.co.uk', 'müller.example'])(
    'loads after a short pause for %s, and saves nothing',
    async (address) => {
      openWizard();
      type(address);
      await pass(PAUSE_MS - 1);
      expect(suggestBrand).not.toHaveBeenCalled();
      await pass(1);
      expect(addresses()).toEqual([address.trim()]);
      expect(suggestPictures).toHaveBeenCalledOnce();
      expect(status()).toBe(ADDED);
      expect(button('Your own color, #123456')).toBeTruthy();
      expect(shownLogo()).toContain(logo.data);
      expect(changeLookAction).not.toHaveBeenCalled();
      expect(changePictureAction).not.toHaveBeenCalled();
    },
  );

  it.each([
    '',
    'sample',
    'sample.',
    'sample.e',
    'www.sample',
    'https://',
    'https://sample',
    'sample. example',
    'jo@sample.example',
    'sample.example:8080',
    '127.0.0.1',
  ])('does not read "%s", which is no whole address', async (address) => {
    openWizard();
    type(address);
    fireEvent.blur(field());
    await pass(PAUSE_MS * 3);
    expect(suggestBrand).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('waits for the last key, so one address is read once', async () => {
    openWizard();
    for (const typed of ['sample.ex', 'sample.exam', ADDRESS]) {
      type(typed);
      await pass(PAUSE_MS / 2);
    }
    expect(suggestBrand).not.toHaveBeenCalled();
    await pass(PAUSE_MS);
    fireEvent.blur(field());
    await pass(PAUSE_MS * 3);
    expect(addresses()).toEqual([ADDRESS]);
  });

  it.each(['Enter', 'leaving the field', 'the button'])('starts at once on %s', async (way) => {
    openWizard();
    type(ADDRESS);
    if (way === 'Enter') {
      fireEvent.keyDown(field(), { key: 'Enter' });
    } else if (way === 'the button') {
      fireEvent.blur(field(), { relatedTarget: button('Get my brand') });
      press('Get my brand');
    } else {
      fireEvent.blur(field());
    }
    expect(addresses()).toEqual([ADDRESS]);
    await pass(PAUSE_MS * 3);
    expect(addresses()).toEqual([ADDRESS]);
    expect(status()).toBe(ADDED);
  });

  it('shows that it reads, and a press of the button then does not start it again', async () => {
    const answer = Promise.withResolvers<typeof pictures>();
    vi.mocked(suggestPictures).mockReturnValue(answer.promise);
    openWizard();
    type(ADDRESS);
    await pass(PAUSE_MS);
    press('Reading...');
    expect(suggestBrand).toHaveBeenCalledOnce();
    await act(async () => answer.resolve(pictures));
    expect(status()).toBe(ADDED);
  });

  it('never lets the answer for an older address win', async () => {
    const older = Promise.withResolvers<Awaited<ReturnType<typeof suggestPictures>>>();
    vi.mocked(suggestPictures).mockReturnValueOnce(older.promise);
    openWizard();
    type('older.example');
    await pass(PAUSE_MS);
    type(ADDRESS);
    expect(vi.mocked(suggestPictures).mock.calls[0]?.[1]?.aborted).toBe(true);
    await pass(PAUSE_MS);
    const other = { ...logo, data: 'b2xkZXI=' };
    await act(async () =>
      older.resolve({ kind: 'ready', value: { ...pictures.value, logos: [other] } }),
    );
    expect(addresses()).toEqual(['older.example', ADDRESS]);
    expect(shownLogo()).toContain(logo.data);
  });

  it('keeps a color and a logo that were picked by hand', async () => {
    const own = { ...logo, data: 'b3du' };
    openWizard();
    fireEvent.click(radio('Black'));
    vi.mocked(shrinkFor).mockResolvedValueOnce(own);
    fireEvent.change(screen.getByLabelText('Upload a logo', { selector: 'input' }), {
      target: { files: [new File(['x'], 'own.png', { type: 'image/png' })] },
    });
    await pass(0);
    type(ADDRESS);
    await pass(PAUSE_MS);
    expect(addresses()).toEqual([ADDRESS]);
    expect(radio('Black').checked).toBe(true);
    expect(shownLogo()).toContain(own.data);
  });

  it('says why it could not be read, and tries again only when asked', async () => {
    vi.mocked(suggestBrand).mockResolvedValueOnce({ kind: 'busy' });
    vi.mocked(suggestPictures).mockResolvedValueOnce({ kind: 'busy' });
    openWizard();
    type(ADDRESS);
    await pass(PAUSE_MS);
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.blur(field());
    await pass(PAUSE_MS * 3);
    expect(suggestBrand).toHaveBeenCalledOnce();
    press('Get my brand');
    await pass(0);
    expect(status()).toBe(ADDED);
  });

  it.each(['Continue', 'Skip'])('does not start once %s is pressed', async (way) => {
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: site } });
    openWizard();
    type(ADDRESS);
    fireEvent.blur(field(), { relatedTarget: button(way) });
    press(way);
    await pass(PAUSE_MS * 3);
    expect(suggestBrand).not.toHaveBeenCalled();
  });
});
