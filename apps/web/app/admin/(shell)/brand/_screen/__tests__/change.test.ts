// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { removePicture, saveLook, savePicture, saveTheme } from '../../../../../_api/brand';
import { changeLook, changePicture, changeTheme } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/brand', async (load) => ({
  ...(await load<object>()),
  removePicture: vi.fn(),
  saveLook: vi.fn(),
  savePicture: vi.fn(),
  saveTheme: vi.fn(),
}));

const BODY = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const LOOK = {
  mainColor: '#7A1F2B',
  accentColor: '#C2410C',
} as const;
const VERSION = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const NONE = { name: null, look: null, theme: null, ...PICTURELESS };

beforeEach(() => vi.resetAllMocks());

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
