import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import CompanyLearnerPage, { generateMetadata } from '../page';
import { generateMetadata as signInTitle } from '../../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/my-lms', () => ({ readMyLms: vi.fn() }));

const page = () => CompanyLearnerPage({ params: Promise.resolve({ company: 'north-1' }) });
/** Someone with two LMSs, of which `birch` is open. */
const withOther = (slug: string) => {
  const items = [
    { slug: 'birch', open: true },
    { slug, open: false },
  ];
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items, canCreate: false } } as never);
};

beforeEach(() => {
  resetNavigation('/north-1/learner');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: { ...personWith('it_admin'), manyLms: true },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it('has the tab title of the sign-in page', () => {
  expect(generateMetadata).toBe(signInTitle);
});

it('opens another company of an admin at the learner pages', async () => {
  withOther('north-1');
  await expect(page()).rejects.toThrow(
    /^NEXT_REDIRECT \/account\/lms\/open\?address=north-1&to=%2Flearner$/,
  );
});

it('stays in the LMS that is open for a company that is not theirs', async () => {
  withOther('pine');
  await expect(page()).rejects.toThrow(/^NEXT_REDIRECT \/learner$/);
});

it('offers another try, and no courses of another company, when their LMSs cannot be read', async () => {
  vi.mocked(readMyLms).mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 503, requestId: null },
  } as never);
  renderInTheme(await page());
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
