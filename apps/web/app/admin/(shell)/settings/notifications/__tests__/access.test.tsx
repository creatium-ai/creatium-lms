import { afterEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { loadMe } from '../../../../../_api/me';
import {
  findNotification,
  listNotifications,
  myNotifications,
} from '../../../../../_api/notifications';
import LearnerPage from '../../../../../(learner)/learner/notifications/page';
import AdminPage from '../page';

vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/notifications', () => ({
  findNotification: vi.fn(),
  listNotifications: vi.fn(),
  myNotifications: vi.fn(),
}));
vi.mock('../../../../../_api/team-requests', () => ({
  readTeamRequests: async () => ({ ok: true, data: { total: 0, requests: [] } }),
}));
vi.mock('../../../../../(learner)/_themes/current', () => ({
  currentTheme: async () => ({ id: 'paper' }),
}));
vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);

const me = vi.mocked(loadMe);
const empty = { ok: true as const, data: { items: [], nextCursor: null } };
afterEach(() => {
  vi.resetAllMocks();
});

it('keeps a signed-out visitor out of the inbox and checks again on a visit', async () => {
  me.mockResolvedValueOnce({ kind: 'signed_out' }).mockResolvedValueOnce(signedInAs());
  vi.mocked(myNotifications).mockResolvedValue(empty);
  await LearnerPage({});
  expect(myNotifications).not.toHaveBeenCalled();
  await LearnerPage({});
  expect(myNotifications).toHaveBeenCalledOnce();
});

it('requires platform access before asking for the selected page', async () => {
  me.mockResolvedValueOnce(signedInAs('manager')).mockResolvedValueOnce(signedInAs('it_admin'));
  vi.mocked(listNotifications).mockResolvedValue(empty);
  await AdminPage();
  expect(listNotifications).not.toHaveBeenCalled();
  await AdminPage({ searchParams: Promise.resolve({ after: 'page2' }) });
  expect(listNotifications).toHaveBeenCalledWith('page2');
  expect(findNotification).not.toHaveBeenCalled();
});

it('asks for the one in the address only when it can be one', async () => {
  me.mockResolvedValue(signedInAs('it_admin'));
  vi.mocked(listNotifications).mockResolvedValue(empty);
  vi.mocked(findNotification).mockResolvedValue(empty);
  const id = '11111111-1111-4111-8111-111111111111';
  await AdminPage({ searchParams: Promise.resolve({ open: '../people' }) });
  expect(findNotification).not.toHaveBeenCalled();
  await AdminPage({ searchParams: Promise.resolve({ open: id }) });
  expect(findNotification).toHaveBeenCalledExactlyOnceWith(id);
});
