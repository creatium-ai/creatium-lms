import { describe, expect, it, vi } from 'vitest';
import { passwordRule } from '../../company-sign-up/password-rule.js';
import { codeIsOffered } from '../code-page.js';
import { SETTINGS } from './fake-http.js';

const ORIGIN = 'https://learn.example.test';
const page = (status: number, headers = {}) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status, headers })));

describe('whether the sign-in page takes accounts without a password', () => {
  it('asks the public page as the web app does, and sends no credentials', async () => {
    const send = page(200, { 'X-LMS-Code-Sign-In': '1' });
    expect(await codeIsOffered(SETTINGS, ORIGIN, send)).toBe(true);
    const [address, init] = send.mock.calls[0];
    const url = new URL(address as string);
    expect(url.pathname).toBe('/realms/lms/protocol/openid-connect/auth');
    expect(url.searchParams.get('client_id')).toBe('lms-web');
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/callback`);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(JSON.stringify([address, init])).not.toContain(SETTINGS.clientSecret);
  });

  it.each([
    ['another image or emailed codes off', page(200)],
    ['another value', page(200, { 'X-LMS-Code-Sign-In': 'yes' })],
    ['a redirect to one school', page(302, { 'X-LMS-Code-Sign-In': '1' })],
    ['a page that is not there', page(404)],
  ])('is no for %s', async (_what, send) => {
    expect(await codeIsOffered(SETTINGS, ORIGIN, send)).toBe(false);
  });

  it('throws when the server is in trouble', async () => {
    await expect(codeIsOffered(SETTINGS, ORIGIN, page(503))).rejects.toThrow('503');
  });
});

describe('the password rule', () => {
  const open = () => Promise.reject(new Error('not used'));

  it('asks at most once a minute for the page, and every time for a sign-up', async () => {
    let now = 0;
    const offered = vi.fn(() => Promise.resolve(true));
    const rule = passwordRule({ byCode: { offered, open } }, ORIGIN, () => now);
    expect(await rule.isRequired()).toBe(false);
    expect(await rule.isRequired()).toBe(false);
    expect(offered).toHaveBeenCalledTimes(1);
    await rule.mayBeSkipped();
    expect(offered).toHaveBeenCalledTimes(2);
    now = 60_000;
    offered.mockResolvedValue(false);
    expect(await rule.isRequired()).toBe(true);
    await expect(rule.mayBeSkipped()).rejects.toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'body.password' }],
    });
  });

  it('counts silence as required on the page, and as a passing fault at sign-up', async () => {
    const rule = passwordRule({ byCode: { offered: open, open } }, ORIGIN);
    expect(await rule.isRequired()).toBe(true);
    await expect(rule.mayBeSkipped()).rejects.toMatchObject({ code: 'auth_unavailable' });
  });

  it('is required where no accounts can be made', async () => {
    expect(await passwordRule({}, ORIGIN).isRequired()).toBe(true);
  });
});
