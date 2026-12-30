import { verify } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { pushSettings } from '../../config.js';
import { account, authUrl, google, publicKey, target } from './google.js';

afterEach(() => vi.useRealTimers());

it('is off without a key', () => {
  expect(pushSettings({})).toBeUndefined();
  expect(pushSettings({ PUSH_FCM_KEY: '' })).toBeUndefined();
});

const secret = 'private-value';
it.each([
  secret,
  JSON.stringify({ client_email: secret }),
  JSON.stringify({ ...account, private_key: secret }),
  JSON.stringify({ ...account, project_id: '../' + secret }),
  JSON.stringify({ ...account, client_email: secret }),
])('stops startup with a safe message, case %#', (value) => {
  const read = () => pushSettings({ PUSH_FCM_KEY: value });
  expect(read).toThrow(/^PUSH_FCM_KEY must be service account JSON/);
  expect(read).not.toThrow(secret);
});

it('signs for Google, reuses the grant and refreshes before it expires', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const start = Date.now();
  const { authorize, assertions, calls } = google();
  const send = await authorize();
  await send('one', 'News');
  vi.setSystemTime(start + 3_500_000);
  await authorize();
  expect(assertions).toHaveLength(1);
  vi.setSystemTime(start + 3_550_000);
  await authorize();
  expect(calls.map((c) => c.url)).toEqual([authUrl, target, authUrl]);
  expect(calls.every((c) => c.method === 'POST' && c.redirect === 'error')).toBe(true);
  expect(calls[1].headers.get('authorization')).toBe('Bearer test-pass');
  const [header, body, sig] = assertions[0].split('.');
  const data = Buffer.from(header + '.' + body);
  expect(verify('RSA-SHA256', data, publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
  const iat = Math.floor(start / 1000);
  expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({
    iss: account.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    iat,
    exp: iat + 3600,
  });
});

it('asks for a new grant after Google refuses the saved one, and only then', async () => {
  let status = 503;
  const { authorize, assertions } = google(() => new Response('no', { status }));
  const send = await authorize();
  expect(await send('one', 'News')).toBe('failed');
  await authorize();
  expect(assertions).toHaveLength(1);
  status = 401;
  expect(await send('one', 'News')).toBe('failed');
  await authorize();
  expect(assertions).toHaveLength(2);
  // An answer that comes late to the old grant leaves the new one alone.
  await send('two', 'News');
  await authorize();
  expect(assertions).toHaveLength(2);
});
