import { expect, it } from 'vitest';
import { RegisterDeviceBody, RemoveDeviceBody } from '../devices.js';

const key = 'aB-_'.repeat(10) + '12A';
const phone = { key, token: 'phone', platform: 'android', timeZone: 'Asia/Kolkata' };

it('accepts both platforms and a named time zone', () => {
  expect(RegisterDeviceBody.parse(phone)).toEqual(phone);
  const ios = { ...phone, platform: 'ios', token: 'a'.repeat(4096), timeZone: 'UTC' };
  expect(RegisterDeviceBody.parse(ios)).toEqual(ios);
});

it.each([undefined, key.slice(1), key + 'A', key.slice(1) + '=', '+' + key.slice(1), key + '\n'])(
  'requires a 43 character base64url key, case %#',
  (value) => {
    expect(RegisterDeviceBody.safeParse({ ...phone, key: value }).success).toBe(false);
  },
);

it.each(['', ' ', 'x\n', 'a'.repeat(4097)])('checks the token on both routes, case %#', (token) => {
  expect(RegisterDeviceBody.safeParse({ ...phone, token }).success).toBe(false);
  expect(RemoveDeviceBody.safeParse({ token }).success).toBe(false);
});

it.each([
  { timeZone: '+05:30' },
  { timeZone: 'West/Nowhere' },
  { platform: 'pc' },
  { userId: 'x' },
])('rejects %o', (fields) => {
  expect(RegisterDeviceBody.safeParse({ ...phone, ...fields }).success).toBe(false);
});
