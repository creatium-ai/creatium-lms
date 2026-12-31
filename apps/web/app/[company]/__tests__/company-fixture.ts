import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { resetNavigation } from '../../../test/next-navigation';
import { loadMe } from '../../_api/me';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
// Keep the unread count out of the company lookup requests.
vi.mock('../../(learner)/learner/notifications/client', () => ({
  readCount: async () => ({ ok: true, data: { count: 0 } }),
}));
vi.mock('../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: async () => ({
    kind: 'known',
    password: true,
    providers: [{ alias: 'school', label: 'School' }],
  }),
}));
vi.mock('../../(learner)/_guard/account', () => ({ loadAccount: async () => null }));
vi.mock('../../_api/course-catalog', () => ({
  fetchCatalog: async () => ({ ok: true, data: { available: false, courses: [] } }),
}));
vi.mock('../../(learner)/_home/coach', () => ({ loadCoach: async () => null }));
vi.mock('../../_api/brand', () => ({
  loadBrand: async () => ({
    look: null,
    logo: null,
    background: null,
    signIn: null,
    icon: null,
    adminHome: null,
    theme: null,
  }),
}));

export const VERSION = '6f10d36a-beda-42c2-918a-bfb72e460104';
export const COMPANY = {
  name: 'Example School',
  look: { mainColor: '#7A1F2B', accentColor: '#C2410C' },
  logo: { version: VERSION },
  signIn: null,
};
export const send = vi.fn<typeof fetch>();

beforeEach(() => {
  resetNavigation('/north-1');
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
