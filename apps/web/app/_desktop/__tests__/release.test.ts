import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { loadBrand } from '../../_api/brand';
import { desktopVisible } from '../access';
import { release } from '../release';

vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
const file = (name: string) => ({ name, sha256: 'a'.repeat(64), bytes: 120000000 });
const data = {
  version: '1.2.3',
  windows: file('Setup.exe'),
  apple: file('Apple.dmg'),
  intel: file('Intel.dmg'),
};

function configure(value: unknown = data) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const json = Buffer.from(JSON.stringify(value));
  const envelope = {
    payload: json.toString('base64'),
    signature: sign(null, json, privateKey).toString('base64'),
  };
  vi.stubEnv('DESKTOP_DOWNLOADS_URL', 'https://learn.example.org/downloads');
  vi.stubEnv(
    'DESKTOP_PUBLIC_KEY',
    publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  );
  vi.stubEnv('DESKTOP_RELEASE', JSON.stringify(envelope));
  return envelope;
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('requires trusted release metadata before asking about visibility', async () => {
  vi.stubEnv('DESKTOP_RELEASE', '');
  expect(await desktopVisible()).toBe(false);
  expect(loadBrand).not.toHaveBeenCalled();
  const original = configure();
  expect(release()).toMatchObject({ ...data, base: 'https://learn.example.org/downloads/' });
  vi.stubEnv(
    'DESKTOP_RELEASE',
    JSON.stringify({
      ...original,
      payload: Buffer.from(JSON.stringify({ ...data, version: '2.0.0' })).toString('base64'),
    }),
  );
  expect(release()).toBeNull();
  configure();
  vi.stubEnv('DESKTOP_RELEASE', JSON.stringify(original));
  expect(release()).toBeNull();
});

it('rejects incomplete sets, untrusted URLs and unsafe paths', () => {
  for (const invalid of [
    { ...data, apple: data.intel },
    { ...data, windows: file('../setup.exe') },
    { ...data, version: '0.1.0-test' },
    {},
  ]) {
    configure(invalid);
    expect(release()).toBeNull();
  }
  configure();
  for (const url of [
    'off',
    'http://example.org',
    'https://user@example.org',
    'https://example.org/#x',
  ]) {
    vi.stubEnv('DESKTOP_DOWNLOADS_URL', url);
    expect(release()).toBeNull();
  }
});

it('needs the current organization to opt in', async () => {
  configure();
  const brand = {
    name: null,
    logo: null,
    icon: null,
    theme: null,
    background: null,
    signIn: null,
    adminHome: null,
    look: null,
  };
  vi.mocked(loadBrand).mockResolvedValue(brand);
  expect(await desktopVisible()).toBe(false);
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, desktopApp: true });
  expect(await desktopVisible()).toBe(true);
});
