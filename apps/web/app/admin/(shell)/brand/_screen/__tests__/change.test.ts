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
