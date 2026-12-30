import { content, field, icon, key, live, logo, look, read, result, site } from './website-kit';
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { useBrand } from '../../(shell)/brand/_screen/use-brand';
import { useWebsite } from '../../(shell)/brand/_screen/use-website';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { button, FRESH, openWizard, PLAIN, press, radio, reload } from './kit';

const preview = () => screen.getByText('Welcome, Ria').closest<HTMLElement>('[style*="--brand"]')!;

it('shows the company name after an icon conflict and never retries the rejected icon', async () => {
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
  await waitFor(() => expect(sessionStorage.getItem(key)).toBeNull());
  reload({ brand: { ...PLAIN, icon: '/current', iconVersion: 'new' } });
  expect(preview().querySelector('img')).toBeNull();
  expect(preview().textContent).toContain(FRESH.name);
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
  expect(preview().querySelector('img')?.getAttribute('src')).toContain(logo.data);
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

it.each(['logo', 'color'])('keeps only the manual %s after Continue and Back', async (pick) => {
  openWizard();
  read();
  await result();
  const saved = { ...live };
  if (pick === 'logo') {
    saved.logo = '/own';
    vi.mocked(shrinkFor).mockResolvedValueOnce({ ...logo, data: 'ZGVm' });
    fireEvent.change(screen.getByLabelText('Change logo', { selector: 'input' }), {
      target: { files: [new File(['x'], 'own.png', { type: 'image/png' })] },
    });
  } else {
    saved.look = { ...look, mainColor: '#1D2424' };
    fireEvent.click(radio('Black'));
  }
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: saved });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: saved });
  press('Continue');
  await content();
  press('Back');
  const next = { ...logo, data: 'YWJjZA==' };
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [next], photos: [] },
  });
  vi.mocked(shrinkFor).mockResolvedValue(next);
  vi.mocked(suggestBrand).mockResolvedValue({
    kind: 'ready',
    value: { brand: { ...site, colors: { ...site.colors, main: '#543210' } } },
  });
  read();
  await result();
  expect(preview().querySelector('img')?.getAttribute('src')).toContain(
    pick === 'logo' ? '/own' : next.data,
  );
  expect(radio('Black').checked).toBe(pick === 'color');
  if (pick === 'logo') {
    expect(button('Your own color, #543210')).toBeTruthy();
  }
});

// jsdom does not apply media queries, so inspect the rules matching the rendered elements.
function phoneStyles(element: Element) {
  return [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule)
    .filter((rule) => Number(rule.media.mediaText.match(/max-width:\s*([\d.]+)px/)?.[1]) >= 390)
    .flatMap((rule) => [...rule.cssRules])
    .filter(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule && element.matches(rule.selectorText),
    )
    .map((rule) => rule.style);
}

it('keeps a single label line and the name field gap at 390px with a short status', async () => {
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [logo], photos: [] },
  });
  openWizard('', { initial: { ...FRESH, slug: null } });
  const name = screen.getByText('Company name').parentElement!;
  const label = screen.getByText('Company website').parentElement!;
  // jsdom gives FieldFrame's default gap priority over the more specific setup rule.
  const nameGaps = [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule)
    .filter((rule) => rule.style.gap && name.matches(rule.selectorText))
    .map((rule) => rule.style.gap);
  const gap = () => {
    expect(phoneStyles(label).some((style) => style.getPropertyValue('min-height'))).toBe(false);
    expect(nameGaps).toContain(getComputedStyle(label.parentElement!).rowGap);
  };
  gap();
  read();
  await result();
  expect(screen.getByRole('status').textContent).toBe('Logo and colors added');
  gap();
});

it('keeps the named picture button at the top left with only a pencil on phones', () => {
  openWizard();
  const change = button('Change the learner home picture');
  expect(change.querySelector('[data-icon="pencil"]')).toBeTruthy();
  expect(change.textContent).toBe('Change');
  expect(phoneStyles(change.parentElement!)).toContainEqual(
    expect.objectContaining({ left: '10px', right: 'auto', top: '50px' }),
  );
  expect(phoneStyles(change)).toContainEqual(
    expect.objectContaining({ width: '44px', height: '44px', 'font-size': '0' }),
  );
});

it('shows only the logo and accent avatar in the compact phone bar', async () => {
  openWizard();
  read();
  await result();
  const bar = preview().querySelector(`img[src$="${logo.data}"]`)!.closest('[aria-hidden]')!;
  expect(bar.querySelectorAll('img')).toHaveLength(1);
  const styles = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
  const rules = phoneStyles(bar);
  expect(rules.map((style) => style.display)).not.toContain('none');
  expect(rules.some((style) => parseInt(style.height) <= 44)).toBe(true);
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
