import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { managerOfATeam, signedInAs } from '../../../test/me';
import { renderInTheme } from '../../../test/render';
import { COMPANY, send, VERSION } from './company-fixture';
import { TabIcon } from '../../_brand/TabIcon';
import { loadMe } from '../../_api/me';
import CompanyPage, { generateMetadata } from '../page';
import Missing from '../not-found';

const slug = 'north-1';
const notFound = 'NEXT_NOT_FOUND';
const missing = 'This page does not exist';
const heading = 'heading';
const continueLabel = 'Continue';
const button = 'button';
const page = (company = slug, to?: string, report?: string) =>
  CompanyPage({
    params: Promise.resolve({ company }),
    searchParams: Promise.resolve({ to, report }),
  });

const unknownCompany = () =>
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
const show = async (company?: string) => {
  await act(async () => {
    renderInTheme(await page(company));
  });
};

describe('company sign-in details', () => {
  it('shows the versioned logo, which says the name, and colors on the usual learner sign-in form', async () => {
    await show();
    // The logo stands for the name: read out once, and not written beside it.
    expect(screen.queryByText(COMPANY.name)).toBeNull();
    const logo = screen.getByRole('img', { name: COMPANY.name });
    expect(logo.getAttribute('src')).toBe(`/learner-api/companies/north-1/logo?v=${VERSION}`);
    expect(getComputedStyle(screen.getByRole(heading)).color).toBe('rgb(122, 31, 43)');
    expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
    for (const name of [continueLabel, 'SSO']) {
      const { form } = screen.getByRole<HTMLButtonElement>(button, { name });
      expect(form!.getAttribute('action')).toBe('/auth/sign-in');
      expect(new FormData(form!).get('returnTo')).toBe('/north-1');
    }
    const [url, options] = send.mock.calls[0]!;
    expect(url).toBe('https://api.example.org/companies/north-1');
    expect(options!.cache).toBe('no-store');
    expect(new Headers(options!.headers).has('authorization')).toBe(false);
  });

  it('uses the public versioned tab icon even when there is no logo', async () => {
    vi.stubGlobal(
      'Image',
      class extends Image {
        override decode = async () => {};
      },
    );
    send.mockResolvedValue(Response.json({ ...COMPANY, logo: null, icon: { version: VERSION } }));
    await act(async () => {
      renderInTheme(<TabIcon>{await page()}</TabIcon>);
    });
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(
      '/learner-api/companies/north-1/icon?v=' + VERSION,
    );
  });
});

describe('joining with a work email', () => {
  const link = () => screen.queryByRole('link', { name: 'Join with your work email' });

  it('is offered only where the company has it on', async () => {
    await show();
    expect(link()).toBeNull();
    cleanup();
    send.mockResolvedValue(Response.json({ ...COMPANY, joining: true }));
    await show();
    expect(link()?.getAttribute('href')).toBe('/north-1/join');
  });
});

describe('the company name and picture', () => {
  it('names the company in the tab and keeps the usual title for a missing page', async () => {
    const props = { params: Promise.resolve({ company: slug }) };
    expect(await generateMetadata(props)).toMatchObject({ title: 'Sign in · Example School' });
    vi.stubEnv('LMS_NAME', 'Example Learning');
    unknownCompany();
    expect(
      await generateMetadata({ params: Promise.resolve({ company: 'absent' }) }),
    ).toMatchObject({
      title: 'Page not found · Example Learning',
    });
  });

  it('writes out the name without borrowing the install logo', async () => {
    vi.stubEnv('LMS_LOGO_ON_LIGHT', '/install.png');
    send.mockResolvedValue(Response.json({ ...COMPANY, look: null, logo: null }));
    await show();
    expect(screen.getByText(COMPANY.name)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the company’s own picture, and the usual one when it has none', async () => {
    const photo = () =>
      document.querySelector<HTMLElement>('[style*="--entry-photo"]')?.getAttribute('style');
    await show();
    expect(photo()).toContain('/entry/team.webp');
    cleanup();
    send.mockResolvedValue(Response.json({ ...COMPANY, signIn: { version: VERSION } }));
    await show();
    expect(photo()).toContain(`/learner-api/companies/north-1/sign-in?v=${VERSION}`);
  });
});

describe('company sign-in redirects and access', () => {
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

  it('keeps the manager link through sign-in, then checks the team manager’s company', async () => {
    const link = '/north-1?to=analytics';
    window.history.replaceState(null, '', link);
    try {
      await act(async () => {
        renderInTheme(await page(slug, 'analytics'));
      });
      for (const name of [continueLabel, 'SSO']) {
        const { form } = screen.getByRole<HTMLButtonElement>(button, { name });
        fireEvent.submit(form!);
        expect(new FormData(form!).get('returnTo')).toBe(link);
      }
    } finally {
      window.history.replaceState(null, '', '/');
    }
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: managerOfATeam() });
    await expect(page(slug, 'analytics')).rejects.toThrow(
      /^NEXT_REDIRECT \/account\/lms\/open\?address=north-1&to=analytics$/,
    );
    await expect(page(slug, 'analytics', 'r1')).rejects.toThrow(/to=analytics&report=r1$/);
  });
});

describe('company address checks', () => {
  it('ignores unknown destinations', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
    await expect(page(slug, '//other.example')).rejects.toThrow(/^NEXT_REDIRECT \/admin$/);
  });
  it.each([undefined, 'false', '1'])(
    'is like any other unknown address when the setting is %s',
    async (value) => {
      vi.stubEnv('COMPANY_ADDRESSES', value);
      await show();
      expect(screen.getByRole(button, { name: continueLabel })).toBeTruthy();
      expect(screen.queryByText(COMPANY.name)).toBeNull();
      cleanup();
      vi.mocked(loadMe).mockResolvedValue(signedInAs());
      renderInTheme(await page());
      expect(screen.getByRole(heading).textContent).toBe(missing);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each(['admin', 'Bad', 'a--b', '../me'])('does not look up %s', async (slug) => {
    await expect(page(slug)).rejects.toThrow(notFound);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('missing companies', () => {
  it('says to check the address of an unknown company, and not to look in My courses', async () => {
    unknownCompany();
    await expect(page()).rejects.toThrow(notFound);
    renderInTheme(<Missing />);
    expect(screen.getByRole('main').textContent).toContain('Check the spelling');
    expect(screen.getByRole(heading).textContent).toBe(missing);
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/learner']);
  });

  it('keeps the learner frame for a signed-in visitor at an unknown address', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    unknownCompany();
    renderInTheme(await page());
    expect(screen.getByRole(heading).textContent).toBe(missing);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it('allows a retry when the API cannot answer', async () => {
    send.mockRejectedValue(new Error('unreachable'));
    renderInTheme(await page());
    expect(screen.getByRole(button, { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
