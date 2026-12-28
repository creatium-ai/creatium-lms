import { act, cleanup, createEvent, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { FailureCode } from '../../../_api/call';
import { signUpStatus } from '../../../_api/company-sign-up';
import { loadMe } from '../../../_api/me';
import { keptSignInWays } from '../../../_auth/kept-sign-in-ways';
import type { SignInWays } from '../../../_auth/sign-in-ways';
import { LEARNER_HOME } from '../../../(learner)/_ui/routes';
import SiteSignInPage from '../../../sign-in/page';
import SignUpPage from '../../sign-up/page';
import { signInPage, stateScreen } from '../state-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/company-sign-up', () => ({ signUpStatus: vi.fn() }));
vi.mock('../../../_auth/kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));

const OPEN = { enabled: true, passwordRequired: false } as const;
const closed = (code: FailureCode, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;
const GOOGLE = { alias: 'google', label: 'Google' };
const COMPANY = { alias: 'okta-main', label: 'Company SSO' };

async function openSignIn(ways: SignInWays) {
  vi.mocked(keptSignInWays).mockResolvedValue(ways);
  await act(async () => {
    renderInTheme(await stateScreen({ kind: 'signed_out', requestId: null }));
  });
}

/** What this button sends, and how: only a GET puts it in the address. */
function pressed(name: string, method = 'get'): URL {
  const button = screen.getByRole<HTMLButtonElement>('button', { name });
  const form = button.form as HTMLFormElement;
  const sent = new URL(form.getAttribute('action') ?? '', 'http://lms.test');
  new FormData(form, button).forEach((value, key) => sent.searchParams.set(key, String(value)));
  expect(form.method).toBe(method);
  return sent;
}

beforeEach(() => {
  resetNavigation('/admin/people');
  vi.mocked(signUpStatus).mockResolvedValue(closed('not_found', 404));
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("an install's own words", () => {
  const known: SignInWays = { kind: 'known', password: true, providers: [] };
  const page = () => screen.getByRole('main').textContent;

  it.each([false, true])('take the place of the usual ones (learner: %s)', async (learner) => {
    vi.stubEnv('LMS_SIGN_IN_TITLE', ' Welcome to <b>North</b> ');
    vi.stubEnv('LMS_SIGN_IN_TEXT', 'Training for our stores');
    vi.mocked(keptSignInWays).mockResolvedValue(known);
    await act(async () => {
      renderInTheme(await signInPage(learner));
    });
    expect(page()).toContain('Welcome to <b>North</b>');
    expect(page()).toContain('Training for our stores');
    expect(page()).not.toMatch(/Welcome back|keep learning|in one place/);
  });

  it('can be only one of the two', async () => {
    vi.stubEnv('LMS_SIGN_IN_TITLE', '  ');
    vi.stubEnv('LMS_SIGN_IN_TEXT', 'Training for our stores');
    await openSignIn(known);
    expect(page()).toContain('Welcome back');
    expect(page()).toContain('Training for our stores');
  });
});

describe('the admin sign-in page', () => {
  it('sends the email on, and comes back to the page the person wanted', async () => {
    await openSignIn({ kind: 'known', password: true, providers: [] });
    screen.getByLabelText<HTMLInputElement>('Work email').value = 'asha@example.com';
    const sent = pressed('Continue', 'post');
    expect(sent.pathname).toBe('/auth/sign-in');
    expect(Object.fromEntries(sent.searchParams)).toEqual({
      returnTo: '/admin/people',
      email: 'asha@example.com',
    });
  });

  it('says it under the field when what was typed is no email, and sends nothing', async () => {
    await openSignIn({ kind: 'known', password: true, providers: [] });
    const email = screen.getByLabelText<HTMLInputElement>('Work email');
    const form = email.form!;
    const goesOn = (): boolean => {
      const submit = createEvent.submit(form);
      fireEvent(form, submit);
      return !submit.defaultPrevented;
    };
    // The browser's own message would lie over the button.
    expect(form.noValidate).toBe(true);
    fireEvent.change(email, { target: { value: 'not-an-email' } });
    expect(goesOn()).toBe(false);
    expect(screen.getByRole('alert').textContent).toMatch(/not an email address/);
    expect(document.activeElement).toBe(email);
    fireEvent.change(email, { target: { value: 'asha@example.com' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(goesOn()).toBe(true);
  });

  it('goes straight to Google or the company sign-in, and leaves a typed email out', async () => {
    await openSignIn({ kind: 'known', password: true, providers: [GOOGLE, COMPANY] });
    screen.getByLabelText<HTMLInputElement>('Work email').value = 'asha@example.com';
    const returnTo = '/admin/people';
    expect(Object.fromEntries(pressed('Google').searchParams)).toEqual({
      returnTo,
      provider: 'google',
    });
    expect(Object.fromEntries(pressed('SSO').searchParams)).toEqual({
      returnTo,
      provider: 'okta-main',
    });
  });

  it('says that it sends a code where Keycloak emails one', async () => {
    await openSignIn({ kind: 'known', password: true, emailCode: true, providers: [GOOGLE] });
    const email = screen.getByLabelText<HTMLInputElement>(
      'Enter your email and we’ll send a code.',
    );
    email.value = 'asha@example.com';
    expect(pressed('Send code', 'post').searchParams.get('email')).toBe('asha@example.com');
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('lets anybody use their password before a code is sent, with the email they typed', async () => {
    const codes = { password: true, emailCode: true, passwordFirst: true } as const;
    await openSignIn({ kind: 'known', providers: [], ...codes });
    screen.getByLabelText<HTMLInputElement>(/we’ll send a code/).value = 'asha@example.com';
    expect(Object.fromEntries(pressed('Use your password', 'post').searchParams)).toEqual({
      returnTo: '/admin/people',
      email: 'asha@example.com',
      usePassword: '1',
    });
    // Enter in the email field presses the first button of the form.
    expect(screen.getAllByRole('button')[0]?.textContent).toBe('Send code');
  });

  it.each([
    ['a server that would mail a code all the same', { password: true, emailCode: true }],
    ['a server without passwords', { password: false, emailCode: true, passwordFirst: true }],
    ['a server that mails no codes', { password: true, passwordFirst: true }],
  ] as const)('offers no password first on %s', async (_why, ways) => {
    await openSignIn({ kind: 'known', providers: [], ...ways });
    expect(screen.queryByRole('button', { name: 'Use your password' })).toBeNull();
  });

  it('shows the email field while Keycloak has not answered', async () => {
    vi.mocked(keptSignInWays).mockReturnValue(new Promise(() => undefined));
    renderInTheme(await stateScreen({ kind: 'signed_out', requestId: null }));
    expect(screen.getByLabelText('Work email')).toBeTruthy();
    expect(pressed('Continue', 'post').pathname).toBe('/auth/sign-in');
  });

  it('wraps long company names and submits the one chosen by keyboard', async () => {
    const user = userEvent.setup();
    const providers = [
      { alias: 'staff', label: 'School of Arts and Sciences, Main Campus Staff' },
      { alias: 'students', label: 'School of Arts and Sciences, Main Campus Students' },
    ];
    await openSignIn({ kind: 'known', password: true, providers });
    const chosen: string[] = [];
    screen.getByRole('main').addEventListener('submit', (event) => {
      event.preventDefault();
      const button = event.submitter as HTMLButtonElement;
      chosen.push(String(new FormData(button.form!, button).get('provider')));
    });
    screen.getByRole('button', { name: 'Continue' }).focus();
    for (const { label } of providers) {
      await user.tab();
      const button = screen.getByRole('button', { name: label });
      expect(document.activeElement).toBe(button);
      const style = getComputedStyle(button);
      expect(style.whiteSpace).toBe('normal');
      expect(style.overflowWrap).toBe('anywhere');
      expect(style.height).toBe('auto');
      await user.keyboard('{Enter}');
    }
    expect(chosen).toEqual(['staff', 'students']);
  });

  it.each<SignInWays>([{ kind: 'known', password: true, providers: [] }, { kind: 'unknown' }])(
    'offers no other way to sign in that is not there: %j',
    async (ways) => {
      await openSignIn(ways);
      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
        'Continue',
      ]);
      expect(screen.queryByText('or')).toBeNull();
      // An empty form would still take up room in the card.
      expect(document.querySelectorAll('form')).toHaveLength(1);
    },
  );
});

describe('the way to an account of one’s own', () => {
  const foot = () => screen.getByRole('link', { name: /Sign up|Start setup/ }).parentElement;

  it.each([
    ['true', 'Don’t have an account? Sign up'],
    ['false', 'Setting up for the first time?'],
  ])('is worded for a phone by whether companies sign up here (%s)', async (on, words) => {
    vi.stubEnv('COMPANY_ADDRESSES', 'true');
    vi.stubEnv('COMPANY_SIGN_UP', on);
    await openSignIn({ kind: 'unknown' });
    expect(foot()?.textContent).toContain(words);
    expect(foot()?.textContent?.includes('Start setup')).toBe(on === 'false');
  });
});

describe('the sign-in page of the whole site', () => {
  it('shows the sign-in card, and comes back to find out where the person belongs', async () => {
    resetNavigation('/sign-in');
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    vi.mocked(keptSignInWays).mockResolvedValue({ kind: 'unknown' });
    const page = await SiteSignInPage();
    await act(async () => void renderInTheme(page));
    expect(pressed('Continue', 'post').searchParams.get('returnTo')).toBe('/sign-in');
  });

  it.each([
    ['an admin', signedInAs('admin'), '/admin'],
    ['a learner', signedInAs(), LEARNER_HOME],
  ])('leads %s who is signed in to their own home', async (_who, me, home) => {
    vi.mocked(loadMe).mockResolvedValue(me);
    await expect(SiteSignInPage()).rejects.toThrow(`NEXT_REDIRECT ${home}`);
  });
});

describe('the logo on the sign-in page', () => {
  it('shows the one for light pages, and leads to sign-up', async () => {
    vi.stubEnv('LMS_NAME', 'Example Academy');
    vi.stubEnv('LMS_LOGO', 'https://cdn.example.org/white.svg');
    vi.stubEnv('LMS_LOGO_ON_LIGHT', 'https://cdn.example.org/logo.svg');
    await openSignIn({ kind: 'unknown' });
    const logo = screen.getByRole('img', { name: 'Example Academy' });
    expect(logo.getAttribute('src')).toBe('https://cdn.example.org/logo.svg');
    expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe(
      '/admin/sign-up',
    );
  });

  it('writes the name out when the only logo is for dark pages', async () => {
    vi.stubEnv('LMS_NAME', 'Example Academy');
    vi.stubEnv('LMS_LOGO', 'https://cdn.example.org/white.svg');
    await openSignIn({ kind: 'unknown' });
    expect(screen.getByText('Example Academy')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('the sign-up page', () => {
  it('leads the first admin through sign-in to setup', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    renderInTheme(await SignUpPage());
    const sent = pressed('Start setup');
    expect([sent.pathname, sent.searchParams.get('returnTo')]).toEqual([
      '/auth/sign-in',
      '/admin/setup',
    ]);
    expect(screen.getByText(/Ask your administrator for an invite/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/admin');
  });

  it('leads a new company to its own sign-up where companies sign up by themselves', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    vi.mocked(signUpStatus).mockResolvedValue({ ok: true, data: OPEN });
    await expect(SignUpPage()).rejects.toThrow('NEXT_REDIRECT /sign-up');
  });

  it.each<[string, FailureCode, number]>([
    ['is off', 'not_found', 404],
    ['cannot be checked', 'unreachable', 0],
  ])('stays as it is when company sign-up %s', async (_name, code, status) => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    vi.mocked(signUpStatus).mockResolvedValue(closed(code, status));
    renderInTheme(await SignUpPage());
    expect(screen.getByRole('button', { name: 'Start setup' })).toBeTruthy();
  });

  it('sends nobody there who has a session already', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'not_registered' });
    vi.mocked(signUpStatus).mockResolvedValue({ ok: true, data: OPEN });
    renderInTheme(await SignUpPage());
    expect(screen.getByRole('button', { name: 'Start setup' })).toBeTruthy();
  });

  it('is not for a person who is signed in', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
    await expect(SignUpPage()).rejects.toThrow('NEXT_REDIRECT /admin');
  });
});
