import type { MyCourse } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyCourseList } from '../../../../_api/my-course';
import { attemptProgress, COURSE_ID, legacyCourse, myCourse } from '../../../../../test/learning';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { fetchCourses, type ClientResult } from '../../../_client/learner-api';
import { Courses } from '../Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../_client/found-elsewhere', () => ({
  findElsewhere: async () => ({ ok: true, data: { notifications: [], policies: [] } }),
}));
vi.mock('../../../_client/lesson-search', () => ({
  findLessons: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
}));

const SHOW_MORE = 'Show more courses';
const SECOND = 'Lifting safely';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const course = (n: number, title: string, over: Partial<MyCourse> = {}): MyCourse =>
  myCourse({ enrolmentId: id(n), course: { ...myCourse().course, id: id(n), title }, ...over });
const list = (items: MyCourse[], nextCursor: string | null = null): MyCourseList => ({
  items,
  nextCursor,
});
const answer = (result: ClientResult<MyCourseList>) =>
  vi.mocked(fetchCourses).mockResolvedValueOnce(result);
const refuse = (code: string, status: number) =>
  answer({ ok: false, failure: { code, status, requestId: null } });
const show = (first: MyCourseList) => renderInTheme(<Courses first={first} />);
const row = (title: string) => {
  const item = screen.getByText(title).closest<HTMLElement>('[data-course]');
  if (item === null) {
    throw new Error(`no row for ${title}`);
  }
  return item;
};
const more = () => screen.getByRole('button', { name: SHOW_MORE });
const titles = () =>
  [...document.querySelectorAll('[data-course]')].map(
    (item) => item.querySelector('b')?.textContent,
  );
const showDone = () => fireEvent.click(screen.getByRole('button', { name: 'Done' }));

beforeEach(() => {
  resetNavigation('/courses');
  vi.mocked(fetchCourses).mockReset();
});
afterEach(cleanup);

describe('My courses', () => {
  it('is headed My courses', () => {
    show(list([myCourse()]));
    expect(screen.getByRole('heading', { level: 1, name: 'My courses' })).toBeTruthy();
  });

  it('says so when there are no courses yet', () => {
    show(list([]));
    expect(screen.getByRole('heading', { level: 1, name: 'My courses' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'No courses yet' })).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('links each course to its page, without fetching it ahead of a click', () => {
    show(list([myCourse()]));
    const link = within(row('Fire safety at work')).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/courses/${COURSE_ID}`);
  });

  it('shows what kind of course it is and how long', () => {
    show(list([myCourse()]));
    expect(within(row('Fire safety at work')).getByText('Video')).toBeTruthy();
    expect(within(row('Fire safety at work')).getByText('12 min')).toBeTruthy();
  });

  it('shows a course nobody has opened as not started', () => {
    show(list([myCourse()]));
    expect(within(row('Fire safety at work')).getAllByText('Not started').length).toBeGreaterThan(
      0,
    );
  });

  it('shows how far a course in progress is, in words', () => {
    show(list([myCourse({ state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) })]));
    expect(within(row('Fire safety at work')).getByText('In progress')).toBeTruthy();
    expect(within(row('Fire safety at work')).getByText('40%')).toBeTruthy();
  });

  it('shows when a course was completed', () => {
    show(list([myCourse({ state: 'completed', completedAt: '2026-12-05T10:00:00.000Z' })]));
    showDone();
    const when = row('Fire safety at work').querySelector('time');
    expect(when?.getAttribute('datetime')).toBe('2026-12-05T10:00:00.000Z');
    expect(when?.textContent).toBe('Dec 5, 2026');
    expect(row('Fire safety at work').textContent).toContain('Completed');
  });

  it('lists a completed course that was taken offline, but not as a link', () => {
    show(
      list([
        myCourse({ state: 'completed', available: false, completedAt: '2026-12-05T10:00:00.000Z' }),
      ]),
    );
    showDone();
    expect(within(row('Fire safety at work')).queryByRole('link')).toBeNull();
    expect(row('Fire safety at work').textContent).toContain('no longer available');
  });

  it('lists a course completed before it had content with no kind', () => {
    show(list([legacyCourse()]));
    showDone();
    const listed = row('Manual handling');
    expect(within(listed).queryByRole('link')).toBeNull();
    expect(listed.textContent).toContain('Completed');
    expect(listed.textContent).toContain('no longer available');
    expect(listed.textContent).not.toMatch(/Video|Web page/);
  });
});

describe('finding a course', () => {
  const done = { state: 'completed' as const, completedAt: '2026-12-05T10:00:00.000Z' };
  const started = { state: 'in_progress' as const, attempt: attemptProgress({ progress: 0.4 }) };
  const all = () =>
    list([course(1, 'First', done), course(2, SECOND), course(3, 'Third', started)]);
  const search = (value: string) =>
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search your courses' }), {
      target: { value },
    });

  it.each([
    ['All', ['Third', SECOND, 'First']],
    ['In progress', ['Third']],
    ['Not started', [SECOND]],
    ['Done', ['First']],
  ])('shows under %s what belongs there', (name, expected) => {
    show(all());
    const tab = screen.getByRole('button', { name });
    fireEvent.click(tab);
    expect(tab.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual(expected);
  });

  it('searches by name, whatever the capitals', async () => {
    show(all());
    search(' LIFT ');
    expect(titles()).toEqual([SECOND]);
    search('nothing like it');
    expect(titles()).toEqual([]);
    expect(await screen.findByText('No course or lesson found.')).toBeTruthy();
  });
});

describe('the active course', () => {
  const started = { state: 'in_progress' as const, attempt: attemptProgress({ progress: 0.4 }) };
  const current = () => document.querySelector<HTMLElement>('[data-course][aria-current="true"]');
  const active = () => within(current()!);

  it('is the one already started, else the newest', () => {
    show(list([course(1, 'First'), course(2, SECOND, started)]));
    expect(active().getByText(SECOND)).toBeTruthy();
    cleanup();
    show(list([course(1, 'First'), course(2, SECOND)]));
    expect(active().getByText('First')).toBeTruthy();
  });

  it('changes when the learner picks another, and takes the focus', () => {
    show(list([course(1, 'First'), course(2, SECOND)]));
    fireEvent.click(screen.getByRole('button', { name: `Make active: ${SECOND}` }));
    expect(active().getByText(SECOND)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(SECOND);
    expect(titles()).toEqual([SECOND, 'First']);
    expect(window.location.search).toBe(`?course=${id(2)}`);
  });

  it('is the one the address asks for, and never one that is not there', () => {
    const first = list([course(1, 'First'), course(2, SECOND)]);
    renderInTheme(<Courses first={first} asked={id(2)} />);
    expect(active().getByText(SECOND)).toBeTruthy();
    cleanup();
    renderInTheme(<Courses first={first} asked="gone" />);
    expect(active().getByText('First')).toBeTruthy();
  });

  it('is left out once everything is finished', () => {
    show(list([legacyCourse()]));
    expect(current()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not started' }));
    expect(screen.getByText('No course is waiting to be started.')).toBeTruthy();
  });

  it('says when it is due, when that is known', () => {
    renderInTheme(<Courses first={list([course(1, 'First')])} due={{ [id(1)]: '2027-01-08' }} />);
    expect(active().getByText('due January 8')).toBeTruthy();
  });
});

describe('Show more courses', () => {
  it('never says there is nothing to do, or nothing finished, while more are waiting', () => {
    const done = { state: 'completed' as const, completedAt: '2026-12-05T10:00:00.000Z' };
    const waiting = 'None among the courses shown so far.';
    show(list([course(1, 'First', done)], 'cursor-2'));
    fireEvent.click(screen.getByRole('button', { name: 'Not started' }));
    expect(screen.getByText(waiting)).toBeTruthy();
    cleanup();
    show(list([course(1, 'First')], 'cursor-2'));
    showDone();
    expect(screen.getByText(waiting)).toBeTruthy();
  });

  it('leaves the active course where it is, also when one already started comes in', async () => {
    const started = { state: 'in_progress' as const, attempt: attemptProgress({ progress: 0.4 }) };
    answer({ ok: true, data: list([course(3, 'Started', started)]) });
    show(list([course(1, 'First'), course(2, SECOND)], 'cursor-2'));
    fireEvent.click(more());
    // The focus moves just after the row is there.
    await waitFor(() =>
      expect(document.activeElement).toBe(within(row('Started')).getByRole('link')),
    );
    expect(titles()).toEqual(['First', SECOND, 'Started']);
  });

  it('is not offered when the first page is all there is', () => {
    show(list([myCourse()]));
    expect(screen.queryByRole('button', { name: SHOW_MORE })).toBeNull();
  });

  it('asks for the next page by the cursor and adds it under the first', async () => {
    answer({ ok: true, data: list([course(2, SECOND)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(titles()).toEqual(['First', SECOND]));
    expect(fetchCourses).toHaveBeenCalledWith('cursor-2');
  });

  it.each([false, true])(
    'handles focus after a final page with no new courses (moved: %s)',
    async (moved) => {
      const first = course(1, 'First');
      const response = Promise.withResolvers<ClientResult<MyCourseList>>();
      vi.mocked(fetchCourses).mockReturnValueOnce(response.promise);
      show(list([first], 'cursor-2'));
      more().focus();
      fireEvent.click(more());
      const search = screen.getByRole('searchbox');
      if (moved) {
        search.focus();
      }
      response.resolve({ ok: true, data: list([first]) });

      await waitFor(() => expect(screen.queryByRole('button', { name: SHOW_MORE })).toBeNull());
      expect(titles()).toEqual(['First']);
      await waitFor(() => {
        const target = moved ? search : row('First').closest('[tabindex="-1"]');
        expect(target).not.toBeNull();
        expect(document.activeElement).toBe(target);
        expect(document.activeElement).not.toBe(document.body);
      });
    },
  );

  it('goes away after the last page', async () => {
    answer({ ok: true, data: list([course(2, SECOND)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(screen.queryByRole('button', { name: SHOW_MORE })).toBeNull());
  });

  it('asks once however often it is pressed while loading', async () => {
    answer({ ok: true, data: list([course(2, SECOND)], 'cursor-3') });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    fireEvent.click(more());
    await waitFor(() => expect(titles()).toHaveLength(2));
    expect(fetchCourses).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the first course it added and says how many are shown', async () => {
    answer({ ok: true, data: list([course(2, SECOND)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(document.activeElement).toBe(within(row(SECOND)).getByRole('link')));
    expect(screen.getByRole('status').textContent).toBe('Loaded 2 enrolled courses.');
  });

  it('takes focus to the page when what it added is under the other filter', async () => {
    answer({ ok: true, data: list([course(2, SECOND, { state: 'completed' })]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(screen.getByRole('button', { name: 'Not started' }));
    fireEvent.click(more());
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(screen.getByRole('status').textContent).toBe('Loaded 2 enrolled courses.');
  });

  it('keeps focus in the list when the first course added cannot be opened', async () => {
    const gone = {
      available: false,
      state: 'completed' as const,
      completedAt: '2026-12-05T10:00:00.000Z',
    };
    answer({ ok: true, data: list([course(2, SECOND, gone)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    showDone();
    fireEvent.click(more());
    await waitFor(() => expect(document.activeElement).toBe(row(SECOND)));
    expect(row(SECOND).getAttribute('tabindex')).toBe('-1');
  });

  it('does not list a course twice when the pages overlap', async () => {
    answer({ ok: true, data: list([course(1, 'First'), course(2, SECOND)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(titles()).toEqual(['First', SECOND]));
  });

  it('says so when the next page fails, keeps the list, and tries again when asked', async () => {
    refuse('internal', 500);
    answer({ ok: true, data: list([course(2, SECOND)]) });
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await screen.findByText('More courses could not load.');
    expect(titles()).toEqual(['First']);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(titles()).toEqual(['First', SECOND]));
    expect(screen.queryByText('More courses could not load.')).toBeNull();
  });

  it.each([false, true])(
    'keeps keyboard focus when the last page adds no rows after retry (moved: %s)',
    async (moved) => {
      const first = course(1, 'First');
      refuse('internal', 500);
      const response = Promise.withResolvers<ClientResult<MyCourseList>>();
      vi.mocked(fetchCourses).mockReturnValueOnce(response.promise);
      show(list([first], 'cursor-2'));
      fireEvent.click(more());
      const retry = await screen.findByRole('button', { name: 'Try again' });
      retry.focus();
      fireEvent.click(retry);
      const search = screen.getByRole('searchbox');
      if (moved) {
        search.focus();
      }
      response.resolve({ ok: true, data: list([first]) });

      await waitFor(() => expect(screen.queryByRole('button', { name: SHOW_MORE })).toBeNull());
      await waitFor(() => {
        const target = moved ? search : row('First').closest('[tabindex="-1"]');
        expect(target).not.toBeNull();
        expect(document.activeElement).toBe(target);
        expect(document.activeElement).not.toBe(document.body);
      });
    },
  );

  it.each([
    ['the sign-in has ended', 'unauthenticated', 401],
    ['an administrator turned off the account', 'deactivated', 403],
    ['the cursor is no longer good', 'validation_failed', 400],
  ])('asks the server for the page again when %s', async (_name, code, status) => {
    refuse(code, status);
    show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('More courses could not load.')).toBeNull();
  });

  it('starts again from the first page when the server sends a fresh one', async () => {
    answer({ ok: true, data: list([course(2, SECOND)]) });
    const view = show(list([course(1, 'First')], 'cursor-2'));
    fireEvent.click(more());
    await waitFor(() => expect(titles()).toHaveLength(2));
    view.rerender(<Courses first={list([course(3, 'Newest'), course(1, 'First')], 'cursor-9')} />);
    expect(titles()).toEqual(['Newest', 'First']);
    expect(more()).toBeTruthy();
  });

  it.each([null, 'validation_failed', 'deactivated'] as const)(
    'paginates a fresh first page while an obsolete request settles (refusal: %s)',
    async (code) => {
      const old = Promise.withResolvers<ClientResult<MyCourseList>>();
      const current = Promise.withResolvers<ClientResult<MyCourseList>>();
      vi.mocked(fetchCourses).mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
      const view = show(list([course(1, 'First')], 'old-cursor'));
      fireEvent.click(more());
      view.rerender(<Courses first={list([course(2, 'Newest')], 'new-cursor')} />);
      fireEvent.click(more());
      expect(vi.mocked(fetchCourses).mock.calls).toEqual([['old-cursor'], ['new-cursor']]);

      await act(async () =>
        old.resolve(
          code
            ? {
                ok: false,
                failure: { code, status: code === 'deactivated' ? 403 : 400, requestId: null },
              }
            : { ok: true, data: list([course(3, 'Obsolete')]) },
        ),
      );
      expect(titles()).toEqual(['Newest']);
      expect(navigation.refresh).not.toHaveBeenCalled();
      fireEvent.click(more());
      expect(fetchCourses).toHaveBeenCalledTimes(2);

      await act(async () => current.resolve({ ok: true, data: list([course(4, SECOND)]) }));
      expect(titles()).toEqual(['Newest', SECOND]);
    },
  );

  it('ignores an expired cursor after leaving the courses screen', async () => {
    const pending = Promise.withResolvers<ClientResult<MyCourseList>>();
    vi.mocked(fetchCourses).mockReturnValueOnce(pending.promise);
    const view = show(list([course(1, 'First')], 'old-cursor'));
    fireEvent.click(more());
    view.unmount();
    await act(async () =>
      pending.resolve({
        ok: false,
        failure: { code: 'validation_failed', status: 400, requestId: null },
      }),
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
  });
});

it('shows a lesson added to a finished course as something to do, with how far it is now', () => {
  const grown = {
    state: 'completed' as const,
    completedAt: '2026-12-05T10:00:00.000Z',
    itemCounts: { total: 3, completed: 2 },
  };
  show(list([course(2, SECOND, grown)]));
  fireEvent.click(screen.getByRole('button', { name: 'In progress' }));
  expect(within(row(SECOND)).getByText('1 required lesson left')).toBeTruthy();
  expect(within(row(SECOND)).getByText('66%')).toBeTruthy();
  showDone();
  expect(screen.getByText('Courses you finish show here.')).toBeTruthy();
});
