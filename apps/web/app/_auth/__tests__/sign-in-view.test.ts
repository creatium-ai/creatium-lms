// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { GET as finish } from '../../auth/callback/route';
import { POST } from '../../auth/sign-in/route';
import { ATTEMPT_COOKIE } from '../attempt';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const web = 'https://lms.example.test';

async function complete(response: Response, state: string): Promise<Response> {
  const cookie = response.headers
    .getSetCookie()
    .find((line) => line.startsWith(ATTEMPT_COOKIE + '='));
  return finish(
    new NextRequest(web + '/auth/callback?code=test&state=' + encodeURIComponent(state), {
      headers: { cookie: cookie?.split(';')[0] ?? '' },
    }),
  );
}

it.each([
  ['/', true],
  ['/courses/1?tab=content', true],
  ['/admin', false],
  ['/admin?tab=settings', false],
  ['/admin/people', false],
] as const)(
  'keeps the selected look for %s without exposing the return path',
  async (returnTo, learner) => {
    vi.stubEnv('LMS_WEB_URL', web);
    vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
    const exchange = vi.fn(async () =>
      Response.json({
        access_token: 'aaa.bbb.ccc',
        refresh_token: 'refresh-1',
        expires_in: 300,
        refresh_expires_in: 1800,
      }),
    );
    vi.stubGlobal('fetch', exchange);
    const post = () =>
      POST(
        new NextRequest(web + '/auth/sign-in', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
          body: new URLSearchParams({ email: 'alex@example.test', returnTo }),
        }),
      );
    const states = new Set<string>();
    for (let i = 0; i < 2; i++) {
      const response = await post();
      const state = /name="state" value="([^"]+)"/.exec(await response.text())?.[1] ?? '';
      const done = await complete(response, state);
      expect([done.status, done.headers.get('location')]).toEqual([303, returnTo]);
      expect(state).toMatch(learner ? /^learner-[\w-]{43}$/ : /^[\w-]{43}$/);
      states.add(state);
    }
    expect(states.size).toBe(2);
    expect(exchange).toHaveBeenCalledTimes(2);
  },
);
