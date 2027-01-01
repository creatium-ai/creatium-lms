import type { AtRiskLearner, AtRiskList } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { TEAM_ID } from '../../../../../../test/progress';
import { renderInTheme } from '../../../../../../test/render';
import { loadMe, type Me } from '../../../../../_api/me';
import { fetchAtRisk } from '../../../../../_api/progress';
import page from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics/at-risk',
}));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/progress', () => ({ fetchAtRisk: vi.fn() }));

const ada: AtRiskLearner = {
  enrolmentId: 'e1',
  userId: 'u1',
  displayName: 'Ada',
  email: null,
  course: { id: COURSE_ID, title: 'Fire safety' },
  dueAt: '2027-01-15T23:59:59.999Z',
  reasons: [
    { kind: 'inactive', days: 20 },
    { kind: 'little_done', percent: 30, daysLeft: 1 },
  ],
};
const bo: AtRiskLearner = {
  ...ada,
  enrolmentId: 'e2',
  userId: 'u2',
  displayName: null,
  email: 'bo@example.test',
  reasons: [
    { kind: 'late_for_path' },
    { kind: 'not_started', days: 14 },
    { kind: 'failed', lessons: 2 },
  ],
};
type Answer = Awaited<ReturnType<typeof fetchAtRisk>>;
const ok = (changes: Partial<AtRiskList> = {}): Answer =>
  ({ ok: true, data: { items: [ada, bo], nextCursor: null, unit: null, ...changes } }) as Answer;

async function open(me: Me = personWith('manager'), query: Record<string, string> = {}) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  renderInTheme(await page({ searchParams: Promise.resolve(query) }));
}
const asked = () =>
  Object.fromEntries(new URLSearchParams(vi.mocked(fetchAtRisk).mock.lastCall?.[0]));

beforeEach(() => {
  vi.mocked(fetchAtRisk).mockReset().mockResolvedValue(ok());
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the page of who may not finish in time', () => {
  it('has the reasons in words beside every name', async () => {
    await open();
    const table = screen.getByRole('table', { name: 'People who may not finish in time' });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first?.textContent).toContain('Ada');
    expect(first?.textContent).toContain('No activity for 20 days');
    expect(first?.textContent).toContain('30% done, 1 day left');
    expect(second?.textContent).toContain('bo@example.test');
    expect(second?.textContent).toContain('Late for a learning path');
    expect(second?.textContent).toContain('Not started after 14 days');
    expect(second?.textContent).toContain('Failed 2 lessons');
  });

  it('says what the rules are, and that learners do not see it', async () => {
    await open();
    expect(
      screen.getByText(/no activity for 14 days, less than 50% done with 7 days/),
    ).toBeTruthy();
    expect(screen.getByText(/Learners do not see this list/)).toBeTruthy();
  });

  it('asks for the team and the page of the address', async () => {
    await open(managerOfATeam(), { team: TEAM_ID, after: 'abc' });
    expect(asked()).toEqual({ unit: TEAM_ID, cursor: 'abc', limit: '25' });
    expect(screen.getByText(/People in your teams/)).toBeTruthy();
  });

  it('shows everyone when the team is gone, and says so', async () => {
    vi.mocked(fetchAtRisk)
      .mockResolvedValueOnce({ ok: false, kind: 'not_found' } as Answer)
      .mockResolvedValueOnce(ok());
    await open(personWith('manager'), { team: TEAM_ID });
    expect(asked()).toEqual({ limit: '25' });
    expect(screen.getByText(/That team is gone/)).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('says when nobody is behind', async () => {
    vi.mocked(fetchAtRisk).mockResolvedValue(ok({ items: [] }));
    await open();
    expect(screen.getByText('Everyone is on track')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
