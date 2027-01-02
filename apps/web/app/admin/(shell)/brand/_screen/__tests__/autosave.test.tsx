import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BrandView } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLookAction, changePictureAction, changeThemeAction } from '../actions';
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
  expect(brand.current.whyNotSaved.look?.text).toBe('Not saved.');
  expect(brand.current.look.mainColor).toBe(RED);
  await pass(60_000);
  expect(sent()).toEqual([RED]);
  await act(() => brand.current.saveAgain('look'));
  expect(sent()).toEqual([RED, RED]);
  expect(brand.current.saving?.kind).toBe('saved');
});

it('says what was seen before with every save, so nobody is overwritten', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'brand_changed' });
  pick(brand, RED);
  await pass();
  expect(changeLookAction).toHaveBeenCalledWith({ mainColor: RED }, gold, [STANDARD_LOOK]);
  expect(brand.current.whyNotSaved.look?.reload).toBe(true);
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

it('keeps independent failures until Publish confirms the colors, leaving the theme unsaved', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'failed' });
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
  pick(brand, RED);
  act(() => brand.current.setTheme('paper'));
  await pass();
  const failures = brand.current.whyNotSaved;
  expect(failures.look).toBeDefined();
  expect(failures.theme).toBeDefined();
  act(() => brand.current.suggestLook({ accentColor: GREEN }, []));
  await act(() => brand.current.publish());
  expect(brand.current.whyNotSaved).toEqual(failures);

  const pair = { mainColor: RED, accentColor: GREEN };
  vi.mocked(changeLookAction).mockResolvedValueOnce({
    kind: 'done',
    brand: { ...NONE, look: pair },
  });
  await act(() => brand.current.publish());
  expect(brand.current.whyNotSaved.look).toBeUndefined();
  expect(brand.current.whyNotSaved.theme).toEqual(failures.theme);
  expect(brand.current.theme).toBe('paper');
});

it('guards a mixed Publish with the main color saved while it waited', async () => {
  const brand = start();
  const answer = later();
  pick(brand, RED);
  await pass();
  act(() => brand.current.suggestLook({ accentColor: GREEN }, []));
  const pair = { mainColor: RED, accentColor: GREEN };
  vi.mocked(changeLookAction).mockResolvedValueOnce({
    kind: 'done',
    brand: { ...NONE, look: pair },
  });
  let publishing: Promise<boolean>;
  act(() => {
    publishing = brand.current.publish();
  });
  expect(changeLookAction).toHaveBeenCalledTimes(1);
  await answer(done(RED));
  await act(() => publishing);
  expect(changeLookAction).toHaveBeenLastCalledWith(pair, undefined, [
    { mainColor: RED, accentColor: gold },
  ]);
  expect(brand.current.toPublish).toEqual([]);
});

it('keeps a picker edit made during Publish and shows its own conflict', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'failed' });
  pick(brand, RED);
  await pass();
  expect(brand.current.whyNotSaved.look).toBeDefined();
  act(() => brand.current.suggestLook({ accentColor: GREEN }, []));
  const finishPublish = later();
  const pair = { mainColor: RED, accentColor: GREEN };
  let publishing: Promise<boolean>;
  act(() => {
    publishing = brand.current.publish();
  });
  expect(changeLookAction).toHaveBeenLastCalledWith(pair, undefined, [STANDARD_LOOK]);

  const newer = { ...pair, mainColor: BLUE };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'brand_changed' });
  act(() => brand.current.setLook(newer, { mainColor: BLUE }));
  await pass();
  expect(changeLookAction).toHaveBeenCalledTimes(2);

  await finishPublish({ kind: 'done', brand: { ...NONE, look: pair } });
  await act(() => publishing);
  expect(brand.current.look).toEqual(newer);
  expect(changeLookAction).toHaveBeenCalledTimes(3);
  expect(changeLookAction).toHaveBeenLastCalledWith({ mainColor: BLUE }, GREEN, [pair]);
  expect(brand.current.whyNotSaved.look?.reload).toBe(true);
  expect(brand.current.isAllLive()).toBe(false);
});

it('saves nothing by itself in setup', async () => {
  const brand = start(false);
  pick(brand, RED);
  await pass(60_000);
  expect(sent()).toEqual([]);
  expect([brand.current.saving, brand.current.toPublish]).toEqual([null, ['look']]);
  act(() => brand.current.suggestLook({ accentColor: GREEN }, []));
  await act(() => brand.current.publish());
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith({ mainColor: RED, accentColor: GREEN });
});

const suggest = (brand: Brand, mainColor: string) =>
  act(() => brand.current.suggestLook({ mainColor }, []));
/** One visit to the picker, with a pause in it, which Escape ends. */
const canceled = async (brand: Brand, meanwhile?: () => void) => {
  let escape: ReturnType<typeof brand.current.keepColors> | undefined;
  act(() => {
    escape = brand.current.keepColors();
  });
  drag(brand, RED);
  await pass();
  meanwhile?.();
  act(() => escape?.());
  await pass();
};
const MAIN = STANDARD_LOOK.mainColor;

it('takes a canceled color back from live while a website color waits for Publish', async () => {
  const brand = start();
  suggest(brand, BLUE);
  await canceled(brand);
  expect(sent()).toEqual([RED, MAIN]);
  expect([brand.current.look.mainColor, brand.current.toPublish]).toEqual([BLUE, ['look']]);
});

it('takes it back too when the website answers while the picker is open', async () => {
  const brand = start();
  await canceled(brand, () => {
    act(() => brand.current.suggestLook({ accentColor: GREEN }, []));
  });
  expect(sent()).toEqual([RED, MAIN]);
  expect(brand.current.look).toEqual({ mainColor: MAIN, accentColor: GREEN });
  expect(brand.current.toPublish).toEqual(['look']);
});

it('goes back to the published website color, which is no suggestion any more', async () => {
  const brand = start();
  suggest(brand, BLUE);
  await act(() => brand.current.publish());
  await canceled(brand);
  expect(sent()).toEqual([BLUE, RED, BLUE]);
  expect([brand.current.look.mainColor, brand.current.toPublish]).toEqual([BLUE, []]);
});

/** The answer to another change shows that someone else made the main color green. */
const theirs = (own: Partial<BrandView> = {}): BrandResult => ({
  kind: 'done',
  brand: { ...NONE, ...own, look: { mainColor: GREEN, accentColor: gold } },
});
const lastSeen = () => vi.mocked(changeLookAction).mock.lastCall?.[2];

it('does not take their color for seen when it comes with the answer about the theme', async () => {
  const brand = start();
  vi.mocked(changeThemeAction).mockResolvedValue(theirs({ theme: 'paper' }));
  act(() => brand.current.setTheme('paper'));
  pick(brand, RED);
  await pass();
  expect([sent(), lastSeen()]).toEqual([[RED], [STANDARD_LOOK]]);
});

it('does not take it for seen when it comes between a failure and Try again', async () => {
  const brand = start(true, { ...NONE, logo: '/logo?v=1' });
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'brand_changed' });
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'failed' });
  pick(brand, RED);
  await pass();
  vi.mocked(changePictureAction).mockResolvedValue(theirs());
  act(() => brand.current.remove('logo'));
  await act(() => brand.current.publish());
  await act(() => brand.current.saveAgain('look'));
  expect([sent(), lastSeen()]).toEqual([[RED, RED], [STANDARD_LOOK]]);
  expect(brand.current.whyNotSaved.look?.reload).toBe(true);
  // Leaving tries once more, is refused again, and so asks.
  let allSaved = true;
  await act(async () => {
    allSaved = await brand.current.saveNow();
  });
  expect([allSaved, lastSeen()]).toEqual([false, [STANDARD_LOOK]]);
});

it('leaves their main color alone when Escape puts back only the second', async () => {
  const brand = start();
  let escape: ReturnType<typeof brand.current.keepColors> | undefined;
  act(() => {
    escape = brand.current.keepColors();
  });
  vi.mocked(changeLookAction).mockResolvedValueOnce({
    kind: 'done',
    brand: { ...NONE, look: { mainColor: GREEN, accentColor: BLUE } },
  });
  act(() => brand.current.setLook({ ...STANDARD_LOOK, accentColor: BLUE }, { accentColor: BLUE }));
  await pass();
  vi.mocked(changeLookAction).mockResolvedValueOnce(theirs());
  act(() => escape?.());
  await pass();
  expect(vi.mocked(changeLookAction).mock.lastCall?.[0]).toEqual({ accentColor: gold });
  expect(brand.current.look.mainColor).toBe(GREEN);
});

it('may save over their color once the page has shown it', async () => {
  const brand = start();
  vi.mocked(changeThemeAction).mockResolvedValue(theirs({ theme: 'paper' }));
  act(() => brand.current.setTheme('paper'));
  await pass();
  expect(brand.current.look.mainColor).toBe(GREEN);
  pick(brand, RED);
  await pass();
  expect(lastSeen()).toEqual([{ mainColor: GREEN, accentColor: gold }]);
});

it('says Saved only once no other save waits for its turn', async () => {
  const brand = start();
  const [first, second] = [later(), later()];
  pick(brand, RED);
  await pass();
  pick(brand, BLUE);
  await pass();
  await first(done(RED));
  expect(brand.current.saving?.kind).toBe('saving');
  await second(done(BLUE));
  expect(brand.current.saving?.kind).toBe('saved');
});

it('says why beside what failed, and still saves the other', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'failed' });
  vi.mocked(changeThemeAction).mockResolvedValue({
    kind: 'done',
    brand: { ...NONE, theme: 'paper' },
  });
  pick(brand, RED);
  act(() => brand.current.setTheme('paper'));
  await pass();
  expect(brand.current.saving).toEqual({ of: 'theme', kind: 'saved' });
  expect(brand.current.whyNotSaved.look?.text).toBe('Not saved.');
  expect(brand.current.whyNotSaved.theme).toBeUndefined();
  await act(async () => brand.current.undoSaved());
  expect(brand.current.look.mainColor).toBe(RED);
});

it('knows its own color after an answer that never came', async () => {
  const brand = start();
  vi.mocked(changeLookAction).mockRejectedValueOnce(new Error('offline'));
  pick(brand, RED);
  await pass();
  pick(brand, BLUE);
  await pass();
  const lost = { mainColor: RED };
  expect(changeLookAction).toHaveBeenLastCalledWith({ mainColor: BLUE }, gold, [
    STANDARD_LOOK,
    lost,
  ]);
  pick(brand, GREEN);
  await pass();
  expect(vi.mocked(changeLookAction).mock.lastCall?.[2]).toEqual([
    { mainColor: BLUE, accentColor: gold },
  ]);
});

it('saves no website color by itself when a second website is tried', async () => {
  const brand = start();
  suggest(brand, BLUE);
  await pass();
  suggest(brand, GREEN);
  await act(() => brand.current.saveNow());
  expect(sent()).toEqual([]);
  expect(brand.current.toPublish).toEqual(['look']);
});
