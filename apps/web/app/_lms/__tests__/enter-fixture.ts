import { beforeEach, vi } from 'vitest';
import type { MeRequest, MeResult } from '../../_api/me';

const api = vi.hoisted(() => ({ fetchMe: vi.fn(), readMyLms: vi.fn() }));
vi.mock('../../_api/me', () => ({ fetchMe: api.fetchMe }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: api.readMyLms }));
vi.mock('../../_auth/session', () => ({
  apiBaseUrl: () => 'http://api.example.test',
  getAccessToken: () => Promise.resolve('token'),
  isRenewalPending: () => Promise.resolve(false),
}));

export { api };
export const link = {
  LOCATION: 'location',
  READ: 'people.read',
  ADMIN: '/admin',
  LEARNER: '/learner',
  ACCOUNT: '/account/lms',
  WEEKLY: 'address=pine&to=analytics',
  TOKEN: 'the-link',
};
export const PINE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
export const personIn = (organisationId: string, permissions: string[] = []): MeResult => ({
  kind: 'ok',
  me: {
    id: 'me',
    organisationId,
    email: 'ada@example.org',
    displayName: null,
    roles: [],
    permissions,
    unitRoles: [],
  } as never,
});
export const askedWith = () => (api.fetchMe.mock.lastCall as [MeRequest])[0].company;
export const cookieOf = (response: Response) => response.headers.get('set-cookie') ?? '';

beforeEach(() => {
  api.fetchMe.mockReset();
  api.readMyLms.mockReset().mockResolvedValue({
    ok: true,
    data: { items: [{ id: PINE, slug: 'pine' }] },
  });
});
