import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { inviteSetup } from '../../invites/setup.js';
import { noAccounts } from '../../invites/accounts.js';
import { fakeMailer } from '../../mail/mailer.js';
import { domainJoinSetup } from '../setup.js';

const log = vi.fn();
const byCode = { offered: async () => true, open: vi.fn() };
const invites = inviteSetup({ mailer: fakeMailer(), accounts: { ...noAccounts, byCode } });
const setup = () => domainJoinSetup(invites, log);
const busy = expect.objectContaining({
  code: 'too_many_requests',
  retryAfterMs: expect.any(Number),
});

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  log.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

it('caps the requests to one company, says so in the log and still takes codes', () => {
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_COMPANY', '1');
  const limits = setup()!.limits;
  limits.mail('elm', '192.0.2.1', 'one', log);
  expect(log).not.toHaveBeenCalled();
  expect(() => limits.mail('elm', '192.0.2.2', 'two', log)).toThrow(busy);
  expect(log).toHaveBeenCalledExactlyOnceWith({
    level: 'warn',
    msg: 'COMPANY_SIGN_UP_JOINS_PER_COMPANY reached for elm.',
  });
  limits.mail('oak', '192.0.2.2', 'two', log);
  limits.confirm('192.0.2.2');
});

it('counts one address across companies and networks, independent of approval', () => {
  vi.stubEnv('COMPANY_SIGN_UP_MAILS_PER_EMAIL', '1');
  const limits = setup()!.limits;
  limits.mail('elm', '192.0.2.1', 'one', log);
  expect(() => limits.mail('oak', '192.0.2.2', 'one', log)).toThrow(busy);
});

it('counts a whole IPv6 network as one, so changing the address gives no more tries', () => {
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_IP', '1');
  const limits = setup()!.limits;
  limits.mail('elm', '2001:db8:1:2::1', 'one', log);
  expect(() => limits.mail('elm', '2001:db8:1:2::2', 'two', log)).toThrow(busy);
  limits.mail('elm', '2001:db8:1:3::1', 'three', log);
  for (const last of [1, 2, 3]) {
    limits.confirm('2001:db8:1:2::' + last);
  }
  expect(() => limits.confirm('2001:db8:1:2::4')).toThrow(busy);
});

it('has room for an office that joins together, whatever company sign-up allows', () => {
  vi.stubEnv('COMPANY_SIGN_UP_MAILS_PER_IP', '1');
  vi.stubEnv('COMPANY_SIGN_UP_CONFIRMS_PER_IP', '1');
  const limits = setup()!.limits;
  for (let person = 0; person < 100; person++) {
    limits.mail('elm', '192.0.2.1', 'person' + person, log);
    limits.confirm('192.0.2.1');
  }
  expect(() => limits.mail('elm', '192.0.2.1', 'one more', log)).toThrow(busy);
});

it('stays off without company addresses, a code provider, mail or valid limits', async () => {
  expect(domainJoinSetup(inviteSetup(), log)).toBeUndefined();
  expect(await domainJoinSetup(inviteSetup({ accounts: invites.accounts }), log)?.available()).toBe(
    false,
  );
  expect(await setup()?.available()).toBe(true);
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_COMPANY', '0');
  expect(setup()).toBeUndefined();
  vi.stubEnv('COMPANY_SIGN_UP_JOINS_PER_COMPANY', '5');
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  expect(setup()).toBeUndefined();
});
