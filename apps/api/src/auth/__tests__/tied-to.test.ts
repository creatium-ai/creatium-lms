import { expect, it, vi } from 'vitest';
import { type OwnAccounts } from '../../invites/accounts.js';
import { AccountsFault } from '../../sign-in-accounts/fault.js';
import { askTiedTo } from '../tied-to.js';

const CLAIMS = { subject: 'ada', emailVerified: true, session: 's-1', authTime: 100 };

function setup() {
  const tiedTo = vi.fn<OwnAccounts['tiedTo']>(() => Promise.resolve([]));
  let now = 0;
  const ask = askTiedTo({ tiedTo } as Partial<OwnAccounts> as OwnAccounts, () => now);
  return { tiedTo, ask, wait: (ms: number) => (now += ms) };
}

it('asks the sign-in server once for a sign-in, and again after a few minutes', async () => {
  const { tiedTo, ask, wait } = setup();
  await Promise.all([ask(CLAIMS), ask(CLAIMS)]);
  expect(tiedTo).toHaveBeenCalledOnce();
  wait(6 * 60_000);
  await ask(CLAIMS);
  expect(tiedTo).toHaveBeenCalledTimes(2);
});

it.each([
  ['a new session', { session: 's-2' }],
  ['a new sign-in in the same session', { authTime: 200 }],
  ['another account', { subject: 'ben' }],
])('never answers %s from an older one', async (_case, change) => {
  const { tiedTo, ask } = setup();
  await ask(CLAIMS);
  tiedTo.mockResolvedValue(['north-sso']);
  expect(await ask({ ...CLAIMS, ...change })).toEqual(['north-sso']);
});

it('keeps nothing for a token that does not say which sign-in it is from', async () => {
  const { tiedTo, ask } = setup();
  await ask({ subject: 'ada', emailVerified: true });
  await ask({ subject: 'ada', emailVerified: true });
  expect(tiedTo).toHaveBeenCalledTimes(2);
});

it('refuses while the sign-in server does not answer, and keeps no such answer', async () => {
  const { tiedTo, ask } = setup();
  tiedTo.mockRejectedValueOnce(new AccountsFault('status', { step: 'links', status: 500 }));
  await expect(ask(CLAIMS)).rejects.toMatchObject({ code: 'auth_unavailable' });
  expect(await ask(CLAIMS)).toEqual([]);
});

it('cannot tell without an account client', async () => {
  expect(await askTiedTo(undefined)(CLAIMS)).toBeUndefined();
});
