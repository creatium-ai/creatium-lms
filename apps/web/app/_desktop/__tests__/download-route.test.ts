// @vitest-environment node
import { downloadAddress, downloadName } from '@open-lms/contracts/desktop';
import { expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { loadBrand } from '../../_api/brand';
import { loadMe } from '../../_api/me';
import { readMyLms } from '../../_api/my-lms';
import { release } from '../release';
import { get, current, id, files, brand, mirror } from './download-setup';

vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../release', () => ({ release: vi.fn() }));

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
      expect.objectContaining({ redirect: 'error', cache: 'no-store', credentials: 'omit' }),
    );
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-length': '4',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
    const prefix = { windows: '', apple: 'Apple-', intel: 'Intel-' }[platform];
    expect(filename(response).startsWith(prefix + 'Example-School-lms1.')).toBe(true);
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

it('keeps another company address out of the fallback filename', async () => {
  const name = downloadName('Other', 'https://learn.example.org/other', 'exe')!;
  vi.mocked(release).mockReturnValue({ ...files, windows: { ...files.windows, name } });
  current(null);
  const fallback = filename(await get());
  expect(fallback).toMatch(/\.exe$/);
  expect(downloadAddress(fallback, 'exe')).toBeNull();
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

const browser = (accept = 'text/html,application/xhtml+xml,*/*;q=0.8') =>
  get('windows', id, undefined, accept);

it('offers sign-in only for an ended session on a same-origin page', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  const response = await get('windows', id + '&from=//other.example.org', undefined, 'text/html');
  expect(response.status).toBe(403);
  const page = await response.text();
  expect(page).toContain('Sign in again to download the app.');
  expect(page).toContain('href="/auth/sign-in?returnTo=%2Fsettings%2Fdesktop"');
  const admin = await get('windows', id + '&from=admin', undefined, 'text/html');
  const login = await admin.text();
  expect(login).toContain('href="/auth/sign-in?returnTo=%2Fadmin%2Fsettings%2Fgeneral%2Fdesktop"');
  expect(await (await get()).text()).toBe('');
  const other = await get('windows', id, undefined, 'text/html', 'cross-site');
  expect(other.status).toBe(403);
  expect(await other.text()).toBe('');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'company_changed' });
  expect(await (await browser()).text()).toBe('');
  expect(mirror).not.toHaveBeenCalled();
});

it('explains disabled downloads only when the company setting is known', async () => {
  vi.mocked(loadBrand).mockResolvedValueOnce({ ...brand, isUnread: true });
  expect(await (await browser()).text()).toBe('');
  vi.mocked(loadBrand).mockResolvedValue({ ...brand, desktopApp: undefined });
  const response = await browser();
  expect(response.status).toBe(403);
  const page = await response.text();
  expect(page).toContain('This download is turned off.');
  expect(page).toContain('href="/settings"');
  expect(await (await get()).text()).toBe('');
  expect(mirror).not.toHaveBeenCalled();
});

it('sends the learner back without fetching a replacement file', async () => {
  vi.mocked(release).mockReturnValue({
    ...files,
    windows: { ...files.windows, sha256: 'b'.repeat(64) },
  });
  const response = await browser();
  expect(mirror).not.toHaveBeenCalled();
  expect(response.status).toBe(409);
  expect(response.headers.has('content-disposition')).toBe(false);
  expect(response.headers.get('content-type')).toContain('text/html');
  const page = await response.text();
  expect(page).toContain('This download has changed. Open the page again.');
  expect(page).toContain('href="/settings/desktop"');
});

it('sends an admin back to desktop settings when the release is gone', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('admin') });
  vi.mocked(release).mockReturnValue(null);
  const response = await browser();
  expect(response.status).toBe(404);
  expect(await response.text()).toContain('href="/admin/settings/general/desktop"');
});

it('says when to try again on the fourth browser request', async () => {
  for (let count = 0; count < 3; count++) {
    expect(await (await browser()).text()).toBe('demo');
  }
  const response = await browser();
  expect(response.status).toBe(429);
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
  const page = await response.text();
  expect(page).toMatch(/too many downloads/i);
  expect(page).toMatch(/try again in 10 minutes/i);
  expect(page).toContain('href="/settings/desktop"');
  expect(mirror).toHaveBeenCalledTimes(3);
  expect(await (await browser('application/json')).text()).toBe('');
});

it('offers a way back when the transfer cannot start', async () => {
  mirror.mockRejectedValue(new Error('private detail'));
  const response = await browser();
  expect(response.status).toBe(502);
  expect(response.headers.get('content-type')).toContain('text/html');
  const page = await response.text();
  expect(page).toMatch(/download failed/i);
  expect(page).toMatch(/try again in/i);
  expect(page).toContain('href="/settings/desktop"');
  expect(page).not.toContain('private detail');
  for (const accept of ['application/octet-stream', 'text/html;q=0, */*']) {
    expect(await (await browser(accept)).text()).toBe('');
  }
});
