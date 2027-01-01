// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishVisit, startVisit } from '../../../_api/lti-shared';
import { POST as launch } from '../[sharedId]/launch/route';
import { GET as loginByLink, POST as loginByForm } from '../[sharedId]/login/route';

vi.mock('../../../_api/lti-shared', () => ({ startVisit: vi.fn(), finishVisit: vi.fn() }));

const WEB = 'https://lms.example.test';
const SHARED = '7c1d2a52-8f0e-4d5e-9a57-2f1f8f0c0a77';
const COURSE = '8d2e3b63-9f1f-4e6f-8b68-3a2a9a1d1b88';
const STATE = 'S'.repeat(43);
const KEY = 'K'.repeat(43);
const AUTH = 'https://campus.example.org/auth';
const NOT_THERE = {
  ok: false,
  failure: { code: 'validation_failed', status: 400, requestId: null },
} as const;
const context = { params: Promise.resolve({ sharedId: SHARED }) };
const SENT = {
  iss: 'https://campus.example.org',
  login_hint: 'hint',
  lti_message_hint: 'course 4',
};
const READ = {
  issuer: 'https://campus.example.org',
  loginHint: 'hint',
  messageHint: 'course 4',
  clientId: undefined,
  deploymentId: undefined,
};

const location = (response: Response) => response.headers.get('location');
const cookies = (response: Response) => response.headers.getSetCookie();
const post = (step: string, fields: Record<string, string>, cookie = '') =>
  new NextRequest(`${WEB}/auth/lti/${SHARED}/${step}`, {
    method: 'POST',
    headers: { cookie, origin: 'https://campus.example.org' },
    body: new URLSearchParams(fields),
  });
const begun = () => loginByForm(post('login', SENT), context);

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.mocked(startVisit)
    .mockReset()
    .mockResolvedValue({
      ok: true,
      data: { location: `${AUTH}?state=${STATE}&nonce=n`, browserKey: KEY },
    });
  vi.mocked(finishVisit)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { token: 'olv_token', courseId: COURSE } });
});
afterEach(() => vi.unstubAllEnvs());

describe('the login address', () => {
  it('takes what the other LMS sends as a form, and as a link', async () => {
    await begun();
    const link = new NextRequest(
      `${WEB}/auth/lti/${SHARED}/login?${new URLSearchParams({ ...SENT, client_id: 'c', lti_deployment_id: 'd' })}`,
    );
    await loginByLink(link, context);
    expect(vi.mocked(startVisit).mock.calls).toEqual([
      [SHARED, READ],
      [SHARED, { ...READ, clientId: 'c', deploymentId: 'd' }],
    ]);
  });

  it('sends the browser on, with a cookie that comes back from another site', async () => {
    const response = await begun();
    expect(location(response)).toBe(`${AUTH}?state=${STATE}&nonce=n`);
    const [cookie = ''] = cookies(response);
    expect(cookies(response)).toHaveLength(1);
    expect(cookie).toContain(KEY);
    expect(cookie).toMatch(/; Path=\/auth\/lti;/);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=none/i);
  });

  it('goes nowhere when the API does not know the sender', async () => {
    vi.mocked(startVisit).mockResolvedValue(NOT_THERE);
    const response = await begun();
    expect(location(response)).toBe('/auth/problem?reason=other_lms');
    expect(cookies(response)).toEqual([]);
  });
});

describe('the launch address', () => {
  const come = async (fields: Record<string, string>) => {
    const pair = cookies(await begun())[0]?.split(';')[0] ?? '';
    return launch(post('launch', fields, `${pair}; lms_refresh_token=old`), context);
  };

  it('opens the course as the person from there, and ends who was signed in before', async () => {
    const response = await come({ state: STATE, id_token: 'signed' });
    expect(finishVisit).toHaveBeenCalledWith(SHARED, {
      state: STATE,
      idToken: 'signed',
      browserKey: KEY,
    });
    expect(location(response)).toBe(`/courses/${COURSE}`);
    const set = cookies(response);
    const token = set.filter((line) => line.includes('olv_token'));
    expect(token).toHaveLength(1);
    // It ends with the browser.
    expect(token[0]).not.toMatch(/Max-Age|Expires/i);
    expect(token[0]).toMatch(/HttpOnly/i);
    expect(set.find((line) => line.startsWith('lms_refresh_token='))).toMatch(/Max-Age=0|1970/);
    expect(set.find((line) => line.startsWith('lms_from_other_'))).toMatch(/Max-Age=0/);
  });

  it('reads a large token, which the sign-in forms would not', async () => {
    const large = 'x'.repeat(30_000);
    await come({ state: STATE, id_token: large });
    expect(vi.mocked(finishVisit).mock.calls[0]?.[1].idToken).toHaveLength(large.length);
  });

  it('hands over no browser key where this browser did not begin', async () => {
    await launch(post('launch', { state: STATE, id_token: 'signed' }), context);
    expect(vi.mocked(finishVisit).mock.calls[0]?.[1].browserKey).toBe('');
  });

  it('signs nobody in when the answer is refused, and leaves who was signed in alone', async () => {
    vi.mocked(finishVisit).mockResolvedValue(NOT_THERE);
    const response = await come({ state: STATE, id_token: 'signed' });
    expect(location(response)).toBe('/auth/problem?reason=other_lms');
    expect(cookies(response).every((line) => line.startsWith('lms_from_other_'))).toBe(true);
  });

  it.each([{}, { state: STATE }, { state: 'short', id_token: 'signed' }])(
    'asks the API nothing for an answer that is none (%o)',
    async (fields: Record<string, string>) => {
      const response = await launch(post('launch', fields), context);
      expect(location(response)).toBe('/auth/problem?reason=other_lms');
      expect(finishVisit).not.toHaveBeenCalled();
    },
  );
});
