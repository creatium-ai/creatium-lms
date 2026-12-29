import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { watchSignIn } from '../../invite/_ui/__tests__/create-password-kit';
import { offersGoogle } from '../../_auth/google';
import StartPage from '../../sign-up/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_auth/google', () => ({ offersGoogle: vi.fn() }));
const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers() }));

const API = 'https://api.example.org';
const TICKET = `eyJh.${'A'.repeat(43)}`;
const EMAIL = 'noa@example.com';
const send = vi.fn<typeof fetch>();
let answer: () => Response;

beforeEach(() => {
  resetNavigation('/sign-up');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('API_BASE_URL', API);
  vi.stubGlobal('fetch', send);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  const kept = { email: EMAIL, ticket: TICKET, name: 'River Mill' };
  const value = Buffer.from(JSON.stringify(kept)).toString('base64url');
  jar.get.mockImplementation((name: string) =>
    name === 'lms_google_company' ? { value } : undefined,
  );
  answer = () => Response.json({ kind: 'sign_in', email: EMAIL });
  send.mockImplementation(async (url) => {
    if (String(url).endsWith('/google-sign-in/company')) {
      return answer();
    }
    return String(url).includes('/address')
      ? Response.json({ slug: 'river-mill' })
      : Response.json({ enabled: true, passwordRequired: false });
  });
});
afterEach(() => {
  cleanup();
  send.mockReset();
  jar.set.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const show = (query: Record<string, string> = {}) =>
  act(async () => {
    renderInTheme(await StartPage({ searchParams: Promise.resolve(query) }));
  });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const asked = () => {
  const call = send.mock.calls.find(([url]) => String(url).endsWith('/company'));
  return JSON.parse(String(call?.[1]?.body)) as unknown;
};

it('has the button on the first screen, with the typed company but not the email', async () => {
  await show();
  fireEvent.change(screen.getByLabelText('Company name'), { target: { value: 'Oak Hill' } });
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: 'x@example.org' } });
  const { form } = screen.getByRole<HTMLButtonElement>('button', { name: 'Continue with Google' });
  expect(form?.getAttribute('action')).toBe('/auth/google');
  expect(Object.fromEntries(new FormData(form as HTMLFormElement))).toEqual({
    returnTo: '/',
    from: '/sign-up',
    signUp: '1',
    company: 'Oak Hill',
  });
});

it('asks only for the company once Google proved the email', async () => {
  const signIn = watchSignIn();
  await show({ google: '1' });
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Name your company');
  expect(screen.getByText(EMAIL)).toBeTruthy();
  expect(screen.queryByLabelText('Work email')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
  expect(document.body.innerHTML).not.toContain(TICKET);

  press('Continue');
  await waitFor(() => expect(signIn.asked).toHaveLength(1));
  signIn.stop();
  expect(signIn.asked[0]?.fields).toEqual({ returnTo: '/admin', email: EMAIL });
  expect(asked()).toEqual({ name: 'River Mill', slug: 'river-mill', ticket: TICKET });
  expect(jar.set).toHaveBeenCalledWith('lms_google_company', '', expect.anything());
});

it('starts again with Google when the ticket no longer counts', async () => {
  answer = () =>
    Response.json(
      { error: { code: 'validation_failed', details: [{ path: 'body.ticket' }] } },
      { status: 400 },
    );
  await show({ google: '1' });
  press('Continue');
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toMatch(/Continue with Google again/),
  );
  expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy();
});

it('starts empty without that step in the address', async () => {
  await show();
  expect(screen.getByLabelText<HTMLInputElement>('Company name').value).toBe('');
  expect(screen.getByLabelText('Work email')).toBeTruthy();
});
