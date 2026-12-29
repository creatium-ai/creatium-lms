import { content, field, icon, key, live, logo, look, read, result } from './website-kit';
import { act, fireEvent, renderHook, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { useBrand } from '../../(shell)/brand/_screen/use-brand';
import { useWebsite } from '../../(shell)/brand/_screen/use-website';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { openWizard, PLAIN, press, radio, reload } from './kit';

const preview = () => screen.getByText('Welcome, Ria').closest<HTMLElement>('[style*="--brand"]')!;

it('shows the live icon after a conflict and never retries the rejected icon', async () => {
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [], photos: [], icon },
  });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'icon_changed' });
  openWizard();
  read();
  await result();
  press('Continue');
  await screen.findByText(/The tab icon changed/);
  expect(sessionStorage.getItem(key)).toBeNull();
  reload({ brand: { ...PLAIN, icon: '/current', iconVersion: 'new' } });
  expect(preview().querySelector('img')?.getAttribute('src')).toBe('/current');
  expect(sessionStorage.getItem(key)).toBeNull();
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('icon', icon, 'none');
});

it('keeps a usable website accent when Black is picked after the lookup', async () => {
  const chosen = { ...look, mainColor: '#1D2424' };
  const brand = { ...live, look: chosen };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
  openWizard();
  read();
  await result();
  fireEvent.click(radio('Black'));
  expect(preview().style.getPropertyValue('--accent')).toBe(look.accentColor);
  press('Continue');
  await content();
  expect(changeLookAction).toHaveBeenCalledWith(chosen);
});

it('saves only the second website logo when its icon and colors are missing', async () => {
  openWizard('', { brand: { ...PLAIN, icon: '/live', iconVersion: 'first' } });
  read();
  await result();
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [logo], photos: [] },
  });
  fireEvent.change(field(), { target: { value: 'other.example' } });
  expect(screen.getByRole('status').textContent).toBe('');
  press('Get my brand');
  await screen.findByRole('button', { name: 'Get my brand' });
  expect(field().value).toBe('other.example');
  expect(preview().querySelector('img')?.getAttribute('src')).toBe('/live');
  expect(radio('Teal').checked).toBe(true);
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', logo);
  expect(changeLookAction).not.toHaveBeenCalled();
});

it('keeps the manual main color and logo on Brand when the next site has no suggestions', async () => {
  const { result } = renderHook(() =>
    useWebsite(useBrand(PLAIN, 'paper', { waitForPictures: true })),
  );
  act(() => result.current.site.edit('sample.example'));
  await act(() => result.current.site.find());
  const pickMain = (mainColor: string) =>
    act(() =>
      result.current.brand.setLook({ ...result.current.brand.look, mainColor }, { mainColor }),
    );
  pickMain(look.accentColor);
  expect(result.current.brand.look.accentColor).not.toBe(look.accentColor);
  const mainColor = '#1D2424';
  pickMain(mainColor);
  expect(result.current.brand.look.accentColor).toBe(look.accentColor);
  await act(() => result.current.brand.pick('logo', new File(['logo'], 'own.png')));
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [], photos: [] },
  });
  act(() => result.current.site.edit('other.example'));
  await act(() => result.current.site.find());
  expect(result.current.brand.unsaved.pictures).toEqual({ logo });
  expect(result.current.brand.look).toEqual({ mainColor, accentColor: '#D9A73E' });
});

// jsdom does not apply media queries, so inspect the rules matching the rendered bar.
it('shows the icon and accent avatar together in the compact phone bar', async () => {
  openWizard();
  read();
  await result();
  const bar = preview().querySelector(`img[src$="${icon.data}"]`)!.closest('[aria-hidden]')!;
  const styles = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
  const rules = styles
    .filter((rule) => rule instanceof CSSMediaRule && rule.media.mediaText.includes('max-width'))
    .flatMap((rule) => [...(rule as CSSMediaRule).cssRules] as CSSStyleRule[])
    .filter((rule) => bar.matches(rule.selectorText));
  expect(rules.map(({ style }) => style.display)).not.toContain('none');
  expect(rules.some(({ style }) => parseInt(style.height) <= 44)).toBe(true);
  const avatar = bar.lastElementChild!;
  const accents = styles.filter(
    (rule) =>
      rule instanceof CSSStyleRule &&
      rule.style.background === 'var(--accent)' &&
      avatar.matches(rule.selectorText),
  );
  expect(accents.length).toBeGreaterThan(0);
  expect(preview().style.getPropertyValue('--accent')).toBe(look.accentColor);
});
