import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { noteAdminNavigation } from '../../../../_ui/navigation-intent';
import { useCopyCourse } from '../useCopyCourse';
import { useDeleteCourse } from '../useDeleteCourse';
import { usePublish } from '../usePublish';

const answer = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({
  publishCourseAction: answer,
  copyCourseAction: answer,
  deleteCourseAction: answer,
}));

const COURSE = aCourse({ content: null, moduleCounts: { modules: 1, items: 1 } });
const CHANGES = [
  {
    name: 'published',
    use: () => usePublish(COURSE_ID).change.bind(null, true),
    said: { kind: 'done', state: 'published' },
    next: `/admin/courses/${COURSE_ID}/published`,
  },
  {
    name: 'copied',
    use: () => useCopyCourse(COURSE).start,
    said: { kind: 'copied', id: 'c2' },
    next: '/admin/courses/c2?copied=1',
  },
  {
    name: 'deleted',
    use: () => useDeleteCourse(COURSE, vi.fn()).confirm.bind(null, false),
    said: { kind: 'deleted' },
    next: '/admin/courses?deleted=1',
  },
];

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

/** Presses the button, and gives what happens then into the test's hands. */
function press(use: () => () => Promise<void>, said: unknown) {
  let arrive = (): void => undefined;
  answer.mockReturnValue(new Promise((resolve) => (arrive = () => resolve(said))));
  const { result, unmount } = renderHook(use);
  let done = Promise.resolve();
  act(() => void (done = result.current()));
  const answered = () =>
    act(async () => {
      arrive();
      await done;
    });
  return { leave: unmount, answered };
}

describe.each(CHANGES)('once a course is $name', ({ use, said, next }) => {
  it('goes on for whoever is still there', async () => {
    await press(use, said).answered();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(next);
  });

  it('leaves someone who went elsewhere where they are', async () => {
    const { leave, answered } = press(use, said);
    leave();
    await answered();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('keeps a navigation that has started while the old page is still shown', async () => {
    const { answered } = press(use, said);
    noteAdminNavigation();
    await answered();
    expect(router.push).not.toHaveBeenCalled();
  });
});
