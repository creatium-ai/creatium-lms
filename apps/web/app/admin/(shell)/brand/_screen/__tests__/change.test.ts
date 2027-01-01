// @vitest-environment node
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { request, resetRequest } from '../../../../../../test/next-headers';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import {
  readBrandToEdit,
  removePicture,
  saveLook,
  savePicture,
  saveTheme,
} from '../../../../../_api/brand';
import { changeLook, changePicture, changeTheme } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);
vi.mock('../../../../../_api/brand', async (load) => ({
  ...(await load<object>()),
  readBrandToEdit: vi.fn(),
  removePicture: vi.fn(),
  saveLook: vi.fn(),
  savePicture: vi.fn(),
  saveTheme: vi.fn(),
}));

const INVALID = { ok: false as const, kind: 'invalid' as const, paths: [] };
const BODY = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const LOOK = {
  mainColor: '#7A1F2B',
  accentColor: '#C2410C',
} as const;
const VERSION = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const NONE = { name: null, look: null, theme: null, ...PICTURELESS };

beforeEach(() => {
  vi.resetAllMocks();
  resetRequest();
});

describe('changing the brand', () => {
  it.each([
    ['logo', 'logo'],
    ['icon', 'icon'],
    ['background', 'background'],
    ['signIn', 'sign-in'],
    ['adminHome', 'admin-home'],
  ] as const)('saves the %s, gives its new address and redraws every page', async (kind, end) => {
    const data = { ...NONE, [kind]: { version: VERSION } };
    vi.mocked(savePicture).mockResolvedValue({ ok: true, data });
    const brand = {
      ...NONE,
      [kind]: `/learner-api/me/${end}?v=${VERSION}`,
      ...(kind === 'icon' && { iconVersion: VERSION }),
    };
    const version = kind === 'icon' ? 'none' : undefined;
    expect(await changePicture(kind, BODY, version)).toEqual({ kind: 'done', brand });
    expect(savePicture).toHaveBeenCalledWith(kind, BODY, undefined, version);
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('gives the new picture an address that names the LMS of the page', async () => {
    const lms = '9b2f6c1e-1d7a-4a39-8a44-6f6f3a2b7c22';
    request.headers[COMPANY_HEADERS.page] = lms;
    const data = { ...NONE, logo: { version: VERSION } };
    vi.mocked(savePicture).mockResolvedValue({ ok: true, data });
    const logo = `/learner-api/me/logo?v=${VERSION}&lms=${lms}`;
    expect(await changePicture('logo', BODY)).toMatchObject({ kind: 'done', brand: { logo } });
  });

  it('asks an older editor to reload when it sends no icon version', async () => {
    expect(await changePicture('icon', BODY)).toEqual({ kind: 'icon_changed' });
    expect(await changePicture('icon', null)).toEqual({ kind: 'icon_changed' });
    expect(savePicture).not.toHaveBeenCalled();
    expect(removePicture).not.toHaveBeenCalled();
  });

  it('sends the icon version on replacement and reset and reports a stale edit', async () => {
    vi.mocked(savePicture).mockResolvedValue({ ok: false, kind: 'conflict' });
    vi.mocked(removePicture).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await changePicture('icon', BODY, VERSION)).toEqual({ kind: 'icon_changed' });
    expect(savePicture).toHaveBeenCalledWith('icon', BODY, undefined, VERSION);
    expect(await changePicture('icon', null, VERSION)).toEqual({ kind: 'icon_changed' });
    expect(removePicture).toHaveBeenCalledWith('icon', undefined, VERSION);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('takes a picture away', async () => {
    vi.mocked(removePicture).mockResolvedValue({ ok: true, data: NONE });
    expect(await changePicture('logo', null)).toEqual({ kind: 'done', brand: NONE });
    expect(removePicture).toHaveBeenCalledWith('logo', undefined, undefined);
  });

  it('forwards just the submitted color and returns the complete look', async () => {
    vi.mocked(saveLook).mockResolvedValue({ ok: true, data: { ...NONE, look: LOOK } });
    const change = { accentColor: LOOK.accentColor };
    expect(await changeLook(change)).toEqual({ kind: 'done', brand: { ...NONE, look: LOOK } });
    expect(saveLook).toHaveBeenCalledExactlyOnceWith(change);
  });

  it.each([
    [{ mainColor: '#123456' }, LOOK.accentColor, LOOK],
    [{ accentColor: '#654321' }, LOOK.mainColor, LOOK],
    [{ mainColor: LOOK.mainColor }, STANDARD_LOOK.accentColor, null],
  ] as const)(
    'retries %o once with the unchanged color on an older API',
    async (change, other, look) => {
      const pair = { ...(look ?? STANDARD_LOOK), ...change };
      vi.mocked(saveLook)
        .mockResolvedValueOnce(INVALID)
        .mockResolvedValueOnce({ ok: true, data: { ...NONE, look: pair } });
      vi.mocked(readBrandToEdit).mockResolvedValue({ ok: true, data: { ...NONE, look } });
      expect(await changeLook(change, other)).toEqual({
        kind: 'done',
        brand: { ...NONE, look: pair },
      });
      expect(vi.mocked(saveLook).mock.calls).toEqual([[change], [pair]]);
    },
  );

  it('keeps the original error when the other color changed or cannot be checked', async () => {
    vi.mocked(saveLook).mockResolvedValue(INVALID);
    vi.mocked(readBrandToEdit)
      .mockResolvedValueOnce({ ok: true, data: { ...NONE, look: LOOK } })
      .mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    const change = { mainColor: '#123456' };
    for (const other of [STANDARD_LOOK.accentColor, LOOK.accentColor]) {
      expect(await changeLook(change, other)).toEqual({ kind: 'invalid' });
    }
    expect(vi.mocked(saveLook).mock.calls).toEqual([[change], [change]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('does not retry a pair, an unverified change or a different failure', async () => {
    vi.mocked(saveLook)
      .mockResolvedValueOnce(INVALID)
      .mockResolvedValueOnce(INVALID)
      .mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    const change = { accentColor: '#123456' };
    expect(await changeLook(LOOK, LOOK.mainColor)).toEqual({ kind: 'invalid' });
    expect(await changeLook(change)).toEqual({ kind: 'invalid' });
    expect(await changeLook(change, LOOK.mainColor)).toEqual({ kind: 'refused' });
    expect(readBrandToEdit).not.toHaveBeenCalled();
  });

  it('saves the colors', async () => {
    vi.mocked(saveLook).mockResolvedValue({ ok: true, data: { ...NONE, look: LOOK } });
    expect(await changeLook(LOOK)).toEqual({ kind: 'done', brand: { ...NONE, look: LOOK } });
  });

  it.each(['studio', null] as const)('saves the learner theme %s', async (theme) => {
    vi.mocked(saveTheme).mockResolvedValue({ ok: true, data: { ...NONE, theme } });
    expect(await changeTheme(theme)).toEqual({ kind: 'done', brand: { ...NONE, theme } });
    expect(saveTheme).toHaveBeenCalledWith({ theme });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  describe('that saves itself', () => {
    const SEEN = { mainColor: '#1F3A68', accentColor: '#E07A3F' };
    const reads = (brand: object) =>
      vi.mocked(readBrandToEdit).mockResolvedValue({ ok: true, data: { ...NONE, ...brand } });

    it('saves colors that nobody changed since, whatever happened to the other one', async () => {
      reads({ look: { ...SEEN, accentColor: '#111111' } });
      const look = { mainColor: LOOK.mainColor, accentColor: '#111111' };
      vi.mocked(saveLook).mockResolvedValue({ ok: true, data: { ...NONE, look } });
      const result = await changeLook({ mainColor: LOOK.mainColor }, undefined, [SEEN]);
      expect(result).toMatchObject({ kind: 'done', brand: { look } });
      expect(saveLook).toHaveBeenCalledExactlyOnceWith({ mainColor: LOOK.mainColor }, undefined, {
        ...SEEN,
        accentColor: '#111111',
      });
    });

    it.each([null, 'atlas'] as const)(
      'stops if the theme changes after reading %s',
      async (theme) => {
        reads({ theme });
        vi.mocked(saveTheme).mockResolvedValue({ ok: false, kind: 'conflict' });
        expect(await changeTheme('studio', ['paper', theme])).toEqual({ kind: 'brand_changed' });
        expect(saveTheme).toHaveBeenCalledExactlyOnceWith({ theme: 'studio' }, undefined, theme);
        expect(revalidatePath).not.toHaveBeenCalled();
      },
    );

    it('stops on a conflict after the read without trying to send both colors', async () => {
      reads({ look: SEEN });
      vi.mocked(saveLook).mockResolvedValue({ ok: false, kind: 'conflict' });
      const accent = { accentColor: LOOK.accentColor };
      expect(await changeLook(accent, SEEN.mainColor, [SEEN])).toEqual({ kind: 'brand_changed' });
      expect(saveLook).toHaveBeenCalledExactlyOnceWith(accent, undefined, SEEN);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('checks the edited color again before retrying a pair on an older API', async () => {
      reads({ look: { ...SEEN, mainColor: '#AABBCC' } });
      vi.mocked(readBrandToEdit).mockResolvedValueOnce({ ok: true, data: { ...NONE, look: SEEN } });
      vi.mocked(saveLook).mockResolvedValue(INVALID);
      const main = { mainColor: LOOK.mainColor };
      expect(await changeLook(main, SEEN.accentColor, [SEEN])).toEqual({ kind: 'brand_changed' });
      expect(saveLook).toHaveBeenCalledTimes(1);
    });

    it('accepts the requested color already saved before the older API retry', async () => {
      reads({ look: LOOK });
      vi.mocked(readBrandToEdit).mockResolvedValueOnce({ ok: true, data: { ...NONE, look: SEEN } });
      vi.mocked(saveLook).mockResolvedValue(INVALID);
      const accent = { accentColor: LOOK.accentColor };
      expect(await changeLook(accent, SEEN.mainColor, [SEEN])).toEqual({
        kind: 'done',
        brand: { ...NONE, look: LOOK },
      });
      expect(saveLook).toHaveBeenCalledExactlyOnceWith(accent, undefined, SEEN);
    });

    it('guards both colors on the older API fallback and stops on a conflict', async () => {
      reads({ look: SEEN });
      vi.mocked(saveLook)
        .mockResolvedValueOnce(INVALID)
        .mockResolvedValueOnce({ ok: false, kind: 'conflict' });
      const main = { mainColor: LOOK.mainColor };
      expect(await changeLook(main, SEEN.accentColor, [SEEN])).toEqual({ kind: 'brand_changed' });
      expect(vi.mocked(saveLook).mock.calls).toEqual([
        [main, undefined, SEEN],
        [{ ...SEEN, ...main }, undefined, SEEN],
      ]);
    });

    it('takes the standard colors for a company that has none', async () => {
      reads({});
      vi.mocked(saveLook).mockResolvedValue({ ok: true, data: { ...NONE, look: LOOK } });
      expect(await changeLook(LOOK, undefined, [STANDARD_LOOK])).toMatchObject({ kind: 'done' });
      expect(saveLook).toHaveBeenCalledExactlyOnceWith(LOOK, undefined, STANDARD_LOOK);
    });

    it('never saves over the color or theme of someone else', async () => {
      reads({ look: { ...SEEN, mainColor: '#111111' }, theme: 'studio' });
      expect(await changeLook(LOOK, undefined, [SEEN])).toEqual({ kind: 'brand_changed' });
      expect(await changeTheme('paper', ['atlas'])).toEqual({ kind: 'brand_changed' });
      expect(await changeTheme('paper', [null])).toEqual({ kind: 'brand_changed' });
      expect(saveLook).not.toHaveBeenCalled();
      expect(saveTheme).not.toHaveBeenCalled();
    });

    it('saves over what this page sent itself, where no answer came', async () => {
      reads({ look: { ...SEEN, mainColor: '#111111' }, theme: 'studio' });
      vi.mocked(saveLook).mockResolvedValue({ ok: true, data: { ...NONE, look: LOOK } });
      vi.mocked(saveTheme).mockResolvedValue({ ok: true, data: { ...NONE, theme: 'paper' } });
      const sent = { mainColor: '#111111' };
      expect(await changeLook(LOOK, undefined, [SEEN, sent])).toMatchObject({ kind: 'done' });
      expect(saveLook).toHaveBeenCalledExactlyOnceWith(LOOK, undefined, { ...SEEN, ...sent });
      expect(await changeTheme('paper', ['atlas', 'studio'])).toMatchObject({ kind: 'done' });
    });

    it('writes nothing twice when an answer was lost and it is there already', async () => {
      reads({ look: LOOK, theme: 'paper' });
      const there = { kind: 'done', brand: { look: LOOK, theme: 'paper' } };
      expect(await changeLook(LOOK, undefined, [SEEN])).toMatchObject(there);
      expect(await changeTheme('paper', ['atlas'])).toMatchObject(there);
      expect(saveLook).not.toHaveBeenCalled();
      expect(saveTheme).not.toHaveBeenCalled();
    });

    it('saves nothing while the brand cannot be read, or when what was seen is no color', async () => {
      vi.mocked(readBrandToEdit).mockResolvedValue({ ok: false, kind: 'unavailable' } as never);
      expect(await changeLook(LOOK, undefined, [SEEN])).toEqual({ kind: 'failed' });
      expect(await changeTheme('paper', ['atlas'])).toEqual({ kind: 'failed' });
      expect(await changeLook(LOOK, undefined, [{ mainColor: 'red' }])).toEqual({
        kind: 'invalid',
      });
      expect(await changeTheme('paper', ['nice'])).toEqual({ kind: 'invalid' });
      expect(saveLook).not.toHaveBeenCalled();
    });
  });

  it('sends nothing that is not a picture, a look or a theme', async () => {
    const svg = { ...BODY, contentType: 'image/svg+xml' };
    for (const result of [
      changePicture('logo', svg),
      changePicture('logo', undefined),
      changePicture('favicon', BODY),
      changeLook({}),
      changeLook({ ...LOOK, mainColor: 'red;}' }),
      changeTheme('neon'),
    ]) {
      expect(await result).toEqual({ kind: 'invalid' });
    }
    expect(savePicture).not.toHaveBeenCalled();
    expect(saveLook).not.toHaveBeenCalled();
    expect(saveTheme).not.toHaveBeenCalled();
  });

  it.each([
    [{ ok: false, kind: 'forbidden' }, 'refused'],
    [{ ok: false, kind: 'signed_out' }, 'signed_out'],
    [{ ok: false, kind: 'account', state: 'company_changed' }, 'company_changed'],
    [{ ok: false, kind: 'account', state: 'company_closed' }, 'company_closed'],
    [{ ok: false, kind: 'account', state: 'deactivated' }, 'deactivated'],
    [{ ok: false, kind: 'account', state: 'email_not_verified' }, 'signed_out'],
    [{ ok: false, kind: 'unavailable', reason: 'auth' }, 'failed'],
    [{ ok: false, kind: 'unavailable', reason: 'network' }, 'unreachable'],
  ] as const)('%o is told as %s, and nothing is redrawn', async (answer, kind) => {
    vi.mocked(saveLook).mockResolvedValue(answer as never);
    expect(await changeLook(LOOK)).toEqual({ kind });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
