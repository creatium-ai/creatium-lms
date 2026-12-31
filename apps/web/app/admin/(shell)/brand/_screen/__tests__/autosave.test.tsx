import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BrandView } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLookAction, changePictureAction } from '../actions';
import type { BrandResult } from '../change';
import { SAVE_AFTER_MS } from '../use-autosave';
import { useBrand } from '../use-brand';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));

const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const NONE: BrandView = { name: null, look: null, theme: null, ...PICTURELESS };
const gold = STANDARD_LOOK.accentColor;
const [RED, BLUE, GREEN] = ['#AA1122', '#1122AA', '#11AA22'] as const;

const start = (savesItself = true, current = NONE) =>
  renderHook(() => useBrand(current, 'atlas', { savesItself })).result;
type Brand = ReturnType<typeof start>;
const done = (mainColor: string): BrandResult => ({
  kind: 'done',
  brand: { ...NONE, look: { mainColor, accentColor: gold } },
});
/** One choice of a palette. */
const pick = (brand: Brand, mainColor: string) =>
  act(() => brand.current.setLook({ mainColor, accentColor: gold }));
/** One step in the open picker. */
const drag = (brand: Brand, mainColor: string) =>
  act(() => brand.current.setLook({ mainColor, accentColor: gold }, { mainColor }));
const pass = (ms = SAVE_AFTER_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const sent = () =>
  vi
    .mocked(changeLookAction)
    .mock.calls.map(([colors]) => (colors as typeof STANDARD_LOOK).mainColor);
const later = () => {
  const { promise, resolve } = Promise.withResolvers<BrandResult>();
  vi.mocked(changeLookAction).mockReturnValueOnce(promise);
  return (result: BrandResult) => act(async () => resolve(result));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.mocked(changeLookAction).mockImplementation(async (colors) =>
    done((colors as typeof STANDARD_LOOK).mainColor),
  );
});
afterEach(() => vi.useRealTimers());

it('sends one save for a whole drag, a moment after its last step', async () => {
  const brand = start();
  for (const color of [RED, GREEN, BLUE]) {
    drag(brand, color);
    expect(brand.current.look.mainColor).toBe(color);
    await pass(SAVE_AFTER_MS - 100);
  }
  expect(sent()).toEqual([]);
  await pass(100);
  expect(sent()).toEqual([BLUE]);
});

it('says the same thing all through a drag, so nothing is read out twice', () => {
  const brand = start();
  drag(brand, RED);
  const said = brand.current.saving;
  expect(said).toEqual({ of: 'look', kind: 'saving' });
  drag(brand, GREEN);
  expect(brand.current.saving).toBe(said);
});

it('saves at once when asked, as when the picker closes, and not again after it', async () => {
  const brand = start();
  drag(brand, RED);
  await act(() => brand.current.saveNow());
  expect(sent()).toEqual([RED]);
  await pass();
  expect(sent()).toEqual([RED]);
});

it('waits for the answer before the next save, and ends with the newest value', async () => {
  const brand = start();
  const answer = later();
  pick(brand, RED);
  await pass();
  pick(brand, GREEN);
  await pass();
  pick(brand, BLUE);
  await pass();
  expect(sent()).toEqual([RED]);
  await answer(done(RED));
  expect(sent()).toEqual([RED, BLUE]);
  expect(brand.current.look.mainColor).toBe(BLUE);
  expect(brand.current.saving?.kind).toBe('saved');
});

it('saves the color that was in use when it is picked again during the save', async () => {
  const brand = start();
  const answer = later();
  pick(brand, RED);
  await pass();
  pick(brand, STANDARD_LOOK.mainColor);
  await pass();
  await answer(done(RED));
  expect(sent()).toEqual([RED, STANDARD_LOOK.mainColor]);
});

it('takes back just the last change, also when it began before the one before was saved', async () => {
  const brand = start();
  const answer = later();
  pick(brand, RED);
  await pass();
  pick(brand, BLUE);
  await answer(done(RED));
  await pass();
  await act(async () => brand.current.undoSaved());
  expect(sent()).toEqual([RED, BLUE, RED]);
  expect(brand.current.look.mainColor).toBe(RED);
  expect(brand.current.saving?.kind).toBe('undone');
});

it('takes back a whole visit to the picker, however often it was saved', async () => {
  const brand = start();
  act(() => void brand.current.keepColors());
  drag(brand, RED);
  await pass();
  drag(brand, BLUE);
  await pass();
  await act(async () => brand.current.undoSaved());
  expect(sent()).toEqual([RED, BLUE, STANDARD_LOOK.mainColor]);
});

it('keeps the choice after a failure, saves nothing by itself, and tries again when asked', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'failed' });
  pick(brand, RED);
  await pass();
  expect(brand.current.saving).toMatchObject({ kind: 'failed', message: { text: 'Not saved.' } });
  expect(brand.current.look.mainColor).toBe(RED);
  await pass(60_000);
  expect(sent()).toEqual([RED]);
  await act(() => brand.current.saveAgain());
  expect(sent()).toEqual([RED, RED]);
  expect(brand.current.saving?.kind).toBe('saved');
});

it('says what was seen before with every save, so nobody is overwritten', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'brand_changed' });
  pick(brand, RED);
  await pass();
  expect(changeLookAction).toHaveBeenCalledWith({ mainColor: RED }, gold, STANDARD_LOOK);
  expect(brand.current.saving?.message?.reload).toBe(true);
  expect(brand.current.look.mainColor).toBe(RED);
});

it('does not take back what someone else changed since', async () => {
  const own = { ...NONE, logo: '/logo?v=1' };
  const ours = { ...own, look: { mainColor: RED, accentColor: gold } };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand: ours });
  const brand = start(true, own);
  pick(brand, RED);
  await pass();
  // The answer about the logo shows that the color is another one now.
  const look = { mainColor: GREEN, accentColor: gold };
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: { ...NONE, look } });
  act(() => brand.current.remove('logo'));
  await act(() => brand.current.publish());
  expect(changePictureAction).toHaveBeenCalledOnce();
  expect(brand.current.saving?.kind).toBe('saved');
  await act(async () => brand.current.undoSaved());
  expect(brand.current.look.mainColor).toBe(GREEN);
  expect(sent()).toEqual([RED]);
  expect(brand.current.saving).toBeNull();
});

it('leaves colors that a website suggested for Publish', async () => {
  const brand = start();
  act(() => brand.current.suggestLook({ mainColor: RED }, []));
  await pass();
  expect(sent()).toEqual([]);
  expect([brand.current.toPublish, brand.current.shownLook]).toEqual([['look'], null]);
  await act(() => brand.current.publish());
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith({ mainColor: RED }, gold);
});

it('saves nothing by itself in setup', async () => {
  const brand = start(false);
  pick(brand, RED);
  await pass(60_000);
  expect(sent()).toEqual([]);
  expect([brand.current.saving, brand.current.toPublish]).toEqual([null, ['look']]);
});
