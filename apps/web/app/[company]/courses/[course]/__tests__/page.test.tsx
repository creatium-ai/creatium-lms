import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../../test/me';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { loadMe } from '../../../../_api/me';
import CompanyCoursePage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({ kind: 'known', password: true, providers: [] }),
}));

const COURSE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const LINK = `/north-1/courses/${COURSE}`;
const COMPANY = { name: 'Example School', look: null, logo: null, signIn: null };
const send = vi.fn<typeof fetch>();
const page = () =>
  CompanyCoursePage({ params: Promise.resolve({ company: 'north-1', course: COURSE }) });

beforeEach(() => {
  resetNavigation(LINK);
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  send.mockImplementation(async () => Response.json(COMPANY));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockReset();
});

it('signs in at the page of the company, which leads back to the course', async () => {
  await act(async () => {
    renderInTheme(await page());
  });
  expect(screen.getByText('Example School')).toBeTruthy();
  const { form } = screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' });
  expect(new FormData(form!).get('returnTo')).toBe(LINK);
});

it('opens the course for someone who is signed in', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  await expect(page()).rejects.toThrow(`NEXT_REDIRECT /courses/${COURSE}`);
});

it('opens it in the LMS of this company for someone with several', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), manyLms: true } });
  await expect(page()).rejects.toThrow(
    `NEXT_REDIRECT /account/lms/open?address=north-1&course=${COURSE}`,
  );
});

it('still leads to the course when the company has another address by now', async () => {
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  await expect(page()).rejects.toThrow(`NEXT_REDIRECT /courses/${COURSE}`);
});
