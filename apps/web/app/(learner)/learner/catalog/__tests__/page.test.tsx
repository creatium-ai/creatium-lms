import { beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { resetNavigation } from '../../../../../test/next-navigation';
import { loadMe } from '../../../../_api/me';
import CatalogPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));

beforeEach(() => {
  resetRequest();
  resetNavigation('/learner/catalog');
});

it('leads to the Courses page', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  await expect(CatalogPage({})).rejects.toThrow('NEXT_REDIRECT /courses');
});
