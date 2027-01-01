import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe } from '../../../_api/me';
import { watchSignIn } from '../../../invite/_ui/__tests__/create-password-kit';
import CompanyPage from '../../page';
import { confirmJoin, requestJoin } from '../actions';
import JoinPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '192.0.2.1, 203.0.113.8' }),
}));
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({ kind: 'known', password: true, providers: [] }),
}));
const API = 'https://api.example.org/companies/north';
const ID = '9d2e15bd-bb7b-45af-a10a-e53458983a3d';
const SECOND = '568ad34b-36ec-46d2-a357-22e2da62009b';
const EMAIL = 'ria@example.org';
const COMPANY = { name: 'Example School', look: null, logo: null, signIn: null };
const props = { params: Promise.resolve({ company: 'north' }) };
const send = vi.fn<typeof fetch>();
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  resetNavigation('/north');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  send.mockImplementation(async (url) => {
    if (url === API) {
      return Response.json({ ...COMPANY, joinByDomain: true });
    }
    return Response.json({ id: ID });
  });
});
afterEach(() => {
  cleanup();
  send.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, '');
});

async function toCode(email = EMAIL) {
  renderInTheme(await JoinPage(props));
  type('Work email', email);
  await click('Send code');
  await screen.findByLabelText('Code');
}
const posts = () => send.mock.calls.filter(([, options]) => options?.method === 'POST');

describe('joining with a work email', () => {
  it('links only from the company that turned it on', async () => {
    await act(async () => {
      renderInTheme(await CompanyPage(props));
    });
    const link = screen.getByRole('link', { name: 'Join with a work email' });
    expect(link.getAttribute('href')).toBe('/north/join');
    cleanup();
    send.mockImplementation(async () => Response.json(COMPANY));
    await act(async () => {
      renderInTheme(await CompanyPage(props));
    });
    expect(screen.queryByRole('link', { name: /Join/ })).toBeNull();
    await expect(JoinPage(props)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('rejects bad addresses and extra fields without making a request', async () => {
    await requestJoin('../admin', { email: EMAIL });
    await requestJoin('north', { email: EMAIL, role: 'admin' });
    await confirmJoin('north', { id: ID, code: '1234567890', email: EMAIL });
    vi.stubEnv('COMPANY_ADDRESSES', 'false');
    await requestJoin('north', { email: EMAIL });
    await expect(JoinPage(props)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(send).not.toHaveBeenCalled();
  });

  it('explains invalid addresses and plus tags without checking either with the API', async () => {
    renderInTheme(await JoinPage(props));
    type('Work email', 'invalid');
    await click('Send code');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Enter your work email/);
    type('Work email', 'ria+mail@example.org');
    await click('Send code');
    expect((await screen.findByRole('alert')).textContent).toMatch(/plus tag/);
    expect(posts()).toEqual([]);
  });

  it('checks the code for the latest request and posts the pass to sign-in for that LMS', async () => {
    const signIn = watchSignIn();
    try {
      await toCode('ria@bücher.example');
      expect(field('Code').autocomplete).toBe('one-time-code');
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Check your email' }),
      );
      expect(screen.getByText(/If you can join/).textContent).toContain('ria@bücher.example');
      send.mockResolvedValueOnce(Response.json({ id: SECOND }));
      await click('Send a new code');
      await screen.findByText(/Check your inbox/);
      const signInPass = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');
      const email = 'ria@xn--bcher-kva.example';
      send.mockResolvedValueOnce(Response.json({ outcome: 'created', email, signInPass }));
      type('Code', ' 01234 56789 ');
      await click('Join');
      await waitFor(() => expect(signIn.asked).toHaveLength(1));
      expect(signIn.asked[0]).toEqual({
        action: '/auth/sign-in',
        method: 'post',
        fields: { returnTo: '/north', email, signInPass },
      });
      expect(posts().map(([url]) => url)).toEqual([
        API + '/join',
        API + '/join',
        API + '/join/confirm',
      ]);
      expect(JSON.parse(String(posts().at(-1)?.[1]?.body))).toEqual({
        id: SECOND,
        code: '0123456789',
      });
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

  it.each([
    ['invite', /Open your invite/],
    ['unavailable', /Ask your admin/],
    ['existing', /already in this LMS/],
  ] as const)('shows the next step after a right code (%s)', async (outcome, words) => {
    await toCode();
    send.mockResolvedValueOnce(Response.json({ outcome, email: EMAIL }));
    type('Code', '0000000000');
    await click('Join');
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByLabelText('Code')).toBeNull();
  });

  it('gives a retry after an incorrect code or a rate limit', async () => {
    await toCode();
    send.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'validation_failed', details: [{ path: 'body.code' }] } },
        { status: 400 },
      ),
    );
    type('Code', '0000000000');
    await click('Join');
    expect((await screen.findByRole('alert')).textContent).toMatch(/code is not right/);
    send.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'too_many_requests' } },
        { status: 429, headers: { 'Retry-After': '90' } },
      ),
    );
    await click('Send a new code');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Wait 2 minutes/);
    await click(`Use another email, ${EMAIL}`);
    expect(field('Work email').value).toBe(EMAIL);
  });
});
