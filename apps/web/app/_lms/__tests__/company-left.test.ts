// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readMyLms } from '../../_api/my-lms';
import { renewOnce } from '../../_auth/renew';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '../../_auth/token-cookies';
import { companyLeft } from '../company-left';

vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../../_auth/renew', () => ({ renewOnce: vi.fn() }));
vi.mock('../open-lms', () => ({ companyHeaders: async () => ({ 'x-open': 'birch-id' }) }));

const items = [
  { slug: 'pine', open: false },
  { slug: 'birch', open: true },
];
const answer = (value: unknown) => vi.mocked(readMyLms).mockResolvedValue(value as never);
const renewal = (value: unknown) => vi.mocked(renewOnce).mockResolvedValue(value as never);
const leaving = (cookies: Record<string, string>) => {
  const cookie = Object.entries(cookies).map(([name, value]) => `${name}=${value}`);
  return companyLeft(
    new NextRequest('https://lms.example.test/auth/sign-out', {
      headers: { cookie: cookie.join('; ') },
    }),
  );
};
const SIGNED_IN = { [ACCESS_TOKEN_COOKIE]: 'aaa.bbb.ccc', [REFRESH_TOKEN_COOKIE]: 'r1' };
const IDLE = { [REFRESH_TOKEN_COOKIE]: 'r1' };

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://lms.example.test');
  vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
  vi.mocked(readMyLms).mockReset();
  vi.mocked(renewOnce).mockReset();
  answer({ ok: true, data: { items } });
});
afterEach(() => vi.unstubAllEnvs());

it('is the company that is open, asked for without a long wait', async () => {
  expect(await leaving(SIGNED_IN)).toEqual({ address: 'birch', refreshToken: 'r1' });
  expect(readMyLms).toHaveBeenCalledWith(
    expect.objectContaining({ token: 'aaa.bbb.ccc', company: { 'x-open': 'birch-id' } }),
    2000,
  );
  expect(renewOnce).not.toHaveBeenCalled();
});

it('gets a new token first after some idle minutes, and hands on the one that ends the session', async () => {
  renewal({ kind: 'ok', tokens: { access_token: 'new', refresh_token: 'r2', expires_in: 300 } });
  expect(await leaving(IDLE)).toEqual({ address: 'birch', refreshToken: 'r2' });
  expect(vi.mocked(readMyLms).mock.calls[0]?.[0]?.token).toBe('new');
});

it.each(['refused', 'unavailable'])('asks nothing when the renewal is %s', async (kind) => {
  renewal({ kind });
  expect(await leaving(IDLE)).toEqual({ address: null, refreshToken: 'r1' });
  expect(readMyLms).not.toHaveBeenCalled();
});

it('is nothing where the list does not come, or the company has no address', async () => {
  answer({ ok: false });
  expect((await leaving(SIGNED_IN)).address).toBeNull();
  answer({ ok: true, data: { items: [{ slug: null, open: true }] } });
  expect((await leaving(SIGNED_IN)).address).toBeNull();
});

it('asks nothing where companies have no addresses', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  expect(await leaving(IDLE)).toEqual({ address: null, refreshToken: 'r1' });
  expect(renewOnce).not.toHaveBeenCalled();
  expect(readMyLms).not.toHaveBeenCalled();
});
