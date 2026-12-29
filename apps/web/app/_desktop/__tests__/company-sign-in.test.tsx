import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { loadMe } from '../../_api/me';
import DesktopSignIn from '../../[company]/desktop/[desktop]/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_auth/google', () => ({ offersGoogle: async () => true }));
vi.mock('../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({
    kind: 'known',
    emailCode: true,
    providers: [{ alias: 'school', label: 'School' }],
  }),
}));

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        name: 'Example School',
        look: null,
        logo: null,
        signIn: null,
      }),
    ),
  );
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(['1', 'admin'])('keeps the company sign-in choices for desktop %s', async (desktop) => {
  const path = '/pine/desktop/' + desktop;
  resetNavigation(path);
  const params = Promise.resolve({ company: 'pine', desktop });
  const searchParams = Promise.resolve({});
  await act(async () => {
    renderInTheme(await DesktopSignIn({ params, searchParams }));
  });
  expect(screen.getByText('Example School')).toBeTruthy();
  for (const name of ['Send code', 'Continue with Google', 'SSO']) {
    const { form } = screen.getByRole<HTMLButtonElement>('button', { name });
    expect(new FormData(form!).get('returnTo')).toBe(path);
  }
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
  await expect(DesktopSignIn({ params, searchParams })).rejects.toThrow(
    'NEXT_REDIRECT /account/lms/open?address=pine&desktop=' + desktop,
  );
});

it('drops extra fields before showing the company forms', async () => {
  const params = Promise.resolve({ company: 'pine', desktop: 'admin' });
  const searchParams = Promise.resolve({ returnTo: '//other.example.org', id: 'other' });
  await expect(DesktopSignIn({ params, searchParams })).rejects.toThrow(
    'NEXT_REDIRECT /pine/desktop/admin',
  );
  expect(fetch).not.toHaveBeenCalled();
});
