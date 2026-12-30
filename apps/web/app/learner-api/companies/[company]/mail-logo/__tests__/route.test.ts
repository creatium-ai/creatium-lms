// @vitest-environment node
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../route';

const send = vi.fn<typeof fetch>();
const logo = () =>
  GET(
    new Request('https://lms.example.org/learner-api/companies/north-1/mail-logo', {
      headers: { 'sec-fetch-site': 'cross-site' },
    }),
    { params: Promise.resolve({ company: 'north-1' }) },
  );
const uploaded = (contentType: string, bytes: Buffer, version: string = randomUUID()) =>
  send.mockImplementation(() =>
    Promise.resolve(Response.json({ version, data: bytes.toString('base64'), contentType })),
  );
const webp = (width: number, height: number, background = '#204060') =>
  sharp({ create: { width, height, channels: 3, background } })
    .webp()
    .toBuffer();
const bytesOf = async (response: Response) => Buffer.from(await response.arrayBuffer());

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

it('answers a WebP logo as a PNG of the same size whose clear parts stay clear', async () => {
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const picture = sharp({ create: { width: 60, height: 20, channels: 4, background: clear } });
  uploaded('image/webp', await picture.webp().toBuffer());
  const result = await logo();
  expect([result.status, result.headers.get('content-type')]).toEqual([200, 'image/png']);
  expect(result.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  const { data, info } = await sharp(await bytesOf(result))
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info).toMatchObject({ width: 60, height: 20, channels: 4 });
  expect(data[3]).toBe(0);
});

it.each(['image/png', 'image/jpeg'])('leaves a logo that is %s as it is', async (type) => {
  uploaded(type, Buffer.from('picture'));
  const result = await logo();
  expect([result.headers.get('content-type'), await result.text()]).toEqual([type, 'picture']);
});

it('answers a logo it cannot turn into a PNG as it was uploaded', async () => {
  uploaded('image/webp', Buffer.from('picture'));
  const result = await logo();
  expect([result.headers.get('content-type'), await result.text()]).toEqual([
    'image/webp',
    'picture',
  ]);
});

it('answers not found for a company without a logo', async () => {
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  expect((await logo()).status).toBe(404);
});

it('makes the PNG of a logo once, also for requests at the same moment', async () => {
  const png = vi.spyOn(sharp.prototype, 'png');
  const bytes = await webp(60, 20);
  uploaded('image/webp', bytes, randomUUID());
  const [first, second] = await Promise.all([logo(), logo()]);
  const third = await logo();
  expect(await bytesOf(first)).toEqual(await bytesOf(second));
  expect(third.headers.get('content-type')).toBe('image/png');
  expect(png).toHaveBeenCalledTimes(1);
  uploaded('image/webp', await webp(60, 20, '#806040'));
  expect(await bytesOf(await logo())).not.toEqual(await bytesOf(third));
  expect(png).toHaveBeenCalledTimes(2);
  png.mockRestore();
});

it('answers a logo larger than the Brand page keeps as it was uploaded', async () => {
  const bytes = await webp(641, 640);
  uploaded('image/webp', bytes);
  const result = await logo();
  expect(result.headers.get('content-type')).toBe('image/webp');
  expect(await bytesOf(result)).toEqual(bytes);
});

it('stops showing a removed logo at once', async () => {
  uploaded('image/webp', await webp(60, 20));
  expect((await logo()).status).toBe(200);
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  expect((await logo()).status).toBe(404);
});
