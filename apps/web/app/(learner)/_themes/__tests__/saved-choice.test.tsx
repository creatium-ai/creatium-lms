import type { MyCourse } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyCourseList } from '../../../_api/my-course';
import { myCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { saveActiveCourse } from '../../_client/learner-api';
import type { CourseCard, LearnerHome } from '../../_home/model';
import { Courses as AtlasCourses } from '../atlas/Courses';
import { Courses as PaperCourses } from '../paper/Courses';
import { Home as PaperHome } from '../paper/Home';
import { Courses as RoomCourses } from '../studio/Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ fetchCourses: vi.fn(), saveActiveCourse: vi.fn() }));

const DOUBT = 'Your choice may not be saved. It counts for this visit.';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const course = (n: number, title: string): MyCourse =>
  myCourse({ enrolmentId: id(n), course: { ...myCourse().course, id: id(n), title } });
const FIRST: MyCourseList = {
  items: [course(1, 'First'), course(2, 'Second')],
  nextCursor: null,
  activeCourseId: null,
};
const OLDER_API: MyCourseList = { items: FIRST.items, nextCursor: null };
const pickSecond = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Make active: Second' }));
const save = vi.mocked(saveActiveCourse);

beforeEach(() => {
  resetNavigation('/courses');
  save.mockReset();
  save.mockResolvedValue({ ok: true, data: { courseId: id(2) } });
});
afterEach(cleanup);

describe.each([
  ['Paper', PaperCourses],
  ['Room', RoomCourses],
  ['Atlas', AtlasCourses],
])('making a course active in %s', (_name, Courses) => {
  it('saves the choice', async () => {
    renderInTheme(<Courses first={FIRST} />);
    pickSecond();
    await waitFor(() => expect(save.mock.calls).toEqual([[id(2)]]));
    expect(screen.queryByText(DOUBT)).toBeNull();
  });

  it('keeps the course for this visit when it cannot be saved, and says so', async () => {
    save.mockResolvedValue({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: null },
    });
    renderInTheme(<Courses first={FIRST} />);
    pickSecond();
    const said = await screen.findByText(DOUBT);
    expect(said.closest('[aria-live="polite"]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make active: Second' })).toBeNull();
    expect(window.location.search).toBe(`?course=${id(2)}`);
  });

  it('stays quiet with an API that does not keep the choice', async () => {
    renderInTheme(<Courses first={OLDER_API} />);
    pickSecond();
    await Promise.resolve();
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText(DOUBT)).toBeNull();
  });

  it('saves nothing when a link opens the page on a course', async () => {
    renderInTheme(<Courses first={FIRST} asked={id(2)} />);
    await Promise.resolve();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('"Change course" on the home of Paper', () => {
  const card = (n: number, title: string): CourseCard => ({
    id: id(n),
    title,
    cover: `/${n}.webp`,
    state: 'not_started',
    percent: null,
    href: `/learner?course=${id(n)}`,
  });
  const HOME: LearnerHome = {
    coach: null,
    skills: [],
    courses: [card(1, 'First'), card(2, 'Second')],
    hasMore: false,
    hasFinishedAll: false,
    keepsChoice: true,
    active: {
      ...card(1, 'First'),
      action: 'Start',
      upskillHref: '/upskill',
      unit: 'Modules',
      modules: [],
    },
  };
  const changeTo = (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name: 'Change course' }));
    fireEvent.click(screen.getByRole('link', { name }));
  };

  it('saves the course picked there', async () => {
    renderInTheme(<PaperHome home={HOME} />);
    changeTo(/^Second Not started/);
    await waitFor(() => expect(save.mock.calls).toEqual([[id(2)]]));
  });

  it('says so when it cannot be saved', async () => {
    save.mockResolvedValue({ ok: false, failure: { code: 'offline', status: 0, requestId: null } });
    renderInTheme(<PaperHome home={HOME} />);
    changeTo(/^Second Not started/);
    expect(await screen.findByText(DOUBT)).toBeTruthy();
  });

  it('stays quiet with an API that does not keep the choice', async () => {
    renderInTheme(<PaperHome home={{ ...HOME, keepsChoice: false }} />);
    changeTo(/^Second Not started/);
    await Promise.resolve();
    expect(save).not.toHaveBeenCalled();
  });
});
