// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STANDARD_LOOK } from '../../_brand/palette';
import { DELETE as turnOff, POST as turnOn } from '../me/badges/[badgeId]/page/route';
import { GET as ownPicture } from '../me/badge-pictures/[version]/route';
import { GET as publicPicture } from '../public-badges/[key]/picture/route';
import { GET as ofCourse } from '../me/courses/[courseId]/badges/route';

vi.mock('../../_auth/session', () => ({
  apiBaseUrl: () => 'https://api.example.test',
  getAccessToken: () => 'synthetic',
  isRenewalPending: () => false,
}));
vi.mock('../../_lms/open-lms', () => ({ companyHeaders: () => ({}) }));
vi.mock('../../_api/brand', () => ({ loadBrand: async () => ({ look: null }) }));

const COURSE = '4d122aae-c33a-4b8a-8b5e-347bbeb7aab1';
const BADGE = '11111111-1111-4111-8111-111111111111';
const KEY = 'Ab-_'.repeat(10) + 'xyz';
const send = vi.fn<typeof fetch>();
const request = (method: string, site = 'same-origin') =>
  new Request('https://learn.example.test/learner-api/me/test', {
    headers: { 'sec-fetch-site': site },
    method,
  });
const page = (badgeId: string) => ({ params: Promise.resolve({ badgeId }) });

beforeEach(() => {
  send.mockReset();
  vi.stubGlobal('fetch', send);
});
afterEach(() => vi.unstubAllGlobals());

it('a course has only the badges that finishing it gave', async () => {
  const badge = (name: string, earnedBy: string | null) => ({
    ...{ id: BADGE, name, about: 'Finished it.', shape: 'star' },
    ...{ givenAt: '2026-12-31T08:00:00.000Z', earnedBy, pageKey: KEY },
  });
  const items = [badge('This', COURSE), badge('Other', BADGE), badge('By hand', null)];
  send.mockResolvedValueOnce(Response.json({ items }));
  const params = Promise.resolve({ courseId: COURSE.toUpperCase() });
  const reply = await ofCourse(request('GET'), { params });
  expect(await reply.json()).toEqual({
    items: [{ id: BADGE, name: 'This', shape: 'star' }],
    colors: STANDARD_LOOK,
  });
});

it('the public page is turned on and off for the person signed in', async () => {
  send.mockResolvedValueOnce(Response.json({ pageKey: KEY }));
  expect(await (await turnOn(request('POST'), page(BADGE))).json()).toEqual({ pageKey: KEY });
  send.mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect((await turnOff(request('DELETE'), page(BADGE))).ok).toBe(true);
  expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
    ['POST', `https://api.example.test/me/badges/${BADGE}/page`],
    ['DELETE', `https://api.example.test/me/badges/${BADGE}/page`],
  ]);
});

it('another site cannot make a badge public, and what is no badge is not asked for', async () => {
  expect((await turnOn(request('POST', 'cross-site'), page(BADGE))).status).toBe(403);
  expect((await turnOn(request('POST'), page('../name'))).status).toBe(404);
  expect((await turnOff(request('DELETE'), page('../name'))).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

it('the picture of a badge is read for the company, and on its public page by the key', async () => {
  const file = { version: BADGE, contentType: 'image/png', data: btoa('a picture') };
  send.mockImplementation(async () => Response.json(file));
  const params = Promise.resolve({ version: BADGE });
  const reply = await ownPicture(request('GET'), { params });
  expect(reply.headers.get('content-type')).toBe('image/png');
  expect(await reply.text()).toBe('a picture');
  await publicPicture(request('GET'), { params: Promise.resolve({ key: KEY }) });
  expect(send.mock.calls.map(([url]) => String(url))).toEqual([
    `https://api.example.test/me/badge-pictures/${BADGE}`,
    `https://api.example.test/public/badges/${KEY}/picture`,
  ]);
});

it('asks the API for no picture under a name that is not a version', async () => {
  const params = Promise.resolve({ version: '../badges' });
  expect((await ownPicture(request('GET'), { params })).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});
