import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeResult } from '../_api/me';
import { personWith, signedInAs } from '../../test/me';
import { navigation, resetNavigation } from '../../test/next-navigation';
import { frontPage } from '../_site/front-page';
import { GET } from '../route';

const loadMe = vi.hoisted(() => vi.fn<() => Promise<MeResult>>());
vi.mock('../_api/me', () => ({ loadMe }));
vi.mock('../_site/front-page', () => ({ frontPage: vi.fn(async () => new Response('front')) }));
vi.mock('next/navigation', async () => (await import('../../test/next-navigation')).navigationMock);

const LEARNER = personWith();

async function sentTo(me: MeResult): Promise<unknown> {
  loadMe.mockResolvedValueOnce(me);
  await expect(GET()).rejects.toThrow('NEXT_REDIRECT');
  return navigation.redirect.mock.lastCall?.[0];
}

beforeEach(() => resetNavigation('/'));
afterEach(() => vi.unstubAllEnvs());

it.each<[string, MeResult]>([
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

it('opens the sign-in of the whole site for a visitor, which leads each to their own home', async () => {
  expect(await sentTo({ kind: 'signed_out' })).toBe('/sign-in');
});

it("opens the learner's home for someone with no admin access", async () => {
  expect(await sentTo(signedInAs())).toBe('/learner');
});

describe('with the front page on', () => {
  beforeEach(() => vi.stubEnv('LMS_FRONT_PAGE', 'true'));

  it('shows it to a visitor', async () => {
    loadMe.mockResolvedValueOnce({ kind: 'signed_out' });
    expect(await (await GET()).text()).toBe('front');
  });

  it.each<[string, MeResult, string]>([
    ['an admin', signedInAs('admin'), '/admin'],
    ['a learner', signedInAs(), '/learner'],
    ['someone the API could not check', { kind: 'unavailable', reason: 'network' }, '/admin'],
    ['someone with no account here', { kind: 'not_registered' }, '/admin'],
  ])('sends %s on as before', async (_who, me, home) => {
    vi.mocked(frontPage).mockClear();
    expect(await sentTo(me)).toBe(home);
    expect(frontPage).not.toHaveBeenCalled();
  });
});

it.each([undefined, '', 'false', '1'])(
  'keeps the front page off for the setting %s',
  async (on) => {
    vi.stubEnv('LMS_FRONT_PAGE', on);
    expect(await sentTo({ kind: 'signed_out' })).toBe('/sign-in');
  },
);
