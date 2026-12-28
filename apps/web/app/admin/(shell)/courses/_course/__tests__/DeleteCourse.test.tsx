import { banner, chooseCourseAction as press, more, openMore } from './course-menu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { deleteCourseAction, publishCourseAction } from '../../_actions/actions';
import type { DeleteResult } from '../../_actions/delete';
import { abilitiesOf } from '../abilities';
import { CourseScreen, type CourseScreenProps } from '../CourseScreen';

const ALERT = '[role="alert"]';
const reveal = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({
  deleteCourseAction: vi.fn(),
  publishCourseAction: vi.fn(),
}));

// An author cannot see who is enrolled, so only the API can say whether the course may go.
const AUTHOR = abilitiesOf(['courses.manage']);
const DIVIDED = aCourse({ content: null, moduleCounts: { modules: 1, items: 1 } });
const screenOf = (view: CourseScreenProps['view']) => (
  <CourseScreen view={view} assigned={null} learners={null} abilities={AUTHOR} mark={null} />
);
const show = (course = DIVIDED) => {
  const shown = renderInTheme(screenOf({ kind: 'course', course }));
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
  return shown;
};
const agree = (name: string) =>
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));
const closed = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
const refused = () => banner().getByText(/cannot be deleted/).textContent;

beforeEach(() => {
  vi.mocked(deleteCourseAction).mockReset().mockResolvedValue({ kind: 'deleted' });
  vi.mocked(publishCourseAction).mockReset();
  router.push.mockReset();
  Element.prototype.scrollIntoView = reveal.mockReset();
});
afterEach(cleanup);

describe('deleting a course', () => {
  it('asks first, and says what comes back, what does not and which can be deleted', async () => {
    show();
    press('Delete course');
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain('Handling price objections');
    expect(question.textContent).toContain('You can restore it for 30 days');
    expect(question.textContent).toContain('learning paths do not come back');
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(deleteCourseAction).not.toHaveBeenCalled();
    await closed();
    expect(document.activeElement).toBe(more());
  });

  it.each([
    ['the courses', DIVIDED, '/admin/courses?deleted=1'],
    ['the courses, without content', aCourse({ content: null }), '/admin/courses?deleted=1'],
    ['those on their own', aCourse(), '/admin/courses/library/own?deleted=1'],
  ])('goes back to the list it was in: %s', async (_list, course, expected) => {
    show(course);
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(expected));
    expect(deleteCourseAction).toHaveBeenCalledWith(COURSE_ID, true);
  });

  it('says it was deleted, not that it never existed, until the list is there', async () => {
    const { rerender } = show();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    rerender(screenOf({ kind: 'missing' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('This course was deleted');
  });

  it('sends one request, however often the button is pressed', async () => {
    let answer: (result: DeleteResult) => void = () => undefined;
    vi.mocked(deleteCourseAction).mockReturnValue(new Promise((done) => (answer = done)));
    show();
    press('Delete course');
    agree('Delete course');
    fireEvent.click(within(screen.getByRole('alertdialog')).getAllByRole('button').at(-1)!);
    answer({ kind: 'deleted' });
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(deleteCourseAction).toHaveBeenCalledTimes(1);
  });
});

describe('a draft that someone else published meanwhile', () => {
  const DRAFT = { ...DIVIDED, published: false };
  const published = () => screenOf({ kind: 'course', course: { ...DRAFT, published: true } });
  const told = () => banner().queryByText(/published this course in the meantime/);
  const tryIt = async () => {
    vi.mocked(deleteCourseAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    const shown = show(DRAFT);
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(told()).toBeTruthy());
    await closed();
    return shown;
  };

  it('is not deleted, and says so, also once the page has read it again', async () => {
    const { rerender } = await tryIt();
    expect(deleteCourseAction).toHaveBeenCalledWith(COURSE_ID, false);
    expect(router.push).not.toHaveBeenCalled();
    rerender(published());
    expect(told()?.textContent).toContain('so it was not deleted');
    expect(openMore().getByRole('menuitem', { name: 'Unpublish' })).toBeTruthy();
  });

  it('is brought into view again, as the page gets a button above it', async () => {
    const { rerender } = await tryIt();
    expect(reveal).toHaveBeenCalledTimes(1);
    rerender(published());
    expect(reveal).toHaveBeenCalledTimes(2);
    expect(reveal.mock.contexts.at(-1)).toBe(told()?.closest(ALERT));
  });

  it.each(['has read it again', 'still shows a draft'])(
    'is deleted when that is agreed to once more, on a page that %s',
    async (page) => {
      const { rerender } = await tryIt();
      if (page === 'has read it again') {
        rerender(published());
      }
      press('Delete course');
      agree('Delete course');
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(deleteCourseAction).toHaveBeenLastCalledWith(COURSE_ID, true);
    },
  );

  it('is not deleted either when the page reads it again behind the open question', async () => {
    vi.mocked(deleteCourseAction).mockResolvedValueOnce({ kind: 'published_meanwhile' });
    const { rerender } = show(DRAFT);
    press('Delete course');
    rerender(published());
    agree('Delete course');
    await waitFor(() => expect(told()?.textContent).toContain('so it was not deleted'));
    expect(vi.mocked(deleteCourseAction).mock.calls).toEqual([[COURSE_ID, false]]);
    await closed();

    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(deleteCourseAction).toHaveBeenLastCalledWith(COURSE_ID, true);
  });

  it('is asked about anew when the question was closed and opened again', async () => {
    const { rerender } = show(DRAFT);
    press('Delete course');
    rerender(published());
    agree('Cancel');
    await closed();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(vi.mocked(deleteCourseAction).mock.calls).toEqual([[COURSE_ID, true]]);
  });

  it('stops saying it once it is a draft again, and asks as for any draft', async () => {
    const { rerender } = await tryIt();
    rerender(published());
    rerender(screenOf({ kind: 'course', course: DRAFT }));
    expect(told()).toBeNull();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(deleteCourseAction).toHaveBeenLastCalledWith(COURSE_ID, false);
  });
});

describe('a published course that is a draft by now, behind the open question', () => {
  const draft = () => screenOf({ kind: 'course', course: { ...DIVIDED, published: false } });
  const agreeOverDraft = () => {
    const { rerender } = show();
    press('Delete course');
    rerender(draft());
    agree('Delete course');
  };

  it('is deleted, as the person agreed to more than that', async () => {
    agreeOverDraft();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(vi.mocked(deleteCourseAction).mock.calls).toEqual([[COURSE_ID, true]]);
  });

  it('says why when it cannot be, in the words for a draft', async () => {
    vi.mocked(deleteCourseAction).mockResolvedValue({ kind: 'conflict' });
    agreeOverDraft();
    await waitFor(() => expect(refused()).toContain('Learners cannot open it'));
  });
});

describe('a course that cannot be deleted', () => {
  beforeEach(() => {
    vi.mocked(deleteCourseAction).mockResolvedValue({ kind: 'conflict' });
  });

  it('says why, and points to unpublishing', async () => {
    show();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(refused()).toContain('Unpublish it instead'));
    expect(refused()).toContain('enrolled');
    await closed();
    expect(document.activeElement).toBe(more());
    fireEvent.click(screen.getByRole('tab', { name: /^People/ }));
    expect(refused()).toContain('Unpublish it instead');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('brings the reason into view each time', async () => {
    show();
    for (const times of [1, 2]) {
      press('Delete course');
      agree('Delete course');
      await waitFor(() => expect(reveal).toHaveBeenCalledTimes(times));
      expect(reveal.mock.contexts.at(-1)).toBe(
        banner()
          .getByText(/cannot be/)
          .closest(ALERT),
      );
      expect(reveal).toHaveBeenLastCalledWith({ block: 'nearest' });
      await closed();
    }
  });

  it('does not tell the person to unpublish what is not published', async () => {
    show({ ...DIVIDED, published: false });
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(refused()).toContain('Learners cannot open it'));
    expect(refused()).not.toContain('Unpublish');
  });

  it('stops saying it once the course is unpublished', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'ready' });
    const { rerender } = show();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(refused()).toBeTruthy());
    await closed();
    press('Unpublish');
    agree('Unpublish');
    await waitFor(() => expect(banner().getByText(/^Unpublished\. /)).toBeTruthy());
    rerender(screenOf({ kind: 'course', course: { ...DIVIDED, published: false } }));
    expect(banner().queryByText(/cannot be deleted/)).toBeNull();
  });

  it('says so when the LMS gives no answer', async () => {
    vi.mocked(deleteCourseAction).mockRejectedValue(new Error('offline'));
    show();
    press('Delete course');
    agree('Delete course');
    await waitFor(() => expect(banner().getByText(/could not be reached/)).toBeTruthy());
  });
});
