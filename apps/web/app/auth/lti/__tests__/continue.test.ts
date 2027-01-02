// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { fetchMe, type MeResult } from '../../../_api/me';
import { endSession } from '../../../_auth/oidc';
import { GET, POST } from '../[sharedId]/continue/route';

vi.mock('../../../_api/me', () => ({ fetchMe: vi.fn() }));
vi.mock('../../../_auth/oidc', async (load) => ({
  ...(await load<object>()),
  endSession: vi.fn(),
}));

const WEB = 'https://lms.example.test';
const ISSUER = 'https://id.example.test/realms/lms';
const SHARED = '7c1d2a52-8f0e-4d5e-9a57-2f1f8f0c0a77';
const COURSE = '8d2e3b63-9f1f-4e6f-8b68-3a2a9a1d1b88';
const AT = `/auth/lti/${SHARED}`;
const WAITING = { lms_visit_waiting: `${COURSE}.olv_new` };
const HERE = { lms_access_token: 'here' };
const KEPT = { lms_refresh_token: 'kept' };
const context = () => ({ params: Promise.resolve({ sharedId: SHARED }) });

const visitor = (id: string): MeResult => ({
  kind: 'ok',
  me: { ...personWith(), id, displayName: 'Asha Rao', onlyCourse: COURSE },
});
/** What `/me` answers for each token. */
const people = (of: Record<string, MeResult>) =>
  vi
    .mocked(fetchMe)
    .mockImplementation(({ token }) => Promise.resolve(of[token ?? ''] ?? { kind: 'signed_out' }));

const asked = (cookies: Record<string, string>, init: { answer?: string; site?: string } = {}) => {
  const { answer, site = 'same-origin' } = init;
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return new NextRequest(`${WEB}${AT}/continue`, {
    headers: { cookie, 'sec-fetch-site': site },
    ...(answer && { method: 'POST', body: new URLSearchParams({ answer }) }),
  });
};
const location = (response: Response) => response.headers.get('location');
const setBy = (response: Response, name: string) =>
  response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
const comes = (cookies: Record<string, string>) => GET(asked(cookies), context());

beforeEach(() => {
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', ISSUER);
  people({ here: { kind: 'ok', me: personWith('admin') }, olv_new: visitor('v1') });
  vi.mocked(endSession).mockReset().mockResolvedValue(true);
});
afterEach(() => vi.unstubAllEnvs());

describe('somebody who comes from another LMS', () => {
  const isIn = (response: Response) => {
    expect(location(response)).toBe(`/courses/${COURSE}`);
    expect(setBy(response, 'lms_access_token')).toContain('olv_new');
    // It ends with the browser.
    expect(setBy(response, 'lms_access_token')).not.toMatch(/Max-Age|Expires/i);
    expect(setBy(response, 'lms_visit_waiting')).toMatch(/Max-Age=0/);
  };

  it('goes on to the course where nobody is signed in', async () => {
    isIn(await comes(WAITING));
    isIn(await comes({ ...WAITING, lms_access_token: 'over' }));
  });

  it('goes on when they were in the course already', async () => {
    people({ here: visitor('v1'), olv_new: visitor('v1') });
    isIn(await comes({ ...WAITING, ...HERE }));
  });

  it.each<[string, Record<string, string>, Record<string, MeResult>]>([
    ['a person of this LMS', HERE, { here: { kind: 'ok', me: personWith() } }],
    ['another visitor', HERE, { here: visitor('v2'), olv_new: visitor('v1') }],
    ['a sign-in that is to be renewed', KEPT, {}],
    [
      'a sign-in nobody can look up now',
      HERE,
      { here: { kind: 'unavailable', reason: 'network' } },
    ],
  ])('asks before it changes who is signed in: %s', async (_who, cookies, answers) => {
    people(answers);
    const response = await comes({ ...WAITING, ...cookies });
    expect(location(response)).toBe(`${AT}/ask`);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('is nobody without the answer of the other LMS', async () => {
    expect(location(await comes(HERE))).toBe('/auth/problem?reason=other_lms');
  });

  it('replaces the person once they say so, and ends their sign-in', async () => {
    const cookies = { ...WAITING, ...HERE, ...KEPT };
    const response = await POST(asked(cookies, { answer: 'open' }), context());
    isIn(response);
    expect(setBy(response, 'lms_refresh_token')).toMatch(/Max-Age=0/);
  });

  const opens = (cookies: Record<string, string>) =>
    POST(asked({ ...WAITING, ...cookies }, { answer: 'open' }), context());

  it.each<[string, Record<string, string>]>([
    ['this browser keeps nothing to end it with', HERE],
    ['the sign-in server did not end it', { ...HERE, ...KEPT }],
  ])('signs out at the sign-in server when %s', async (_when, cookies) => {
    vi.mocked(endSession).mockResolvedValue(false);
    const response = await opens(cookies);
    const url = new URL(location(response) ?? '');
    expect(url.origin + url.pathname).toBe(`${ISSUER}/protocol/openid-connect/logout`);
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(`${WEB}/courses/${COURSE}`);
    expect(setBy(response, 'lms_access_token')).toContain('olv_new');
  });

  it('goes straight to the course after another visitor', async () => {
    people({ here: visitor('v2'), olv_new: visitor('v1') });
    isIn(await opens(HERE));
    expect(endSession).not.toHaveBeenCalled();
  });

  it('leaves the person alone when they stay', async () => {
    const response = await POST(asked({ ...WAITING, ...HERE }, { answer: 'stay' }), context());
    expect(location(response)).toBe('/learner');
    expect(setBy(response, 'lms_access_token')).toBeUndefined();
    expect(setBy(response, 'lms_visit_waiting')).toMatch(/Max-Age=0/);
  });

  it('is not let in by a form of another site', async () => {
    const sent = asked({ ...WAITING, ...HERE }, { answer: 'open', site: 'cross-site' });
    const response = await POST(sent, context());
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
