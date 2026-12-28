import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { request, resetRequest } from '../../../test/next-headers';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { loadBrand } from '../../_api/brand';
import { loadMe } from '../../_api/me';
import { learnerTitle } from '../_guard/learner-page';
import LearnerLayout from '../layout';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));

const brand = (logo: string | null) =>
  vi.mocked(loadBrand).mockResolvedValue({
    name: 'Maple Works',
    look: null,
    logo,
    background: null,
    signIn: null,
    adminHome: null,
    theme: null,
  });

beforeEach(() => {
  resetNavigation('/courses');
  resetRequest();
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('LMS_NAME', 'Acme');
  vi.stubEnv('LMS_LOGO', 'https://example.org/acme.svg');
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it('names the company of the learner beside the menu, in the footer and in the tab', async () => {
  brand(null);
  renderInTheme(await LearnerLayout({ children: null }));
  expect(screen.getByRole('link', { name: 'Maple Works' })).toBeTruthy();
  expect(screen.getByRole('contentinfo').textContent).toContain('Maple Works');
  expect(await learnerTitle('My courses')({})).toEqual({ title: 'My courses · Maple Works' });
});

it('shows the logo of the company, read out as its name', async () => {
  brand('/learner-api/me/logo?v=1');
  renderInTheme(await LearnerLayout({ children: null }));
  const logo = screen.getByRole('img', { name: 'Maple Works' });
  expect(logo.getAttribute('src')).toBe('/learner-api/me/logo?v=1');
});

it.each([
  ['another LMS', '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01', 1],
  ['this one', '9b2f6c1e-1d7a-4a39-8a44-6f6f3a2b7c22', 0],
])('says that the open LMS was lost after %s was open', async (_which, id, dialogs) => {
  brand(null);
  request.cookies.lms_company = id;
  renderInTheme(await LearnerLayout({ children: null }));
  expect(screen.queryAllByRole('dialog', { name: /not available/ })).toHaveLength(dialogs);
});
