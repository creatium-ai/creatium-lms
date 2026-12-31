// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../route';

const VERSION = '6f10d36a-beda-42c2-918a-bfb72e460104';
const COMPANY = { name: 'North School', look: null, logo: null, signIn: null };
const send = vi.fn<typeof fetch>();
const look = (company = 'north-1') =>
  GET(new Request('https://lms.example.org/', { headers: { 'sec-fetch-site': 'cross-site' } }), {
    params: Promise.resolve({ company }),
  });

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockReset();
});

it('gives the name, line, pictures and colors of the sign-in page of a company', async () => {
  send.mockResolvedValue(
    Response.json({
      ...COMPANY,
      look: { mainColor: '#C8102E', accentColor: '#C8102E' },
      logo: { version: VERSION },
      icon: { version: VERSION },
      signIn: { version: VERSION },
    }),
  );
  const answer = await look();
  expect(answer.headers.get('access-control-allow-origin')).toBe('*');
  expect(answer.headers.get('cache-control')).toBe('private, max-age=60');
  const { colors, ...rest } = await answer.json();
  expect(rest).toEqual({
    name: 'North School',
    line: 'Your courses and practice in one place',
    logo: `/learner-api/companies/north-1/logo?v=${VERSION}`,
    icon: `/learner-api/companies/north-1/icon?v=${VERSION}`,
    photo: `/learner-api/companies/north-1/sign-in?v=${VERSION}`,
  });
  expect(colors.main).toMatch(/^#C[0-9A-F]{5}$/);
  expect(Object.values(colors)).toEqual(Array(3).fill(expect.stringMatching(/^#[0-9A-F]{6}$/)));
  const [url, options] = send.mock.calls[0]!;
  expect(url).toBe('https://api.example.org/companies/north-1');
  expect(new Headers(options?.headers).has('authorization')).toBe(false);
});

it('keeps the usual colors and photo of a company that chose none', async () => {
  send.mockResolvedValue(Response.json(COMPANY));
  expect(await (await look()).json()).toMatchObject({
    colors: null,
    logo: null,
    icon: null,
    photo: null,
  });
});

it('darkens a pale color until words read on it, as the sign-in page does', async () => {
  const pale = { mainColor: '#FFE680', accentColor: '#FFE680' };
  send.mockResolvedValue(Response.json({ ...COMPANY, look: pale }));
  const { colors } = await (await look()).json();
  expect(colors.main).not.toBe('#FFE680');
});

it('says the line this install chose', async () => {
  vi.stubEnv('LMS_SIGN_IN_TEXT', 'Learn something today');
  send.mockResolvedValue(Response.json(COMPANY));
  expect(await (await look()).json()).toMatchObject({ line: 'Learn something today' });
});

it('knows no look for a company that is not there or an install without them', async () => {
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  const missing = await look();
  expect(missing.status).toBe(404);
  expect(missing.headers.get('cache-control')).toBe('no-store');
  send.mockReset();
  expect((await look('admin')).status).toBe(404);
  vi.stubEnv('COMPANY_ADDRESSES', undefined);
  expect((await look()).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});
