import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { resetRequest } from '../../../test/next-headers';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { fetchCatalog } from '../../_api/course-catalog';
import { loadMe } from '../../_api/me';
import { learnerPage } from '../_guard/learner-page';
import LearnerLayout from '../layout';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/course-catalog', () => ({
  fetchCatalog: vi.fn(async () => ({ ok: true, data: { available: false, courses: [] } })),
}));

const answer = (listed: boolean) =>
  vi.mocked(loadMe).mockResolvedValue({
    kind: 'ok',
    me: listed ? { ...personWith(), hasCatalog: true } : personWith(),
  });

beforeEach(() => {
  resetNavigation('/analytics');
  resetRequest();
});
afterEach(cleanup);

it.each([true, false])('uses only /me for catalog visibility (%s)', async (listed) => {
  answer(listed);
  const children = await learnerPage(() => null)({});
  renderInTheme(await LearnerLayout({ children }));
  const link = screen.queryByRole('link', { name: 'Catalog' });
  expect(Boolean(link)).toBe(listed);
  expect(fetchCatalog).not.toHaveBeenCalled();
  expect(navigation.refresh).not.toHaveBeenCalled();
});

it('refreshes a missing link when a later page sees a catalog', async () => {
  answer(true);
  const children = await learnerPage(() => <h1>Progress</h1>)({});
  answer(false);
  renderInTheme(await LearnerLayout({ children }));
  expect(screen.getByRole('heading', { name: 'Progress' })).toBeTruthy();
  await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
});
