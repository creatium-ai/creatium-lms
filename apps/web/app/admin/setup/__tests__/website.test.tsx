import { logo, icon, pictures, site, live, key, field, read, result, content } from './website-kit';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { button, FRESH, openWizard, PLAIN, press, radio, reload } from './kit';

const manual = { ...logo, data: 'ZGVm' };
const { look } = live;
const noPictures = { kind: 'ready' as const, value: { logos: [], photos: [] } };

it.each(['manual', 'website'])('restores only the %s main color after reload', async (source) => {
  const mainColor = source === 'manual' ? '#1D2424' : look.mainColor;
  vi.mocked(suggestPictures).mockResolvedValue(noPictures);
  openWizard();
  if (source === 'manual') {
    fireEvent.click(radio('Black'));
  } else {
    const brand = { ...site, colors: { ...site.colors, second: null } };
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand } });
    read();
    await result();
  }
  await waitFor(() => {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    expect(saved?.look).toEqual({ mainColor });
  });
  reload({ brand: { ...PLAIN, look: { ...look, mainColor: '#543210' } } });
  const brand = { ...PLAIN, look: { ...look, mainColor } };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand });
  press('Continue');
  await content();
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith({ mainColor }, look.accentColor);
});

it.each([
  [look, 'Your choices are kept'],
  [{ ...look, mainColor: '#543210' }, 'Color added'],
] as const)('counts only website colors that differ from %o', async (current, summary) => {
  vi.mocked(suggestPictures).mockResolvedValue(noPictures);
  openWizard('', { brand: { ...PLAIN, look: current } });
  read();
  await result();
  expect(screen.getByRole('status').textContent).toBe(summary);
});

it('reads on Enter, previews the draft, then saves all four choices on Continue', async () => {
  openWizard();
  expect(document.forms).toHaveLength(1);
  expect(field().required).toBe(false);
  expect(field().placeholder).toBe('yourcompany.com');
  await userEvent.type(field(), 'sample.example{Enter}');
  await result();
  expect(screen.getByRole('status').textContent).toBe('Logo, tab icon, and colors added');
  expect(screen.queryByText(/photos/i)).toBeNull();
  expect(button('Your own color, #123456')).toBeTruthy();
  const preview = screen.getByText('Welcome, Ria').closest('[style*="--brand"]');
  expect(preview?.innerHTML).not.toContain(icon.data);
  expect(preview?.innerHTML).toContain(logo.data);
  expect(preview?.getAttribute('style')).toContain(look.accentColor);
  expect(changeLookAction).not.toHaveBeenCalled();
  expect(changePictureAction).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(field());
  press('Continue');
  await content();
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(look);
  expect(vi.mocked(changePictureAction).mock.calls).toEqual([
    ['logo', logo],
    ['icon', icon, 'none'],
  ]);
  expect(sessionStorage.getItem(key)).toBeNull();
});

it('keeps the website controls in place and announces only the logo it found', async () => {
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [logo], photos: [] },
  });
  openWizard();
  const address = field();
  const action = button('Get my brand');
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('');
  read();
  expect(button('Reading...')).toBe(action);
  expect(field()).toBe(address);
  await result();
  expect(screen.getByLabelText('Company website')).toBe(address);
  expect(button('Get my brand')).toBe(action);
  expect(status.textContent).toBe('Logo added');
  expect(screen.queryByText('From sample.example')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Change website' })).toBeNull();
});

it('keeps phone reading order and leaves Enter in Name to the step', async () => {
  vi.stubGlobal('innerWidth', 320);
  openWizard('', { initial: { ...FRESH, slug: null, name: 'My organization' } });
  const name = screen.getByRole('textbox', { name: 'Company name' });
  const order = [
    name,
    field(),
    button('Get my brand'),
    button('Upload a logo'),
    screen.getByRole('radiogroup', { name: 'Color' }),
  ];
  for (const [index, next] of order.slice(1).entries()) {
    expect(order[index]?.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  }
  await userEvent.type(name, '{Enter}');
  await content();
  expect(suggestBrand).not.toHaveBeenCalled();
});

it.each(['before', 'during'])(
  'keeps a dot and a pending file picked %s the search',
  async (when) => {
    const chosen = { ...look, mainColor: '#1D2424' };
    vi.mocked(changeLookAction).mockResolvedValue({
      kind: 'done',
      brand: { ...PLAIN, look: chosen },
    });
    vi.mocked(changePictureAction).mockResolvedValue({
      kind: 'done',
      brand: { ...live, look: chosen },
    });
    const answer = Promise.withResolvers<typeof pictures>();
    const file = Promise.withResolvers<typeof manual>();
    vi.mocked(suggestPictures).mockReturnValue(answer.promise);
    vi.mocked(shrinkFor).mockReturnValueOnce(file.promise);
    openWizard();
    if (when === 'during') {
      read();
    }
    fireEvent.click(radio('Black'));
    fireEvent.change(screen.getByLabelText('Upload a logo', { selector: 'input' }), {
      target: { files: [new File(['x'], 'own.png', { type: 'image/png' })] },
    });
    if (when === 'before') {
      read();
    }
    await act(async () => answer.resolve(pictures));
    await result();
    expect(radio('Black').checked).toBe(true);
    expect(shrinkFor).toHaveBeenCalledTimes(2);
    press('Continue');
    await act(async () => file.resolve(manual));
    await content();
    expect(changePictureAction).toHaveBeenCalledWith('logo', manual);
    expect(changeLookAction).toHaveBeenCalledWith(chosen);
  },
);

it('uses the same alert color for website and name errors', async () => {
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'failed' });
  vi.mocked(suggestPictures).mockResolvedValue({ kind: 'failed' });
  openWizard('', { initial: { ...FRESH, slug: null, name: 'My organization' } });
  read();
  const error = await screen.findByText(/could not read this website/);
  expect(error.getAttribute('role')).toBe('alert');
  fireEvent.change(screen.getByRole('textbox', { name: 'Company name' }), {
    target: { value: 'x'.repeat(81) },
  });
  press('Continue');
  const nameError = await screen.findByText(/Use 1 to 80 letters/);
  expect(getComputedStyle(error).color).toBe(getComputedStyle(nameError).color);
});

it('reports failure and allows Continue', async () => {
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'failed' });
  vi.mocked(suggestPictures).mockResolvedValue({ kind: 'failed' });
  openWizard();
  read();
  await screen.findByText(/could not read this website/);
  press('Continue');
  await content();
  expect(changePictureAction).not.toHaveBeenCalled();
});

it.each(['Continue', 'Skip'])(
  'stops both reads immediately on %s and ignores late replies',
  async (way) => {
    const answer = Promise.withResolvers<typeof pictures>();
    vi.mocked(suggestPictures).mockReturnValue(answer.promise);
    openWizard();
    read();
    expect(button('Reading...')).toBeTruthy();
    press(way);
    expect(vi.mocked(suggestBrand).mock.calls[0]?.[1]?.aborted).toBe(true);
    expect(vi.mocked(suggestPictures).mock.calls[0]?.[1]?.aborted).toBe(true);
    await content();
    await act(async () => answer.resolve(pictures));
    press('Back');
    expect(radio('Teal').checked).toBe(true);
    expect(button('Upload a logo')).toBeTruthy();
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(changeLookAction).not.toHaveBeenCalled();
    expect(changePictureAction).not.toHaveBeenCalled();
  },
);
