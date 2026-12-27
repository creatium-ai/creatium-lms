import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID } from '../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourseLearners } from '../../../../../_api/courses';
import { loadMe, type Me } from '../../../../../_api/me';
import page from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  fetchCourseLearners: vi.fn(),
  fetchReportCourses: vi.fn(),
}));

type Answer = Awaited<ReturnType<typeof fetchCourseLearners>>;
const answer = (result: Answer) => vi.mocked(fetchCourseLearners).mockResolvedValue(result);

async function open(me: Me) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  renderInTheme(await page({ params: Promise.resolve({ id: COURSE_ID }) }));
}

beforeEach(() => {
  vi.mocked(fetchCourseLearners).mockReset();
  answer({ ok: true, data: { items: [aLearner()], nextCursor: null } });
});
afterEach(cleanup);

describe('the learners of one course', () => {
  it('are those of their teams for a manager of some teams, who may change nothing', async () => {
    await open(managerOfATeam());
    expect(
      screen.getByText('How far each person in the teams you manage is in this course.'),
    ).toBeTruthy();
    expect(screen.getByText('People of your teams who are enrolled, now or before.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Remove|Enroll|Change)/ })).toBeNull();
  });

  it('are everyone for a manager across the organization', async () => {
    await open(personWith('manager'));
    expect(screen.getByText('How far each person is in this course.')).toBeTruthy();
    expect(screen.getByText('Everyone enrolled, now or before.')).toBeTruthy();
    expect(screen.queryByText(/your teams/)).toBeNull();
  });

  it.each([
    ['a creator', personWith('author')],
    ['a person with no role', personWith()],
  ])('stay closed to %s, and are not asked for', async (_who, me) => {
    await open(me);
    expect(screen.queryByText('How far each person is in this course.')).toBeNull();
    expect(fetchCourseLearners).not.toHaveBeenCalled();
  });

  it('are not there for a course nobody in their teams has', async () => {
    answer({ ok: false, kind: 'not_found' });
    await open(managerOfATeam());
    expect(screen.queryByText('Grace Mbeki')).toBeNull();
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe(
      '/admin/analytics',
    );
  });
});
