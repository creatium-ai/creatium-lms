import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { readJoiningAction, startAgainAction } from '../../_actions/actions';
import { START_AGAIN as C } from '../../_copy/copy';
import { abilitiesOf } from '../abilities';
import { CourseScreen, type Mark } from '../CourseScreen';
import { chooseCourseAction, openMore } from './course-menu';

const COPY_ID = '22222222-2222-4222-8222-222222222299';
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({
  readJoiningAction: vi.fn(),
  startAgainAction: vi.fn(),
}));

const ADMIN = ['courses.manage', 'enrolments.manage'];
interface Shown {
  published?: boolean;
  permissions?: string[];
  learners?: number;
  mark?: Mark;
}
function show({ published = true, permissions = ADMIN, learners, mark = null }: Shown = {}) {
  const made = { content: null, moduleCounts: { modules: 1, items: 1 } };
  renderInTheme(
    <CourseScreen
      view={{ kind: 'course', course: aCourse({ ...made, published }) }}
      assigned={null}
      learners={null}
      counts={learners === undefined ? null : { learners, completed: 0 }}
      abilities={abilitiesOf(permissions)}
      mark={mark}
    />,
  );
}
const question = () => screen.findByRole('alertdialog');
const end = () => screen.queryByRole('switch', { name: C.endJoining });
const confirm = async () =>
  fireEvent.click(within(await question()).getByRole('button', { name: C.confirm }));
const sent = () => vi.mocked(startAgainAction).mock.calls.map(([id, , ends]) => [id, ends]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readJoiningAction).mockResolvedValue({ enabled: true });
  vi.mocked(startAgainAction).mockResolvedValue({ kind: 'copied', id: COPY_ID });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('starting a course again with new people', () => {
  it('says first what happens to the course, and makes nothing when that is cancelled', async () => {
    show();
    chooseCourseAction(C.action);
    const asked = await question();
    expect(asked.textContent).toContain(C.body);
    fireEvent.click(within(asked).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(startAgainAction).not.toHaveBeenCalled();
  });

  it('opens the copy, and leaves the first course open unless told otherwise', async () => {
    show();
    chooseCourseAction(C.action);
    await question();
    expect(end()?.getAttribute('aria-checked')).toBe('false');
    await confirm();
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COPY_ID}?again=1`),
    );
    expect(sent()).toEqual([[COURSE_ID, false]]);
  });

  it('can end the joining, and says so on the copy when that did not work', async () => {
    const half = { kind: 'copied', id: COPY_ID, stillOffered: true } as const;
    vi.mocked(startAgainAction).mockResolvedValue(half);
    show();
    chooseCourseAction(C.action);
    await question();
    fireEvent.click(end()!);
    await confirm();
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COPY_ID}?offered=1`),
    );
    expect(sent()).toEqual([[COURSE_ID, true]]);
  });

  it('asks about joining only where people can join, and by someone who may change that', async () => {
    vi.mocked(readJoiningAction).mockResolvedValue({ enabled: false });
    show();
    chooseCourseAction(C.action);
    await question();
    expect(end()).toBeNull();
    cleanup();

    vi.mocked(readJoiningAction).mockClear();
    show({ permissions: ['courses.manage'] });
    chooseCourseAction(C.action);
    await question();
    expect(end()).toBeNull();
    expect(readJoiningAction).not.toHaveBeenCalled();
  });

  it('asks about it also where people join with a code', async () => {
    const code = { text: 'ABCD2345', until: null, listed: true };
    vi.mocked(readJoiningAction).mockResolvedValue({ enabled: false, code });
    show();
    chooseCourseAction(C.action);
    await question();
    expect(end()).not.toBeNull();
  });

  it('still offers it when nobody can tell whether people can join', async () => {
    vi.mocked(readJoiningAction).mockRejectedValue(new Error('lost'));
    show();
    chooseCourseAction(C.action);
    await question();
    expect(end()).not.toBeNull();
  });

  it('is for a course that has had people, not for a new draft', () => {
    const offered = () => openMore().queryByRole('menuitem', { name: C.action });
    show({ published: false });
    expect(offered()).toBeNull();
    cleanup();
    show({ published: false, learners: 3 });
    expect(offered()).not.toBeNull();
  });

  it('says on the new page what it is, and what is left to do', () => {
    show({ published: false, mark: 'again' });
    expect(screen.getByText(C.again, { exact: false })).toBeTruthy();
    cleanup();
    show({ published: false, mark: 'offered' });
    expect(screen.getByText(C.offered, { exact: false })).toBeTruthy();
  });
});
