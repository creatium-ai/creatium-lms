import { expect, it, vi } from 'vitest';
import { signUpLimits } from '../limits.js';
import { clientAddress } from '../../http/client-address.js';

it('requires positive whole settings and permits stricter limits on codes', () => {
  for (const value of ['0', '-1', 'abc', '1.2', '6']) {
    expect(() => signUpLimits({ COMPANY_SIGN_UP_CODE_TRIES: value })).toThrow(
      'COMPANY_SIGN_UP_CODE_TRIES',
    );
  }
  expect(
    signUpLimits({
      COMPANY_SIGN_UP_CODE_MINUTES: '10',
      COMPANY_SIGN_UP_CODE_TRIES: '2',
      COMPANY_SIGN_UP_MAX_COMPANIES: '50',
    }),
  ).toMatchObject({ minutes: 10, maxTries: 2, maxCompanies: 50 });
});

it('keeps lookups, confirmations and mail independent for each client', () => {
  const limit = signUpLimits({
    COMPANY_SIGN_UP_LOOKUPS_PER_IP: '1',
    COMPANY_SIGN_UP_CONFIRMS_PER_IP: '1',
  });
  limit.lookup('a');
  expect(() => limit.lookup('a')).toThrow();
  limit.confirm('a');
  expect(() => limit.confirm('a')).toThrow();
  limit.lookup('b');
  limit.confirm('b');
  expect(() => limit.mail('a', 'a@example.test', vi.fn())).not.toThrow();
});

it('says how long the mail limit lasts, from its own setting', () => {
  // First: the limits take the clock when they are made.
  vi.useFakeTimers();
  try {
    const limit = signUpLimits({
      COMPANY_SIGN_UP_MAILS_PER_EMAIL: '1',
      COMPANY_SIGN_UP_WINDOW_MINUTES: '40',
    });
    const send = () => limit.mail('a', 'a@example.test', vi.fn());
    send();
    vi.advanceTimersByTime(10 * 60_000);
    expect(send).toThrow(expect.objectContaining({ retryAfterMs: 30 * 60_000 }));
  } finally {
    vi.useRealTimers();
  }
});

it('trusts one client IP from the private web server, never from a public peer or a list', () => {
  expect(clientAddress('::ffff:172.20.0.4', '192.0.2.30')).toBe('192.0.2.30');
  expect(clientAddress('10.2.3.4', '192.0.2.30, 192.0.2.40')).toBe('10.2.3.4');
  expect(clientAddress('192.0.2.30', '192.0.2.40')).toBe('192.0.2.30');
  expect(clientAddress('::1', '2001:db8::abcd')).toBe('2001:db8::abcd');
});

it('counts an IPv6 network once, whichever of its addresses is used', () => {
  const limit = signUpLimits({
    COMPANY_SIGN_UP_LOOKUPS_PER_IP: '1',
    COMPANY_SIGN_UP_CONFIRMS_PER_IP: '1',
    COMPANY_SIGN_UP_MAILS_PER_IP: '1',
  });
  const mail = (address: string, email: string) => () => limit.mail(address, email, vi.fn());
  limit.lookup('2001:db8:1:2::1');
  limit.confirm('2001:db8:1:2::1');
  mail('2001:db8:1:2::1', 'a@example.test')();
  expect(() => limit.lookup('2001:db8:1:2::2')).toThrow();
  expect(() => limit.confirm('2001:db8:1:2::2')).toThrow();
  expect(mail('2001:db8:1:2::2', 'b@example.test')).toThrow();
  expect(() => limit.lookup('2001:db8:1:3::1')).not.toThrow();
  expect(() => limit.confirm('2001:db8:1:3::1')).not.toThrow();
  expect(mail('2001:db8:1:3::1', 'c@example.test')).not.toThrow();
});
