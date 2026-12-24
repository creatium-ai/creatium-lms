import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { watchSignIn } from '../../invite/_ui/__tests__/create-password-kit';
import { sendCode } from '../actions';
import Missing from '../not-found';
import StartPage, { generateMetadata } from '../page';
import { slugFromName } from '../slug';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '192.0.2.1, 203.0.113.8' }),
}));

const API = 'https://api.example.org/company-sign-up';
const ID = '9d2e15bd-bb7b-45af-a10a-e53458983a3d';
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

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  send.mockImplementation(async (url, options) => {
    if (url === API) {
      return Response.json(
        options?.method === 'POST' ? { id: ID } : { enabled: true, passwordRequired: true },
      );
    }
    if (url === API + '/confirm') {
      return Response.json({ ok: true });
    }
    const slug = new URL(String(url)).searchParams.get('slug');
    return Response.json({ slug: slug === 'river-mill' ? 'river-mill-2' : slug });
  });
});
afterEach(() => {
  cleanup();
  send.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function details() {
  renderInTheme(await StartPage());
  type('Company name', 'River Mill');
  type('Work email', EMAIL);
  type('Password', TYPED);
  await waitFor(() => expect(field('Company address').value).toBe('river-mill-2'));
}

async function verify() {
  await details();
  await click('Send code');
  await screen.findByLabelText('6-digit code');
  type('6-digit code', '012345');
}

const posts = () => send.mock.calls.filter(([, options]) => options?.method === 'POST');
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
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('never forwards an extra password or code in the first action', async () => {
    const request = { name: 'Grove', slug: 'grove', email: EMAIL };
    expect((await sendCode({ ...request, password: TYPED })).ok).toBe(false);
    expect((await sendCode({ ...request, code: '123456' })).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['companies', /cannot accept any more companies/i],
    ['another', /try again/i],
    [undefined, /try again/i],
  ] as const)(
    'identifies a company cap only when the conflict names it (%s)',
    async (path, expected) => {
      await verify();
      send.mockResolvedValueOnce(fail(409, 'conflict', path));
      await click('Create company');
      expect(screen.getByRole('alert').textContent).toMatch(expected);
      expect(field('6-digit code').value).toBe('012345');
    },
  );

  it('announces an alternative to an edited, reserved address without moving focus', async () => {
    renderInTheme(await StartPage());
    const user = userEvent.setup();
    await user.type(field('Company name'), 'River Grove');
    expect(document.activeElement).toBe(field('Company name'));
    const address = field('Company address');
    await user.clear(address);
    await user.type(address, 'start');
    const alternative = await screen.findByRole('button', { name: 'Use start-2' });
    expect(document.activeElement).toBe(address);
    expect(address.value).toBe('start');
    expect(screen.getByRole('status').textContent).toContain('start-2');
    expect(send.mock.calls.at(-1)?.[0]).toBe(API + '/address?slug=start-2');
    await user.click(alternative);
    expect(document.activeElement).toBe(address);
    expect(address.value).toBe('start-2');
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('returns to the same details when the address is taken during confirmation', async () => {
    await verify();
    send.mockResolvedValueOnce(fail(409, 'conflict', 'body.slug'));
    send.mockResolvedValueOnce(Response.json({ slug: 'river-mill-3' }));
    await click('Create company');
    expect(field('Company address').getAttribute('aria-invalid')).toBe('true');
    const alternative = await screen.findByRole('button', { name: 'Use river-mill-3' });
    expect(screen.getAllByText(/This address is taken/)).toHaveLength(1);
    await userEvent.click(alternative);
    expect(field('Company address').value).toBe('river-mill-3');
    expect(field('Company address').getAttribute('aria-invalid')).toBeNull();
    expect(field('Password').value).toBe(TYPED);
    await click('Send code');
    expect(bodies().at(-1)).toEqual({ name: 'River Mill', email: EMAIL, slug: 'river-mill-3' });
  });

  it('makes an editable, available address and keeps a deliberate edit across name changes', async () => {
    await details();
    expect(screen.getByText('https://learn.example.org/river-mill-2')).toBeTruthy();
    type('Company address', 'north-shore');
    type('Company name', 'River Mill East');
    expect(field('Company address').value).toBe('north-shore');
    await click('Send code');
    expect(bodies()).toEqual([{ name: 'River Mill East', email: EMAIL, slug: 'north-shore' }]);
  });

  it('posts the pass from confirmation with the email and admin destination', async () => {
    const signIn = watchSignIn();
    try {
      await verify();
      const signInPass = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');
      send.mockResolvedValueOnce(Response.json({ ok: true, signInPass }));
      await click('Create company');
      await waitFor(() =>
        expect(signIn.asked).toEqual([
          {
            action: '/auth/sign-in',
            method: 'post',
            fields: { returnTo: '/admin', email: EMAIL, signInPass },
          },
        ]),
      );
      expect(window.localStorage.length).toBe(0);
      expect(window.sessionStorage.length).toBe(0);
      expect(document.cookie).not.toContain(signInPass);
    } finally {
      signIn.stop();
    }
  });

  it('resends without the password and posts only the email and destination without a pass', async () => {
    const signIn = watchSignIn();
    try {
      await verify();
      expect(screen.queryByLabelText('Password')).toBeNull();
      expect(JSON.stringify(send.mock.calls)).not.toContain(TYPED);
      send.mockResolvedValueOnce(Response.json({ id: SECOND }));
      await click('Send a new code');
      expect(field('6-digit code').value).toBe('');
      expect(bodies()).toEqual(
        Array(2).fill({ name: 'River Mill', email: EMAIL, slug: 'river-mill-2' }),
      );
      type('6-digit code', '000731');
      await click('Create company');
      await waitFor(() =>
        expect(signIn.asked).toEqual([
          {
            action: '/auth/sign-in',
            method: 'post',
            fields: { returnTo: '/admin', email: EMAIL },
          },
        ]),
      );
      expect(bodies().at(-1)).toEqual({ id: SECOND, code: '000731', password: TYPED });
      expect(document.body.innerHTML).not.toContain(TYPED);
      expect(window.localStorage.length).toBe(0);
      expect(window.sessionStorage.length).toBe(0);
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

  it('lets the person change their email and request a code for the corrected address', async () => {
    await verify();
    await click('Change email');
    expect(document.activeElement).toBe(field('Work email'));
    type('Work email', 'jo@example.org');
    await click('Send code');
    expect(field('6-digit code').value).toBe('');
    expect(bodies().at(-1)).toEqual({
      name: 'River Mill',
      email: 'jo@example.org',
      slug: 'river-mill-2',
    });
  });

  it('keeps the code step open after a wrong or expired code and a service outage', async () => {
    await verify();
    send.mockResolvedValueOnce(fail(400, 'validation_failed', 'body.code'));
    await click('Create company');
    expect(field('6-digit code').getAttribute('aria-invalid')).toBe('true');
    type('6-digit code', '712301');
    send.mockResolvedValueOnce(fail(503, 'auth_unavailable'));
    await click('Create company');
    expect(screen.getByRole('alert').textContent).toMatch(/try again/i);
    expect(field('6-digit code').value).toBe('712301');
    expect(bodies().at(-1)).toEqual({ id: ID, code: '712301', password: TYPED });
  });

  it('keeps a place to try again without a new code until the password is accepted', async () => {
    const signIn = watchSignIn();
    try {
      await verify();
      send.mockResolvedValueOnce(fail(400, 'validation_failed', 'body.password'));
      await click('Create company');
      type('Password', TYPED + '!');
      await click('Create company');
      await waitFor(() => expect(signIn.asked).toHaveLength(1));
      expect(bodies().at(-1)).toEqual({ id: ID, code: '012345', password: TYPED + '!' });
      expect(posts().map(([url]) => url)).toEqual([API, API + '/confirm', API + '/confirm']);
    } finally {
      signIn.stop();
    }
  });

  it('offers a replacement password without requesting another code', async () => {
    await verify();
    send.mockResolvedValueOnce(fail(400, 'validation_failed', 'body.password'));
    await click('Create company');
    expect(document.activeElement).toBe(field('Password'));
    expect(field('6-digit code').value).toBe('012345');
    type('Password', TYPED + '!');
    send.mockResolvedValueOnce(fail(429, 'too_many_requests'));
    await click('Create company');
    expect(screen.getByRole('alert').textContent).toMatch(/wait/i);
    expect(bodies().at(-1)).toEqual({ id: ID, code: '012345', password: TYPED + '!' });
    expect(posts().map(([url]) => url)).toEqual([API, API + '/confirm', API + '/confirm']);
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
