import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { readCompany } from '../../../_api/company';
import { loadMe } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import CompanyCoursePage from '../[courseId]/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/company', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_api/company')),
  readCompany: vi.fn(),
}));
vi.mock('../../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({ kind: 'known', password: true, providers: [] }),
}));

const LINK = '/north-1/courses/course-1';
const page = () =>
  CompanyCoursePage({ params: Promise.resolve({ company: 'north-1', courseId: 'course-1' }) });
const MISSING = {
  ok: false,
  failure: { code: 'not_found', status: 404, requestId: null },
} as const;

beforeEach(() => {
  resetNavigation(LINK);
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  vi.mocked(readCompany).mockResolvedValue({
    ok: true,
    data: { name: 'Example School', look: null, logo: null, icon: null, signIn: null },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it("shows the company's own sign-in to someone signed out, and comes back to the link", async () => {
  await act(async () => {
    renderInTheme(await page());
  });
  expect(screen.getByText('Example School')).toBeTruthy();
  const { form } = screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' });
  expect(new FormData(form!).get('returnTo')).toBe(LINK);
});

it('leads someone signed in to the course', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/courses\/course-1$/);
});

/** Someone with two LMSs, of which `birch` is open. */
const withOther = (slug: string) => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), manyLms: true } });
  const items = [
    { slug: 'birch', open: true },
    { slug, open: false },
  ];
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items, canCreate: false } } as never);
};

it('answers someone who is not in that company as for a course that does not exist', async () => {
  withOther('pine');
  await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/courses\/course-1$/);
});

it('opens the LMS of the link first when another of theirs is open', async () => {
  withOther('north-1');
  await expect(page()).rejects.toThrow(
    /^NEXT_REDIRECT \/account\/lms\/open\?address=north-1&course=course-1$/,
  );
});

it('still leads to the course when the company has another address by now', async () => {
  vi.mocked(readCompany).mockResolvedValue(MISSING);
  await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/courses\/course-1$/);
});
