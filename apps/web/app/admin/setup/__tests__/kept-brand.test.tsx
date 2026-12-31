import {
  choose,
  expectOnlySources,
  dropDuringSave,
  savesTheSecond,
  sent,
  LATER,
  isLive,
  inTab,
  LOGO,
  PHOTO,
  said,
  shows,
  withRoomFor,
  worn,
} from './kept-brand-kit';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { COPY } from '../../(shell)/brand/_screen/copy';
import { whyNot } from '../../(shell)/brand/_screen/why-not';
import { COMPANY, FRESH, heading, openWizard, PLAIN, press, radio, reload } from './kit';

const BRAND_STEP = 'Make it yours';
const CONTENT = 'Start with a course';
const TEAL = 'Teal';
const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };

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

it('keeps only source flags after saving the restored choices', async () => {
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
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(
    { mainColor: INK.mainColor },
    INK.accentColor,
  );
  expectOnlySources();
  press('Back');
  expect(radio('Black').checked).toBe(true);
});

describe('a logo dropped while another is saved', () => {
  it('is the next to be saved when it was read before the answer came', async () => {
    const { read, answer } = await dropDuringSave();
    await read(LATER);
    await answer(isLive('/logo?v=1'));
    await savesTheSecond(answer);
  });

  it('is waited for when the answer came first, and is the next to be saved', async () => {
    const { read, answer } = await dropDuringSave();
    await answer(isLive('/logo?v=1'));
    expect(heading().textContent).toBe(BRAND_STEP);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Skip' }).disabled).toBe(true);
    await read(LATER);
    await savesTheSecond(answer);
  });

  it.each(['before', 'after'])('is said to be unreadable %s the answer came', async (when) => {
    vi.mocked(whyNot).mockResolvedValue('unreadable');
    const { read, answer } = await dropDuringSave();
    const steps = [() => read(null), () => answer(isLive('/logo?v=1'))];
    for (const step of when === 'before' ? steps : steps.reverse()) {
      await step();
    }
    expect(heading().textContent).toBe(BRAND_STEP);
    expect(said()).toContain(COPY.unreadable);
    press('Continue');
    await waitFor(() => expect(heading().textContent).toBe(CONTENT));
    expect(sent()).toHaveLength(1);
  });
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
