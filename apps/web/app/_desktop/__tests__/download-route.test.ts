// @vitest-environment node
import { downloadAddress } from '@open-lms/contracts/desktop';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { loadBrand, type BrandView } from '../../_api/brand';
import { loadMe } from '../../_api/me';
import { readMyLms } from '../../_api/my-lms';
import { GET } from '../../learner-api/desktop/[platform]/route';
import { release } from '../release';

vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../release', () => ({ release: vi.fn() }));

const sha256 = createHash('sha256').update('demo').digest('hex');
const file = (name: string) => ({ name, bytes: 4, sha256 });
const files = {
  base: 'https://mirror.example.org/files/',
  version: '1.0.0',
  windows: file('Setup.exe'),
  apple: file('Apple.dmg'),
  intel: file('Intel.dmg'),
};
const id = personWith().organisationId;
const brand: BrandView = {
  name: 'Example School',
  desktopApp: true,
  logo: null,
  icon: null,
  signIn: null,
  background: null,
  adminHome: null,
  look: null,
  theme: null,
};
const mirror = vi.fn<typeof fetch>();
let person = 0;

function get(platform = 'windows', company = id, signal?: AbortSignal) {
  const url = 'https://wrong.example.org/learner-api/desktop/' + platform + '?company=' + company;
  const request = new Request(url, {
    signal,
    headers: { 'x-forwarded-host': 'wrong.example.org' },
  });
  return GET(request, { params: Promise.resolve({ platform }) });
}

function current(slug: string | null) {
  const item = {
    slug,
    id,
    open: true,
    name: 'Example School',
    roles: [],
    unitRoles: [],
    logo: null,
  };
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items: [item], canCreate: false } });
}

beforeEach(() => {
  vi.stubEnv('LMS_WEB_URL', 'learn.example.org');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: { ...personWith(), id: String(++person) },
  });
  vi.mocked(loadBrand).mockResolvedValue(brand);
  vi.mocked(release).mockReturnValue(files);
  current('my-school');
  vi.stubGlobal(
    'fetch',
    mirror.mockImplementation(async () => new Response('demo')),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function filename(response: Response) {
  const header = response.headers.get('Content-Disposition');
  return /^attachment; filename="([^"]+)"$/.exec(header ?? '')?.[1] ?? '';
}

it.each(['windows', 'apple', 'intel'] as const)(
  'streams only the verified %s file',
  async (platform) => {
    const response = await get(platform, id + '&url=https://wrong.example.org');
    expect(mirror).toHaveBeenCalledWith(
      files.base + files[platform].name,
      expect.objectContaining({
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
      }),
    );
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-length': '4',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
    expect(filename(response)).toMatch(/^Example-School-lms1[.]/);
    expect(downloadAddress(filename(response), platform === 'windows' ? 'exe' : 'dmg')).toBe(
      'https://learn.example.org/my-school',
    );
    expect(await response.text()).toBe('demo');
  },
);

it('uses the root for settings admins even with learner access off', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('admin') });
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, desktopApp: undefined });
  expect(downloadAddress(filename(await get()), 'exe')).toBe('https://learn.example.org/');
  expect(readMyLms).not.toHaveBeenCalled();
});

it('looks up the current name and address again and never guesses a missing path', async () => {
  expect(filename(await get())).toMatch(/^Example-School-/);
  current('new-school');
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, name: 'New School' });
  const updated = filename(await get());
  expect(updated).toMatch(/^New-School-/);
  expect(downloadAddress(updated, 'exe')).toBe('https://learn.example.org/new-school');
  current(null);
  expect(filename(await get())).toBe('Setup.exe');
});

it('keeps the release name when the valid home is too long for a filename', async () => {
  vi.stubEnv('LMS_WEB_URL', ('a'.repeat(50) + '.').repeat(3) + 'example.org');
  expect(filename(await get('intel'))).toBe('Intel.dmg');
});

it('keeps header delimiters out of the name', async () => {
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, name: 'A";\r\nX-Bad: yes' });
  const response = await get();
  expect(response.headers.has('X-Bad')).toBe(false);
  expect(filename(response)).toMatch(/^A-X-Bad-yes-lms1[.]/);
});

it('refuses signed-out, stale and disabled requests before the mirror', async () => {
  vi.mocked(loadMe)
    .mockResolvedValueOnce({ kind: 'signed_out' })
    .mockResolvedValueOnce({ kind: 'company_changed' });
  expect((await get()).status).toBe(403);
  expect((await get()).status).toBe(403);
  expect((await get('windows', 'another')).status).toBe(403);
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, desktopApp: undefined });
  expect((await get()).status).toBe(403);
  expect(mirror).not.toHaveBeenCalled();
});

it('does not fetch unknown platforms or unverified releases', async () => {
  expect((await get('base')).status).toBe(404);
  vi.mocked(release).mockReturnValue(null);
  expect((await get()).status).toBe(404);
  expect(mirror).not.toHaveBeenCalled();
});

it('counts attempts across platforms per person', async () => {
  for (const platform of ['apple', 'intel', 'windows']) {
    expect(await (await get(platform)).text()).toBe('demo');
  }
  expect((await get()).status).toBe(429);
  expect(mirror).toHaveBeenCalledTimes(3);
});

it.each([
  new Response('bad', { headers: { 'content-length': '3' } }),
  new Response('bad', { status: 500 }),
  Response.redirect('https://other.example.org/file'),
])('refuses a bad mirror response', async (upstream) => {
  mirror.mockResolvedValueOnce(upstream);
  const response = await get();
  expect(response.status).toBe(502);
  expect(await response.text()).toBe('');
  expect(mirror).toHaveBeenCalledTimes(1);
  expect(mirror.mock.calls[0]?.[1]?.redirect).toBe('error');
});

it('does not leak a fetch failure', async () => {
  mirror.mockRejectedValueOnce(new Error('private detail'));
  expect((await get()).status).toBe(502);
});

it('allows one hour per transfer as documented', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  await (await get()).text();
  expect(timeout).toHaveBeenCalledWith(60 * 60_000);
  const guide = readFileSync(join(__dirname, '../../../../../docs/desktop-downloads.md'), 'utf8');
  expect(guide).toMatch(/transfer has one hour/i);
});

it.each(['mo', 'me'])('checks the last chunk %s', async (end) => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.from('de'));
      controller.enqueue(Buffer.from(end));
      controller.close();
    },
  });
  mirror.mockResolvedValueOnce(new Response(body));
  const reader = (await get()).body!.getReader();
  expect((await reader.read()).value).toEqual(Buffer.from('de'));
  if (end === 'mo') {
    expect((await reader.read()).value).toEqual(Buffer.from(end));
    expect((await reader.read()).done).toBe(true);
  } else {
    await expect(reader.read()).rejects.toThrow();
  }
});

it('logs one verification error per release and file', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(release).mockReturnValue({ ...files, version: '2.0.0' });
  for (const platform of ['windows', 'windows', 'apple']) {
    mirror.mockResolvedValueOnce(new Response('test'));
    await expect((await get(platform)).text()).rejects.toThrow();
  }
  expect(log.mock.calls).toEqual([
    ['Desktop file verification failed', '2.0.0', 'Setup.exe'],
    ['Desktop file verification failed', '2.0.0', 'Apple.dmg'],
  ]);
});

it.each(['abc', 'abcde'])('checks the streamed length', async (body) => {
  mirror.mockResolvedValueOnce(new Response(body, { headers: { 'content-length': '4' } }));
  await expect((await get()).text()).rejects.toThrow();
});

it('streams before EOF and stops the mirror when the visitor disconnects', async () => {
  const cancel = vi.fn();
  const abort = new AbortController();
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array([1, 2]));
    },
    cancel,
  });
  mirror.mockResolvedValueOnce(new Response(body));
  const response = await get('windows', id, abort.signal);
  const reader = response.body!.getReader();
  expect((await reader.read()).value).toEqual(new Uint8Array([1, 2]));
  abort.abort();
  expect(mirror.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await expect(reader.read()).rejects.toThrow();
  expect(cancel).toHaveBeenCalled();
});
