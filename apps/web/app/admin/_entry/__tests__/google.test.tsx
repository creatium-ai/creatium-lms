import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { readGoogle } from '../../../_api/google-sign-in';
import { offersGoogle } from '../../../_auth/google';
import { keptSignInWays } from '../../../_auth/kept-sign-in-ways';
import type { SignInWays } from '../../../_auth/sign-in-ways';
import GoogleProblemPage from '../../../auth/google/problem/page';
import { InviteScreen } from '../../../invite/_ui/InviteScreen';
import { signInPage } from '../state-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_auth/kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));
vi.mock('../../../_api/google-sign-in', () => ({ readGoogle: vi.fn() }));

const NAME = 'Continue with Google';
const ON = { clientId: 'fake-client', authorizeUrl: 'https://google.example.test/authorize' };
const WAYS: SignInWays = { kind: 'known', password: true, signInPass: true, providers: [] };
const SSO = { alias: 'okta-main', label: 'Company SSO' };
const button = () => screen.queryByRole<HTMLButtonElement>('button', { name: NAME });

// Later each time, past the minute an answer is kept.
let now = Date.now();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  now += 3_600_000;
  vi.setSystemTime(now);
  resetNavigation('/sign-in');
  vi.mocked(readGoogle).mockResolvedValue(ON);
  vi.mocked(keptSignInWays).mockResolvedValue(WAYS);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const open = (ownSignIn = false) =>
  act(async () => {
    renderInTheme(await signInPage(true, undefined, { ownSignIn }));
  });
const sentBy = (of: HTMLButtonElement | null) =>
  Object.fromEntries(new FormData(of?.form as HTMLFormElement));

describe('"Continue with Google"', () => {
  it('stands under the email, after one "or", and sends nothing that was typed', async () => {
    vi.mocked(keptSignInWays).mockResolvedValue({ ...WAYS, providers: [SSO] });
    await open();
    expect(screen.getAllByText('or')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'SSO' })).toBeTruthy();
    const form = button()?.form;
    expect([form?.getAttribute('action'), form?.method]).toEqual(['/auth/google', 'post']);
    expect(sentBy(button())).toEqual({ returnTo: '/sign-in' });
  });

  it.each([
    ['nobody set it up', null, WAYS],
    ['the sign-in server takes no pass', ON, { ...WAYS, signInPass: undefined }],
    ['the sign-in server does not answer', ON, { kind: 'unknown' }],
    [
      'Google is set up in Keycloak',
      ON,
      { ...WAYS, providers: [{ alias: 'google', label: 'Google' }] },
    ],
  ])('is not there when %s', async (_why, google, ways) => {
    vi.mocked(readGoogle).mockResolvedValue(google);
    vi.mocked(keptSignInWays).mockResolvedValue(ways as SignInWays);
    await open();
    expect(button()).toBeNull();
  });

  it('is not there on the page of a company with a sign-in of its own', async () => {
    await open(true);
    expect(button()).toBeNull();
  });

  it('is on the page of an invite, with the invite', async () => {
    resetNavigation('/invite/abc');
    await act(async () => {
      renderInTheme(
        <InviteScreen
          opened={{
            kind: 'open',
            invite: {
              organisationName: 'North School',
              email: 'kim@example.com',
              landing: '/',
              account: 'needs_password',
              passwordOptional: true,
            },
          }}
          brand={{ name: 'LMS', picture: null }}
          signInPath="/auth/sign-in"
          joinPath="/invite/abc/join"
          google={{ token: 'abc', offered: offersGoogle() }}
          join={vi.fn()}
        />,
      );
    });
    expect(sentBy(button())).toEqual({
      returnTo: '/invite/abc/join',
      from: '/invite/abc',
      invite: 'abc',
    });
  });
});

describe('the page about a problem', () => {
  const show = async (searchParams: Record<string, string>) =>
    renderInTheme(await GoogleProblemPage({ searchParams: Promise.resolve(searchParams) }));

  it('says what is wrong and leads back', async () => {
    await show({ reason: 'use_email', from: '/north-school' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Use your email instead');
    expect(screen.getByRole('link', { name: 'Go back' }).getAttribute('href')).toBe(
      '/north-school',
    );
    expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
  });

  it('offers signing up only where that is possible', async () => {
    vi.stubEnv('COMPANY_ADDRESSES', 'true');
    vi.stubEnv('COMPANY_SIGN_UP', 'true');
    await show({ reason: 'no_account', from: '/sign-in' });
    expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/sign-up');
  });

  it('never leads to another site, and knows no reason but its own', async () => {
    await show({ reason: '<b>x</b>', from: 'https://evil.example.test/' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('That did not work');
    expect(screen.getByRole('link', { name: 'Go back' }).getAttribute('href')).toBe('/');
  });
});
