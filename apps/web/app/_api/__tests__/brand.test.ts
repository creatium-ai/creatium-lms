// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { removePicture, saveLook, savePicture, saveTheme } from '../brand';

const version = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
const picture = { contentType: 'image/png', data: 'AA==' } as const;
const baseUrl = 'https://api.test';
const brand = {
  logo: null,
  background: null,
  signIn: null,
  adminHome: null,
  look: null,
  theme: null,
};

it('keeps the original session argument and reads answers from before tab icons', async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(brand));
  const session = { token: 'test', baseUrl, fetch: send };
  const expected = { ok: true, data: { ...brand, name: null, icon: null } };
  expect(await savePicture('logo', picture, session)).toEqual(expected);
  expect(await removePicture('logo', session)).toEqual(expected);
  expect(send.mock.calls.map(([url, options]) => [url, options?.method])).toEqual([
    [baseUrl + '/admin/brand/logo', 'PUT'],
    [baseUrl + '/admin/brand/logo', 'DELETE'],
  ]);
});

it('distinguishes an unseen theme from a default and an explicit choice', async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(brand));
  const session = { token: 'test', baseUrl, fetch: send };
  const choice = { theme: 'studio' } as const;
  await saveTheme(choice, session);
  await saveTheme(choice, session, null);
  await saveTheme(choice, session, 'paper');
  const path = baseUrl + '/admin/brand/theme';
  expect(send.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
    [path, 'PUT', JSON.stringify(choice)],
    [path + '?seenTheme=none', 'PUT', JSON.stringify(choice)],
    [path + '?seenTheme=paper', 'PUT', JSON.stringify(choice)],
  ]);
});

it('conditions only the colors being saved without changing the request body', async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(brand));
  const session = { token: 'test', baseUrl, fetch: send };
  const seen = { mainColor: '#123456', accentColor: '#ABCDEF' };
  const main = { mainColor: '#111111' };
  const accent = { accentColor: '#222222' };
  const both = { ...main, ...accent };
  await saveLook(main, session);
  await saveLook(main, session, seen);
  await saveLook(accent, session, seen);
  await saveLook(both, session, seen);
  const path = baseUrl + '/admin/brand/look';
  expect(send.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
    [path, 'PUT', JSON.stringify(main)],
    [path + '?seenMainColor=%23123456', 'PUT', JSON.stringify(main)],
    [path + '?seenAccentColor=%23ABCDEF', 'PUT', JSON.stringify(accent)],
    [path + '?seenMainColor=%23123456&seenAccentColor=%23ABCDEF', 'PUT', JSON.stringify(both)],
  ]);
});

it('sends only the displayed version and passes on a conflict without retrying', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockImplementation(async () =>
      Response.json({ error: { code: 'conflict' } }, { status: 409 }),
    );
  const session = { token: 'test', baseUrl, fetch: send };
  const conflict = { ok: false, kind: 'conflict' };
  expect(await savePicture('icon', picture, session)).toEqual(conflict);
  expect(await savePicture('icon', picture, session, 'none')).toEqual(conflict);
  expect(await savePicture('icon', picture, session, version)).toEqual(conflict);
  expect(await removePicture('icon', session, version)).toEqual(conflict);
  const path = baseUrl + '/admin/brand/v2/icon';
  expect(send.mock.calls.map(([url, options]) => [url, options?.method])).toEqual([
    [path, 'PUT'],
    [path + '?version=none', 'PUT'],
    [path + '?version=' + version, 'PUT'],
    [path + '?version=' + version, 'DELETE'],
  ]);
});
