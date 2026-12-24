import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe, type Me } from '../../../_api/me';
import { fetchPackagesStatus } from '../../../_api/packages-status';
import { loadHomeCourses } from '../courses/_list/load';
import AdminShellLayout from '../layout';
import Home from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/packages-status', () => ({ fetchPackagesStatus: vi.fn() }));
vi.mock('../courses/_list/load', () => ({ loadHomeCourses: vi.fn(), loadHomeResults: vi.fn() }));

async function open(me: Me): Promise<void> {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  const page = await Home();
  await act(async () => {
    renderInTheme(await AdminShellLayout({ children: page }));
  });
}

beforeEach(() => {
  resetNavigation();
  resetRequest();
  vi.mocked(fetchPackagesStatus).mockReset();
  vi.mocked(loadHomeCourses).mockResolvedValue([]);
});
afterEach(cleanup);

describe('packages, on Home', () => {
  it('are not promised where the install does not take them', async () => {
    vi.mocked(fetchPackagesStatus).mockResolvedValue({ ok: true, data: { configured: false } });
    await open(personWith('author'));
    expect(screen.getByText(/from a link or a video, and it shows here/)).toBeTruthy();
  });

  it('are not asked about for a person who may not make courses', async () => {
    await open(personWith('auditor'));
    expect(fetchPackagesStatus).not.toHaveBeenCalled();
  });
});
