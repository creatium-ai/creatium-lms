import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { watchSignIn } from '../../invite/_ui/__tests__/create-password-kit';
import { checkCode, sendCode } from '../actions';
import Missing from '../../sign-up/not-found';
import StartPage, { generateMetadata } from '../../sign-up/page';
import OldPage from '../page';
import { slugFromName } from '../slug';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
const kept = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock('next/headers', () => ({
  cookies: async () => kept,
  headers: async () => new Headers({ 'x-forwarded-for': '192.0.2.1, 203.0.113.8' }),
}));

const API = 'https://api.example.org/company-sign-up';
const ID = '9d2e15bd-bb7b-45af-a10a-e53458983a3d';
const PROOF = ['p', 'A'.repeat(42)].join('');
const SECOND = '568ad34b-36ec-46d2-a357-22e2da62009b';
const EMAIL = 'ria@example.org';
const TYPED = ['Cloud', 'Grove', '47'].join(' ');
const send = vi.fn<typeof fetch>();
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const fail = (status: number, code: string, path?: string) =>
  Response.json({ error: { code, details: path ? [{ path }] : [] } }, { status });

let passwordRequired = false;

beforeEach(() => {
  passwordRequired = false;
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  send.mockImplementation(async (url, options) => {
    if (url === API) {
      return Response.json(
        options?.method === 'POST' ? { id: ID } : { enabled: true, passwordRequired },
      );
    }
    if (url === `${API}/check`) {
      return Response.json({ proof: PROOF });
    }
    if (url === `${API}/confirm`) {
      return Response.json({ ok: true });
    }
    const slug = new URL(String(url)).searchParams.get('slug');
    return Response.json({ slug: slug === 'river-mill' ? 'river-mill-2' : slug });
  });
});
afterEach(() => {
  cleanup();
  send.mockReset();
  kept.set.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const title = () => screen.getByRole('heading', { level: 1 });
const alert = async (words: RegExp) =>
  waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(words));

async function details() {
  renderInTheme(await StartPage());
  type('Company name', 'River Mill');
  type('Work email', EMAIL);
  await screen.findByText('learn.example.org/river-mill-2');
}

async function toCode() {
  await details();
  await click('Continue');
  await screen.findByLabelText('Code');
}

async function toPassword() {
  await toCode();
  type('Code', '012345');
  await screen.findByLabelText('New password');
}

const posts = () => send.mock.calls.filter(([, options]) => options?.method === 'POST');
const paths = () => posts().map(([url]) => String(url).slice(API.length));
const bodies = () => posts().map(([, options]) => JSON.parse(String(options?.body)));

describe('a company starting on its own', () => {
  it.each([
    ['COMPANY_SIGN_UP', undefined],
    ['COMPANY_SIGN_UP', 'false'],
    ['COMPANY_SIGN_UP', '1'],
    ['COMPANY_ADDRESSES', 'false'],
  ])('has no page or actions with %s set to %s', async (name, flag) => {
    vi.stubEnv(name, flag);
    await expect(StartPage()).rejects.toThrow('NEXT_NOT_FOUND');
    expect((await generateMetadata()).title).toContain('Page not found');
    expect((await sendCode({ name: 'River', slug: 'river', email: EMAIL })).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps links to the old address working', () => {
    expect(() => OldPage()).toThrow('NEXT_REDIRECT /sign-up');
  });

  it('also shows the centred missing page when the API did not register sign-up', async () => {
    send.mockResolvedValueOnce(fail(404, 'not_found'));
    await expect(StartPage()).rejects.toThrow('NEXT_NOT_FOUND');
    renderInTheme(<Missing />);
    expect(screen.getByRole('main').textContent).toContain('This page does not exist');
  });

  it('uses a centred retry message when availability could not be checked', async () => {
    send.mockRejectedValueOnce(new Error('unavailable'));
    renderInTheme(await StartPage());
    expect(screen.getByRole('main').textContent).toContain('Try again');
    expect(screen.queryByLabelText('Company name')).toBeNull();
  });

  it('never forwards an extra password or code in the first two actions', async () => {
    const request = { name: 'Grove', slug: 'grove', email: EMAIL };
    expect((await sendCode({ ...request, password: TYPED })).ok).toBe(false);
    expect((await sendCode({ ...request, code: '123456' })).ok).toBe(false);
    expect((await checkCode({ id: ID, code: '123456', password: TYPED }, request)).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('asks for two things, and reads each new screen from its heading', async () => {
    await details();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(title().textContent).toBe('Sign up');
    expect(title()).not.toBe(document.activeElement);
    await click('Continue');
    await waitFor(() => expect(title().textContent).toBe('Check your email'));
    expect(title()).toBe(document.activeElement);
    // The same words for an email that has an account.
    expect(screen.getByText(/^We sent a code to/).textContent).toContain(EMAIL);
    expect(screen.queryByText(/sign-in link/)).toBeNull();
    expect(field('Code').autocomplete).toBe('one-time-code');
    expect(bodies()).toEqual([{ name: 'River Mill', email: EMAIL, slug: 'river-mill-2' }]);
  });

  it('sends a pasted code by itself, and takes a password as an extra', async () => {
    const signIn = watchSignIn();
    try {
      await toCode();
      type('Code', ' 012 345 ');
      await screen.findByLabelText('New password');
      expect(title()).toBe(document.activeElement);
      expect(bodies().at(-1)).toEqual({ id: ID, code: '012345' });
      expect(screen.getByText('Optional. An email code works too.')).toBeTruthy();
      expect(screen.queryByText(/authenticator|two-step/i)).toBeNull();
      type('New password', TYPED);
      const signInPass = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');
      send.mockResolvedValueOnce(Response.json({ ok: true, signInPass }));
      await click('Save password');
      await waitFor(() => expect(signIn.asked).toHaveLength(1));
      expect(signIn.asked[0]).toEqual({
        action: '/auth/sign-in',
        method: 'post',
        fields: { returnTo: '/admin', email: EMAIL, signInPass },
      });
      expect(bodies().at(-1)).toEqual({ id: ID, proof: PROOF, password: TYPED });
      const kept = document.body.innerHTML + document.cookie + location.href;
      expect(kept).not.toContain(TYPED);
      expect(kept).not.toContain(PROOF);
      expect(localStorage.length + sessionStorage.length).toBe(0);
      for (const [, options] of posts()) {
        const headers = new Headers(options?.headers);
        expect(headers.get('x-forwarded-for')).toBe('203.0.113.8');
        expect(headers.has('authorization')).toBe(false);
        expect(options).toMatchObject({ cache: 'no-store', redirect: 'error' });
      }
    } finally {
      signIn.stop();
    }
  });

  it('makes the company with no password when it is skipped', async () => {
    const signIn = watchSignIn();
    try {
      await toPassword();
      type('New password', TYPED);
      await click('Skip for now');
      await waitFor(() => expect(signIn.asked).toHaveLength(1));
      expect(signIn.asked[0]?.fields).toEqual({ returnTo: '/admin', email: EMAIL });
      expect(bodies().at(-1)).toEqual({ id: ID, proof: PROOF });
    } finally {
      signIn.stop();
    }
  });

  it.each([
    ['with a pass', { signInPass: 'example.sign.in.pass' }],
    ['without one', {}],
  ])('signs in someone who has an account, %s, and asks for no password', async (_name, pass) => {
    const signIn = watchSignIn();
    try {
      await toCode();
      send.mockResolvedValueOnce(Response.json({ existing: true, ...pass }));
      type('Code', '012345');
      await waitFor(() => expect(signIn.asked).toHaveLength(1));
      // The company they typed waits in a cookie that only the server reads.
      const wanted = { name: 'River Mill', slug: 'river-mill-2', email: EMAIL };
      const [, value, options] = kept.set.mock.lastCall as [string, string, object];
      expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toEqual(wanted);
      expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/sign-up' });
      expect(signIn.asked[0]?.fields).toEqual({ returnTo: '/sign-up/open', email: EMAIL, ...pass });
      expect(screen.getByText(/^You already have an account/)).toBeTruthy();
      expect(screen.queryByLabelText('New password')).toBeNull();
      expect(paths()).toEqual(['', '/check']);
    } finally {
      signIn.stop();
    }
  });

  it('cannot be skipped where nobody could sign in with a code', async () => {
    passwordRequired = true;
    await toPassword();
    expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull();
    expect(screen.queryByText(/optional/i)).toBeNull();
  });

  it('says what to do with a short password without sending it', async () => {
    await toPassword();
    type('New password', 'short');
    await click('Save password');
    await alert(/./);
    expect(field('New password')).toBe(document.activeElement);
    expect(paths()).toEqual(['', '/check']);
  });

  it('keeps the wrong code in view, and clears it once a new one is sent', async () => {
    await toCode();
    send.mockResolvedValueOnce(fail(400, 'validation_failed', 'body.code'));
    type('Code', '999999');
    await alert(/not right/);
    expect(field('Code')).toBe(document.activeElement);
    expect(field('Code').getAttribute('aria-invalid')).toBe('true');
    send.mockResolvedValueOnce(Response.json({ id: SECOND }));
    await click('Send a new code');
    await waitFor(() => expect(screen.getByText('A new code is on its way.')).toBeTruthy());
    expect(field('Code').value).toBe('');
    type('Code', '000731');
    await screen.findByLabelText('New password');
    expect(bodies().at(-1)).toEqual({ id: SECOND, code: '000731' });
  });

  it('asks for a new code when the last step took too long', async () => {
    await toPassword();
    send.mockResolvedValueOnce(fail(400, 'validation_failed', 'body.proof'));
    await click('Skip for now');
    await alert(/took too long/);
    expect(title().textContent).toBe('Check your email');
  });

  it('shows an example in every empty field, beside its label', async () => {
    renderInTheme(await StartPage());
    expect(field('Company name').placeholder).toBe('Your company');
    expect(field('Work email').placeholder).toBe('you@company.com');
    cleanup();
    await toPassword();
    expect(field('New password').placeholder).toBe('Create a password');
  });

  it.each([
    ['the address in the text', () => click(`Use another email, ${EMAIL}`)],
    ["the browser's Back", async () => void fireEvent.popState(window)],
  ])('goes back for another email with %s and sends the code there', async (_name, goBack) => {
    await toCode();
    await goBack();
    expect(title()).toBe(document.activeElement);
    type('Work email', 'jo@example.org');
    await click('Continue');
    await screen.findByLabelText('Code');
    expect(bodies().at(-1)).toMatchObject({ email: 'jo@example.org', slug: 'river-mill-2' });
  });

  it.each([
    ['companies', /No more companies/],
    ['another', /try again/i],
    [undefined, /try again/i],
  ] as const)('names a company cap only when the conflict does (%s)', async (path, expected) => {
    await toPassword();
    type('New password', TYPED);
    send.mockResolvedValueOnce(fail(409, 'conflict', path));
    await click('Save password');
    await alert(expected);
    expect(field('New password').value).toBe(TYPED);
  });

  it('opens the address field when asked, and offers a free one', async () => {
    await details();
    await click('Change the address');
    const address = field('Company address');
    expect(address).toBe(document.activeElement);
    fireEvent.change(address, { target: { value: 'start' } });
    await click((await screen.findByRole('button', { name: 'Use start-2' })).textContent ?? '');
    expect(address.value).toBe('start-2');
    expect(address).toBe(document.activeElement);
    type('Company name', 'River Mill East');
    await click('Continue');
    expect(bodies()).toEqual([{ name: 'River Mill East', email: EMAIL, slug: 'start-2' }]);
  });

  it('returns to the details when the address was taken meanwhile', async () => {
    await toPassword();
    send.mockResolvedValueOnce(fail(409, 'conflict', 'body.slug'));
    send.mockResolvedValueOnce(Response.json({ slug: 'river-mill-3' }));
    await click('Skip for now');
    await alert(/taken/);
    expect(field('Company address').getAttribute('aria-invalid')).toBe('true');
    await userEvent.click(await screen.findByRole('button', { name: 'Use river-mill-3' }));
    expect(field('Company address').getAttribute('aria-invalid')).toBeNull();
    expect(field('Company name').value).toBe('River Mill');
  });

  it('leaves no extra Back step behind "Use another email"', async () => {
    await details();
    const back = vi.spyOn(history, 'back');
    for (const times of [1, 2]) {
      await click('Continue');
      await screen.findByRole('button', { name: `Use another email, ${EMAIL}` });
      await click(`Use another email, ${EMAIL}`);
      expect(title().textContent).toBe('Sign up');
      expect(back).toHaveBeenCalledTimes(times);
    }
    back.mockRestore();
  });

  it('goes back once the new email is sent when Back is pressed meanwhile', async () => {
    await details();
    await click('Continue');
    await screen.findByRole('button', { name: 'Send a new code' });
    let answer: (response: Response) => void = () => undefined;
    send.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    const steps = vi.spyOn(history, 'pushState');
    window.dispatchEvent(new PopStateEvent('popstate'));
    // The step Back took away is there again, so another Back stays on the page too.
    expect(steps).toHaveBeenCalledOnce();
    expect(title().textContent).toBe('Check your email');
    answer(Response.json({ id: SECOND }));
    await waitFor(() => expect(title().textContent).toBe('Sign up'));
    expect(field('Work email').value).toBe(EMAIL);
    steps.mockRestore();
  });

  it('says when to wait and when to try again', async () => {
    await details();
    send.mockResolvedValueOnce(fail(429, 'too_many_requests'));
    await click('Continue');
    await alert(/wait a minute/i);
    send.mockRejectedValueOnce(new Error('private'));
    await click('Continue');
    await alert(/did not work this time/i);
  });
});

it.each([
  ['  Café  &   Mill ', 'cafe-mill'],
  ['Start', 'start-2'],
  ['AI', 'ai-team'],
  ['森', 'company'],
  ['X'.repeat(39) + ' Nest', 'x'.repeat(39)],
])('suggests a valid address for %s', (name, slug) => {
  expect(slugFromName(name)).toBe(slug);
});

it('never suggests a reserved or malformed address for any site route', () => {
  for (const path of RESERVED_COMPANY_SLUGS) {
    expect(CompanySlug.safeParse(slugFromName(path)).success, path).toBe(true);
  }
});
