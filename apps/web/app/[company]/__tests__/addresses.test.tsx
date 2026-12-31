import { act, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../test/next-navigation';
import { signedInAs } from '../../../test/me';
import { renderInTheme } from '../../../test/render';
import { COMPANY, send } from './company-fixture';
import { loadMe } from '../../_api/me';
import CompanyPage from '../page';
import CompanyLearnerPage from '../learner/page';
import CompanySignInPage from '../sign-in/page';

const slug = 'north-1';
const notFound = 'NEXT_NOT_FOUND';
const redirect = 'NEXT_REDIRECT /north-1';
const button = 'button';
const addresses = [
  [slug, redirect],
  ['North-1', redirect],
  ['/example.org', notFound],
];
it.each([...addresses, ['%2Fexample.org', notFound], ['health', notFound]])(
  'is found from "sign-in" typed after %s, if a company can have it',
  async (company, end) => {
    const typed = CompanySignInPage({ params: Promise.resolve({ company }) });
    await expect(typed).rejects.toThrow(end);
  },
);

it('signs in at "learner" typed after it, and comes back there', async () => {
  const back = `/${slug}/learner`;
  resetNavigation(back);
  await act(async () => {
    renderInTheme(await CompanyLearnerPage({ params: Promise.resolve({ company: slug }) }));
  });
  expect(screen.getByRole('img', { name: COMPANY.name })).toBeTruthy();
  for (const name of ['Continue', 'SSO']) {
    const { form } = screen.getByRole<HTMLButtonElement>(button, { name });
    expect(new FormData(form!).get('returnTo')).toBe(back);
  }
});

it.each(addresses.slice(1))(
  'is where "learner" typed after %s leads to who is signed out',
  async (company, end) => {
    const typed = CompanyLearnerPage({ params: Promise.resolve({ company }) });
    await expect(typed).rejects.toThrow(end);
  },
);

it('opens the learner pages from "learner" typed after it, for an admin too', async () => {
  for (const who of [signedInAs(), signedInAs('it_admin')]) {
    vi.mocked(loadMe).mockResolvedValue(who);
    const typed = CompanyLearnerPage({ params: Promise.resolve({ company: slug }) });
    await expect(typed).rejects.toThrow(/^NEXT_REDIRECT \/learner$/);
  }
});

it.each(['notifications', 'catalog'])('uses %s for company sign-in', async (company) => {
  resetNavigation('/' + company);
  await act(async () => {
    renderInTheme(await CompanyPage({ params: Promise.resolve({ company }) }));
  });
  expect(send.mock.calls[0]?.[0]).toBe('https://api.example.org/companies/' + company);
  expect(screen.getByRole(button, { name: 'Continue' })).toBeTruthy();
});

it('checks company membership before opening its catalog', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  const catalog = CompanyPage({
    params: Promise.resolve({ company: slug }),
    searchParams: Promise.resolve({ to: '/learner/catalog' }),
  });
  await expect(catalog).rejects.toThrow(
    'NEXT_REDIRECT /account/lms/open?address=north-1&to=%2Flearner%2Fcatalog',
  );
});
