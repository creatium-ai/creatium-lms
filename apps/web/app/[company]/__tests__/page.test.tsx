import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { loadMe } from '../../_api/me';
import { readMyLms } from '../../_api/my-lms';
import CompanyPage, { generateMetadata } from '../page';
import Missing from '../not-found';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({
    kind: 'known',
    password: true,
    providers: [{ alias: 'school', label: 'School' }],
  }),
}));
vi.mock('../../(learner)/_guard/account', () => ({ loadAccount: async () => null }));
vi.mock('../../(learner)/_home/coach', () => ({ loadCoach: async () => null }));
vi.mock('../../_api/brand', () => ({
  loadBrand: async () => ({
    look: null,
    logo: null,
    background: null,
    signIn: null,
    adminHome: null,
    theme: null,
  }),
}));

const VERSION = '6f10d36a-beda-42c2-918a-bfb72e460104';
const COMPANY = {
  name: 'Example School',
  look: { mainColor: '#7A1F2B', accentColor: '#C2410C' },
  logo: { version: VERSION },
  signIn: null,
};
const mine = (...items: { slug: string | null; open: boolean }[]) =>
  vi.mocked(readMyLms).mockResolvedValue({
    ok: true,
    data: {
      items: items.map((lms, at) => ({
        ...lms,
        id: `0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a0${at}`,
        name: 'Pine School',
        logo: null,
        roles: [],
        unitRoles: [],
      })),
      canCreate: false,
    },
  });
const send = vi.fn<typeof fetch>();
const page = (company = 'north-1') => CompanyPage({ params: Promise.resolve({ company }) });

beforeEach(() => {
  resetNavigation('/north-1');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  mine({ slug: 'north-1', open: true });
  send.mockImplementation(async () => Response.json(COMPANY));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockReset();
});

describe('a company sign-in address', () => {
  it('shows the versioned logo, which says the name, and colours on the usual learner sign-in form', async () => {
    await act(async () => {
      renderInTheme(await page());
    });
    // The logo stands for the name: read out once, and not written beside it.
    expect(screen.queryByText(COMPANY.name)).toBeNull();
    const logo = screen.getByRole('img', { name: COMPANY.name });
    expect(logo.getAttribute('src')).toBe(`/learner-api/companies/north-1/logo?v=${VERSION}`);
    expect(getComputedStyle(screen.getByRole('heading')).color).toBe('rgb(122, 31, 43)');
    expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
    for (const name of ['Continue', 'SSO']) {
      const { form } = screen.getByRole<HTMLButtonElement>('button', { name });
      expect(form!.getAttribute('action')).toBe('/auth/sign-in');
      expect(new FormData(form!).get('returnTo')).toBe('/north-1');
    }
    const [url, options] = send.mock.calls[0]!;
    expect(url).toBe('https://api.example.org/companies/north-1');
    expect(options!.cache).toBe('no-store');
    expect(new Headers(options!.headers).has('authorization')).toBe(false);
  });

  it('names the company in the tab and keeps the usual title for a missing page', async () => {
    const props = { params: Promise.resolve({ company: 'north-1' }) };
    expect(await generateMetadata(props)).toMatchObject({ title: 'Sign in · Example School' });
    vi.stubEnv('LMS_NAME', 'Example Learning');
    send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
    expect(
      await generateMetadata({ params: Promise.resolve({ company: 'absent' }) }),
    ).toMatchObject({
      title: 'Page not found · Example Learning',
    });
  });

  it('writes out the name without borrowing the install logo', async () => {
    vi.stubEnv('LMS_LOGO_ON_LIGHT', '/install.png');
    send.mockResolvedValue(Response.json({ ...COMPANY, look: null, logo: null }));
    await act(async () => {
      renderInTheme(await page());
    });
    expect(screen.getByText(COMPANY.name)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the company’s own picture, and the usual one when it has none', async () => {
    const photo = () =>
      document.querySelector<HTMLElement>('[style*="--entry-photo"]')?.getAttribute('style');
    await act(async () => {
      renderInTheme(await page());
    });
    expect(photo()).toContain('/entry/team.webp');
    cleanup();
    send.mockResolvedValue(Response.json({ ...COMPANY, signIn: { version: VERSION } }));
    await act(async () => {
      renderInTheme(await page());
    });
    expect(photo()).toContain(`/learner-api/companies/north-1/sign-in?v=${VERSION}`);
  });

  it('sends a signed-in person to their own home with no company in the address', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/learner$/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(new Headers(send.mock.calls[0]?.[1]?.headers).has('authorization')).toBe(false);
  });

  it('sends an admin to the admin area', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
    await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/admin$/);
  });

  it('opens it for someone who is in it and has another one open', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    mine({ slug: 'pine', open: true }, { slug: 'north-1', open: false });
    await expect(page()).rejects.toThrow('NEXT_REDIRECT /account/lms/open?address=north-1');
  });

  it.each([
    ['a learner', signedInAs(), '/learner'],
    ['an admin', signedInAs('it_admin'), '/admin'],
  ])('tells %s of another LMS that this one is not theirs', async (_who, me, home) => {
    vi.mocked(loadMe).mockResolvedValue(me);
    mine({ slug: 'pine', open: true });
    renderInTheme(await page());
    const title = 'Your account does not open Example School';
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to my LMS' }).getAttribute('href')).toBe(home);
    // Back to this address, to sign in with the right account.
    const { form } = screen.getByRole<HTMLButtonElement>('button', { name: 'Sign out' });
    expect(new FormData(form!).get('returnTo')).toBe('/north-1');
  });

  it.each([
    ['does not come', { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } }],
    ['is empty', { ok: true, data: { items: [], canCreate: false } }],
  ] as const)('says nothing untrue when the list of LMSs %s', async (_case, answer) => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    vi.mocked(readMyLms).mockResolvedValue(
      answer.ok ? { ok: true, data: { items: [], canCreate: false } } : answer,
    );
    await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/learner$/);
  });

  it.each([undefined, 'false', '1'])(
    'is like any other unknown address when the setting is %s',
    async (value) => {
      vi.stubEnv('COMPANY_ADDRESSES', value);
      await act(async () => {
        renderInTheme(await page());
      });
      expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
      expect(screen.queryByText(COMPANY.name)).toBeNull();
      cleanup();
      vi.mocked(loadMe).mockResolvedValue(signedInAs());
      renderInTheme(await page());
      expect(screen.getByRole('heading').textContent).toBe('This page does not exist');
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each(['admin', 'Bad', 'a--b', '../me'])('does not look up %s', async (slug) => {
    await expect(page(slug)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(send).not.toHaveBeenCalled();
  });

  it('says to check the address of an unknown company, and not to look in My courses', async () => {
    send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND');
    renderInTheme(<Missing />);
    expect(screen.getByRole('main').textContent).toContain('Check the spelling');
    expect(screen.getByRole('heading').textContent).toBe('This page does not exist');
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/learner']);
  });

  it('keeps the learner frame for a signed-in visitor at an unknown address', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
    renderInTheme(await page());
    expect(screen.getByRole('heading').textContent).toBe('This page does not exist');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it('allows a retry when the API cannot answer', async () => {
    send.mockRejectedValue(new Error('unreachable'));
    renderInTheme(await page());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
