import { beforeEach, expect, it, vi } from 'vitest';
import type { MeResult } from '../_api/me';
import { personWith, signedInAs } from '../../test/me';
import { navigation, resetNavigation } from '../../test/next-navigation';
import RootPage from '../page';

const loadMe = vi.hoisted(() => vi.fn<() => Promise<MeResult>>());
vi.mock('../_api/me', () => ({ loadMe }));
vi.mock('next/navigation', async () => (await import('../../test/next-navigation')).navigationMock);

const LEARNER = personWith();

async function sentTo(me: MeResult): Promise<unknown> {
  loadMe.mockResolvedValueOnce(me);
  await expect(RootPage()).rejects.toThrow('NEXT_REDIRECT');
  return navigation.redirect.mock.lastCall?.[0];
}

beforeEach(() => resetNavigation('/'));

it.each<[string, MeResult]>([
  ['nobody signed in', { kind: 'signed_out' }],
  ['an admin', signedInAs('admin')],
  ['a manager', signedInAs('manager')],
  [
    'someone whose admin role waits for a one-time code',
    { kind: 'ok', me: { ...LEARNER, adminNeedsCode: 'local' } },
  ],
  ['an API that does not answer', { kind: 'unavailable', reason: 'network' }],
])('opens the admin area for %s', async (_who, me) => {
  expect(await sentTo(me)).toBe('/admin');
});

it("opens the learner's home for someone with no admin access", async () => {
  expect(await sentTo(signedInAs())).toBe('/learner');
});
