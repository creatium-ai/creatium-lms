import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import type { BrandResult } from '../../(shell)/brand/_screen/change';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import {
  COMPANY,
  followHistory,
  FRESH,
  heading,
  openWizard,
  PLAIN,
  press,
  radio,
  reload,
} from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/shrink', () => ({ shrinkFor: vi.fn() }));

const CONTENT = 'Start with a course';
const LOGO = 'UklGRg==';
const PHOTO = 'UklGRh==';
const TEAL = 'Teal';
const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };
const FIELDS = { logo: /^(Upload a|Change) logo$/, photo: /^Change.*learner home/ };

async function choose(which: keyof typeof FIELDS, data: string): Promise<void> {
  vi.mocked(shrinkFor).mockResolvedValueOnce({ contentType: 'image/webp', data });
  const file = new File(['x'], 'picture.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText(FIELDS[which], { selector: 'input' }), {
    target: { files: [file] },
  });
  await waitFor(() => expect(shows(data)).toBe(true));
}
const shows = (data: string) => document.body.innerHTML.includes(`base64,${data}`);
const inTab = () => Object.values({ ...sessionStorage }).join();
const said = () => screen.queryByRole('alert')?.textContent ?? '';
const worn = () => getComputedStyle(heading()).color;

/** A tab with room for this many characters. */
function withRoomFor(size: number): void {
  const items = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => items.delete(key),
    setItem: (key: string, value: string) => {
      if (value.length > size) {
        throw new DOMException('No room', 'QuotaExceededError');
      }
      items.set(key, value);
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('puts the color, the logo and the picture back after a reload, and wears the color', async () => {
  openWizard();
  fireEvent.click(radio('Black'));
  const ink = worn();
  await choose('logo', LOGO);
  await choose('photo', PHOTO);
  reload();
  expect(radio('Black').checked).toBe(true);
  expect(worn()).toBe(ink);
  expect([shows(LOGO), shows(PHOTO)]).toEqual([true, true]);
  expect(said()).toBe('');
});

it('saves what was put back, and keeps none of it then', async () => {
  const colored = { ...PLAIN, look: INK };
  const brand = { ...colored, logo: '/brand/logo?v=1' };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: colored });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand });
  openWizard();
  fireEvent.click(radio('Black'));
  await choose('logo', LOGO);
  reload();
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  const body = { contentType: 'image/webp', data: LOGO };
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', body);
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(INK);
  expect(inTab()).toBe('');
  press('Back');
  expect(radio('Black').checked).toBe(true);
});

it('stays with a logo that was dropped while another was saved, and saves that next', async () => {
  const answers: ((result: BrandResult) => void)[] = [];
  vi.mocked(changePictureAction).mockImplementation(
    () => new Promise((resolve) => answers.push(resolve)),
  );
  openWizard();
  await choose('logo', LOGO);
  press('Continue');
  await waitFor(() => expect(answers).toHaveLength(1));
  vi.mocked(shrinkFor).mockResolvedValueOnce({ contentType: 'image/webp', data: PHOTO });
  fireEvent.drop(screen.getByRole('button', { name: FIELDS.logo }), {
    dataTransfer: { files: [new File(['x'], 'other.png', { type: 'image/png' })] },
  });
  await waitFor(() => expect(shows(PHOTO)).toBe(true));
  await act(async () => answers[0]?.({ kind: 'done', brand: { ...PLAIN, logo: '/logo?v=1' } }));
  expect(heading().textContent).not.toBe(CONTENT);
  expect(shows(PHOTO)).toBe(true);
  expect(inTab()).toContain(PHOTO);
  expect(inTab()).not.toContain(LOGO);

  press('Continue');
  await waitFor(() => expect(answers).toHaveLength(2));
  const body = { contentType: 'image/webp', data: PHOTO };
  expect(changePictureAction).toHaveBeenLastCalledWith('logo', body);
  await act(async () => answers[1]?.({ kind: 'done', brand: { ...PLAIN, logo: '/logo?v=2' } }));
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  expect(inTab()).toBe('');
});

it('keeps nothing once the step is skipped or the color is as it was', async () => {
  openWizard();
  fireEvent.click(radio('Black'));
  expect(inTab()).not.toBe('');
  fireEvent.click(radio(TEAL));
  expect(inTab()).toBe('');
  fireEvent.click(radio('Black'));
  press('Skip');
  expect(inTab()).toBe('');
  reload();
  press('Back');
  expect(radio(TEAL).checked).toBe(true);
});

it('keeps the rest of what does not fit, and says what to choose again', async () => {
  withRoomFor(1000);
  openWizard();
  fireEvent.click(radio('Black'));
  await choose('logo', LOGO);
  await choose('photo', 'A'.repeat(2000));
  reload();
  expect(radio('Black').checked).toBe(true);
  expect(shows(LOGO)).toBe(true);
  const words = 'Your picture was too large to keep in this tab. Choose it again.';
  expect(said()).toBe(words);
  reload();
  expect(said()).toBe(words);
  await choose('photo', PHOTO);
  expect(said()).toBe('');
  reload();
  expect([shows(PHOTO), said()]).toEqual([true, '']);
});

it('says so when neither picture fits, until the step is over', async () => {
  withRoomFor(1000);
  openWizard();
  await choose('logo', 'B'.repeat(2000));
  await choose('photo', 'A'.repeat(2000));
  reload();
  expect(said()).toBe(
    'Your logo and picture were too large to keep in this tab. Choose them again.',
  );
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(CONTENT));
  press('Back');
  expect(said()).toBe('');
  reload();
  expect(said()).toBe('');
});

it.each([
  ['another person', `${COMPANY}:lee`],
  ['another company', '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01:ria'],
])('shows %s in the same tab nothing, and clears it', async (_who, owner) => {
  openWizard();
  fireEvent.click(radio('Black'));
  await choose('logo', LOGO);
  reload({ owner });
  expect(radio(TEAL).checked).toBe(true);
  expect(shows(LOGO)).toBe(false);
  expect(inTab()).toBe('');
});

it('keeps the name typed on an install that has none', () => {
  const initial = { ...FRESH, slug: null, name: 'My organization' };
  const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Company name' });
  openWizard('', { initial });
  fireEvent.change(field(), { target: { value: 'Oak Hill' } });
  reload({ initial });
  expect(field().value).toBe('Oak Hill');
  press('Skip');
  expect(inTab()).toBe('');
});
