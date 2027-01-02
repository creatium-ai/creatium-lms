import { content, field, icon, key, live, logo, look, read, result, site } from './website-kit';
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { COPY } from '../../(shell)/brand/_screen/copy';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { useBrand } from '../../(shell)/brand/_screen/use-brand';
import { useWebsite } from '../../(shell)/brand/_screen/use-website';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { whyNot } from '../../(shell)/brand/_screen/why-not';
import { button, openWizard, OWNER, PLAIN, press, radio, reload } from './kit';

vi.mock('../../(shell)/brand/_screen/why-not', () => ({ whyNot: vi.fn() }));

const other = { ...logo, data: 'b3RoZXI=' };
const own = { ...logo, data: 'b3du' };
const status = () => screen.getByRole('status').textContent;
const shown = () => button('Change logo').querySelector('img')?.getAttribute('src');

function upload(type = 'image/png') {
  fireEvent.change(screen.getByLabelText(/logo$/, { selector: 'input' }), {
    target: { files: [new File(['x'], 'logo', { type })] },
  });
}

async function pickBoth() {
  fireEvent.click(radio('Black'));
  vi.mocked(shrinkFor).mockResolvedValueOnce(own);
  upload();
  await waitFor(() => expect(shown()).toContain(own.data));
}

async function readOther() {
  vi.mocked(suggestBrand).mockResolvedValue({
    kind: 'ready',
    value: { brand: { ...site, colors: { ...site.colors, main: '#543210', second: null } } },
  });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [other], photos: [] },
  });
  vi.mocked(shrinkFor).mockResolvedValue(other);
  fireEvent.change(field(), { target: { value: 'other.example' } });
  press('Get my brand');
  await screen.findByRole('button', { name: 'Get my brand' });
}

it('replaces website choices after reload and drops a missing tab icon and accent', async () => {
  openWizard();
  read();
  await result();
  reload();
  await readOther();
  expect(shown()).toContain(other.data);
  expect(button('Your own color, #543210')).toBeTruthy();
  press('Continue');
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', other));
  expect(changeLookAction).toHaveBeenCalledWith({ mainColor: '#543210' }, '#D9A73E');
});

it('keeps hand picks after reload while replacing the website accent and icon', async () => {
  openWizard();
  read();
  await result();
  await pickBoth();
  reload();
  await readOther();
  expect(shown()).toContain(own.data);
  expect(radio('Black').checked).toBe(true);
  press('Continue');
  await waitFor(() => expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', own));
  expect(changeLookAction).toHaveBeenCalledWith({ mainColor: '#1D2424' }, '#D9A73E');
});

it('treats all choices in an older draft as hand picks', async () => {
  sessionStorage.setItem(
    key,
    JSON.stringify({ owner: OWNER, look, pictures: { logo, icon }, lost: [], tried: false }),
  );
  openWizard();
  await readOther();
  expect(shown()).toContain(logo.data);
  expect(button('Your own color, #123456')).toBeTruthy();
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledWith('icon', icon, 'none');
  expect(changeLookAction).toHaveBeenCalledWith(look);
});

it('keeps both hand picks after Continue, Back and reload', async () => {
  openWizard();
  await pickBoth();
  const brand = { ...live, logo: '/own', look: { mainColor: '#1D2424', accentColor: '#D9A73E' } };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
  press('Continue');
  await content();
  press('Back');
  reload({ brand });
  await readOther();
  expect(shown()).toBe('/own');
  expect(radio('Black').checked).toBe(true);
});

it('keeps a saved manual logo after an icon conflict, reload and another search', async () => {
  openWizard();
  read();
  await result();
  vi.mocked(shrinkFor).mockResolvedValueOnce(own);
  upload();
  await waitFor(() => expect(shown()).toContain(own.data));
  const brand = { ...live, logo: '/own' };
  vi.mocked(changePictureAction)
    .mockResolvedValueOnce({ kind: 'done', brand })
    .mockResolvedValueOnce({ kind: 'icon_changed' });
  press('Continue');
  await screen.findByText(/The tab icon changed/);
  reload({ brand });
  await readOther();
  expect(shown()).toBe('/own');
});

it.each([
  ['unreadable', 'image/png'],
  ['tooLarge', 'image/jpeg'],
  ['unreadable', 'text/plain'],
] as const)('allows a website logo after a failed upload (%s, %s)', async (why, type) => {
  openWizard();
  vi.mocked(shrinkFor).mockResolvedValueOnce(null);
  vi.mocked(whyNot).mockResolvedValueOnce(why);
  upload(type);
  await screen.findByText(COPY[why]);
  await readOther();
  expect(shown()).toContain(other.data);
  expect(screen.queryByText(COPY[why])).toBeNull();
});

it('a failed replacement leaves the earlier hand pick protected', async () => {
  openWizard();
  await pickBoth();
  vi.mocked(shrinkFor).mockResolvedValueOnce(null);
  vi.mocked(whyNot).mockResolvedValueOnce('unreadable');
  upload();
  await screen.findByText(COPY.unreadable);
  await readOther();
  expect(shown()).toContain(own.data);
  expect(screen.getByText(COPY.unreadable)).toBeTruthy();
});

it.each([true, false])('Escape leaves a website color replaceable (edited: %s)', async (edit) => {
  openWizard();
  read();
  await result();
  press('Your own color, #123456');
  const code = screen.getByLabelText('Color code');
  if (edit) {
    fireEvent.change(code, { target: { value: '#CC2266' } });
  }
  fireEvent.keyDown(code, { key: 'Escape' });
  expect(button('Your own color, #123456')).toBeTruthy();
  reload();
  await readOther();
  expect(button('Your own color, #543210')).toBeTruthy();
});

it('explains when every suggestion was already picked by hand', async () => {
  openWizard();
  await pickBoth();
  await readOther();
  expect(status()).toBe('Your choices are kept');
});

it('keeps the website icon source if a replacement upload fails', async () => {
  const { result } = renderHook(() => useWebsite(useBrand(PLAIN, 'paper')));
  act(() => result.current.site.edit('sample.example'));
  await act(() => result.current.site.find());
  vi.mocked(shrinkFor).mockResolvedValueOnce(null);
  vi.mocked(whyNot).mockResolvedValueOnce('unreadable');
  await act(() => result.current.brand.pick('icon', new File(['x'], 'icon.png')));
  expect(result.current.site.summary).toContain('tab icon');
  vi.mocked(suggestPictures).mockResolvedValueOnce({
    kind: 'ready',
    value: { logos: [logo], photos: [] },
  });
  await act(() => result.current.site.find());
  expect(result.current.brand.pictures.icon).toBeNull();
  expect(result.current.brand.message?.text).toBe(COPY.unreadable);
  await act(() => result.current.site.find());
  expect(result.current.brand.message).toBeNull();
});

it('names every website choice again on the second read', async () => {
  openWizard();
  read();
  await result();
  press('Get my brand');
  await result();
  expect(status()).toBe('Logo, tab icon, and colors added');
});
