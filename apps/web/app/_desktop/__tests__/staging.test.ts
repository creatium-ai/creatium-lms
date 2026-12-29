// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import { downloadTest, testApp } from '../staging';
import { release } from '../release';
import { downloadName } from '@open-lms/contracts/desktop';
import { personWith, signedInAs } from '../../../test/me';
import { loadMe } from '../../_api/me';
import { GET } from '../../admin/(shell)/settings/general/desktop/test/route';

vi.mock('../../_api/brand', () => ({ loadBrand: async () => ({ name: 'Example School' }) }));
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));

vi.mock('../release', () => ({ release: vi.fn() }));
const fixture = vi.hoisted(() => ({ isFile: () => true, size: 4 }));
const opened = vi.hoisted(() => vi.fn(async () => fixture));
vi.mock('node:fs/promises', () => ({
  lstat: async () => fixture,
  open: async () => ({
    stat: opened,
    close: vi.fn(),
    createReadStream: () => Readable.from([Buffer.from('demo')]),
  }),
}));

function enable() {
  vi.stubEnv('LMS_WEB_URL', 'https://staging.example.org');
  vi.stubEnv('LMS_DEPLOYMENT_TIER', 'staging');
  vi.stubEnv('DESKTOP_TEST_ORIGIN', 'https://staging.example.org');
  vi.stubEnv('DESKTOP_TEST_ENABLED', 'true');

  vi.stubEnv('DESKTOP_TEST_FILE', '/srv/lms/private/sample.exe');
  vi.stubEnv('DESKTOP_TEST_VERSION', '0.1.0');
  vi.stubEnv('DESKTOP_TEST_NAME', 'Sample');
}
afterEach(() => {
  fixture.size = 4;
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it.each([
  ['DESKTOP_TEST_ENABLED', ''],
  ['DESKTOP_TEST_ORIGIN', ''],
  ['DESKTOP_TEST_ORIGIN', 'https://another.example.org'],
  ['DESKTOP_TEST_ORIGIN', 'https://staging.example.org/path'],
  ['LMS_WEB_URL', 'https://user@staging.example.org'],
  ['LMS_DEPLOYMENT_TIER', 'production'],
  ['LMS_WEB_URL', 'https://learn.example.org'],
  ['LMS_WEB_URL', 'https://staging.example.org.other.example'],
  ['DESKTOP_TEST_FILE', 'sample.exe'],
  ['DESKTOP_TEST_VERSION', 'broken'],
])('hides the preview and blocks direct reads if %s is not set for staging', async (key, value) => {
  enable();
  vi.stubEnv(key, value);
  expect(await testApp()).toBeNull();
  expect((await downloadTest(null, null, null)).status).toBe(404);
});

function request(method = 'GET', headers?: HeadersInit, build?: string) {
  const url = new URL('https://staging.example.org/admin/settings/general/desktop/test');
  url.searchParams.set('company', personWith().organisationId);
  if (build) {
    url.searchParams.set('build', build);
  }
  return new Request(url, { method, headers });
}

it('refuses HEAD without spending any of the three downloads', async () => {
  enable();
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith('admin'), id: 'head' } });
  const head = await GET(request('HEAD'));
  expect(head.status).toBe(403);
  expect(head.headers.get('Cache-Control')).toContain('no-store');
  expect(await head.text()).toBe('');
  const build = (await testApp())!.build;
  for (let count = 0; count < 3; count++) {
    expect(await (await GET(request('GET', {}, build))).text()).toBe('demo');
  }
  expect((await GET(request())).status).toBe(429);
});

it.each([{ kind: 'signed_out' } as const, signedInAs('author')])(
  'checks settings access for $kind',
  async (session) => {
    enable();
    vi.mocked(loadMe).mockResolvedValueOnce(session);
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(await response.text()).toBe('');
  },
);

it('offers sign-in to a signed-out admin only on same-origin pages', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  const accept = 'text/html';
  const response = await GET(request('GET', { accept }));
  expect(response.status).toBe(403);
  const page = await response.text();
  expect(page).toContain('Sign in again to download the app.');
  expect(page).toContain('href="/auth/sign-in?returnTo=%2Fadmin%2Fsettings%2Fgeneral%2Fdesktop"');
  const other = await GET(request('GET', { accept, 'sec-fetch-site': 'cross-site' }));
  expect(await other.text()).toBe('');
});

it.each(['missing', 'version', 'replacement', 'during open'])(
  'rejects a stale test build (%s) without sending an attachment',
  async (change) => {
    enable();
    vi.stubEnv('COMPANY_ADDRESSES', 'false');
    const me = { ...personWith('admin'), id: change };
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
    const build = change === 'missing' ? undefined : (await testApp())!.build;
    if (change === 'version') {
      vi.stubEnv('DESKTOP_TEST_VERSION', '0.0.9');
    } else if (change === 'replacement') {
      fixture.size++;
    } else if (change === 'during open') {
      opened.mockResolvedValue({ ...fixture, size: fixture.size + 1 });
    }
    const response = await GET(request('GET', { accept: 'text/html' }, build));
    expect(response.status).toBe(409);
    expect(response.headers.has('content-disposition')).toBe(false);
    const page = await response.text();
    expect(page).toContain('This download has changed. Open the page again.');
    expect(page).toContain('href="/admin/settings/general/desktop"');
    const plain = await GET(request('GET', {}, build));
    expect(plain.status).toBe(409);
    expect(await plain.text()).toBe('');
  },
);

it('prefers the signed release and hides the unsigned file', async () => {
  enable();
  vi.mocked(release).mockReturnValue({} as NonNullable<ReturnType<typeof release>>);
  expect(await testApp()).toBeNull();
  expect((await downloadTest(null, null, null)).status).toBe(404);
});

it('keeps the server path private and serves the administrator file as an attachment', async () => {
  enable();
  const app = await testApp();
  expect(app).toEqual({
    test: true,
    name: 'Sample',
    version: '0.1.0',
    bytes: 4,
    build: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  vi.mocked(loadMe).mockResolvedValueOnce(signedInAs('admin'));
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  const response = await GET(request('GET', {}, app!.build));
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  const name = downloadName('Example School', 'https://staging.example.org/', 'exe');
  expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="' + name + '"');
  expect(await response.text()).toBe('demo');
});

it('asks the same as the signed download before checking access or counting a try', async () => {
  enable();
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith('admin'), id: 'site' } });
  for (const site of ['cross-site', 'same-site', 'none']) {
    expect((await GET(request('GET', { 'sec-fetch-site': site }))).status).toBe(403);
  }
  expect((await GET(request('GET', { origin: 'https://other.example.org' }))).status).toBe(403);
  expect(loadMe).not.toHaveBeenCalled();
  const build = (await testApp())!.build;
  const browser = () =>
    GET(request('GET', { 'sec-fetch-site': 'same-origin', accept: 'text/html' }, build));
  for (let count = 0; count < 3; count++) {
    expect(await (await browser()).text()).toBe('demo');
  }
  const fourth = await browser();
  expect(fourth.status).toBe(429);
  expect(await fourth.text()).toContain('href="/admin/settings/general/desktop"');
});

it('offers a way back when a test file is no longer available', async () => {
  enable();
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  vi.stubEnv('DESKTOP_TEST_FILE', '');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith('admin'), id: 'lost' } });
  const browser = await GET(request('GET', { accept: 'text/html' }));
  expect(browser.status).toBe(404);
  expect(await browser.text()).toContain('href="/admin/settings/general/desktop"');
  expect(await (await GET(request())).text()).toBe('');
});
