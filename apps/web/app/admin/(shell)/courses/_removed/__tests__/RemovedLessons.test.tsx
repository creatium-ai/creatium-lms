import type { RemovedItem } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { itemId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { CoursePanel, type CoursePanelProps } from '../../_course/CoursePanel';
import { REMOVED_COPY as C } from '../copy';

const actions = vi.hoisted(() => ({ restoreLessonAction: vi.fn() }));
vi.mock('../actions', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const TIMES = { removedAt: '2024-11-05T10:00:00.000Z', keptUntil: '2024-12-05T10:00:00.000Z' };
const LADDERS: RemovedItem = {
  ...TIMES,
  id: itemId(8),
  title: 'Ladders',
  removal: '2024-11-05T10:00:00.000001Z',
  kind: 'video',
  started: true,
};
const ROPES: RemovedItem = {
  ...TIMES,
  id: itemId(9),
  title: 'Ropes',
  removal: '2024-11-05T10:00:00.000002Z',
  kind: 'page',
  started: false,
};

const panel = (lessons: RemovedItem[] | null, changes: Partial<CoursePanelProps> = {}) => (
  <CoursePanel
    course={aCourse({ published: false, moduleCounts: { modules: 2, items: 2 } })}
    state="ready"
    content={{ kind: 'modules', modules: theModules() }}
    removed={lessons && { lessons, next: null }}
    {...changes}
  />
);
const show = (...given: Parameters<typeof panel>) => renderInTheme(panel(...given));
const opener = () => screen.queryByRole('button', { name: C.title });
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => within(screen.getByRole('dialog'));
const open = () => userEvent.click(button(C.title));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the way to the removed lessons', () => {
  it('is on the course while there are some', () => {
    show([LADDERS]);
    expect(opener()).toBeTruthy();
  });

  it.each<[string, Parameters<typeof panel>]>([
    ['there are none', [[]]],
    ['they could not be read', [null]],
    [
      'the course cannot be changed',
      [[LADDERS], { content: { kind: 'modules', modules: theModules({ canChange: false }) } }],
    ],
  ])('is not there when %s', (_when, given) => {
    show(...given);
    expect(opener()).toBeNull();
  });

  it('is all that an empty course has beside its curriculum', () => {
    show([LADDERS], { state: 'no_content' });
    expect(opener()).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit content' })).toBeNull();
  });
});

describe('the removed lessons', () => {
  it('say what they are, until when they are kept, and that work comes back', async () => {
    show([LADDERS, ROPES]);
    await open();
    const [ladders, ropes] = dialog()
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(ladders).toContain('Video Removed 5 Nov 2024Kept until 5 Dec 2024');
    expect(ladders).toContain(C.started);
    expect(ropes).toContain('Page Removed 5 Nov 2024');
    expect(ropes).not.toContain(C.started);
  });

  it('come back one by one; what is said has the focus, and the way in stays', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'restored', module: 'Practice' });
    const { rerender } = show([LADDERS]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    expect(actions.restoreLessonAction).toHaveBeenCalledWith(
      COURSE_ID,
      LADDERS.id,
      LADDERS.removal,
      undefined,
    );
    const said = await dialog().findByText('“Ladders” is back, at the end of “Practice”.');
    expect(document.activeElement?.contains(said)).toBe(true);

    rerender(panel([]));
    expect(dialog().getByText(C.none)).toBeTruthy();
    await userEvent.click(button(C.done));
    await waitFor(() => expect(document.activeElement).toBe(opener()));
    await open();
    expect(dialog().queryByText(/is back/)).toBeNull();
  });

  it('are seen by learners at once in a published course', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'restored', module: 'Practice' });
    show([ROPES], {
      course: aCourse({ published: true, moduleCounts: { modules: 2, items: 2 } }),
      state: 'published',
    });
    await open();
    expect(dialog().getByText(C.published, { exact: false })).toBeTruthy();
    await userEvent.click(button('Restore to published course: Ropes'));
    expect(actions.restoreLessonAction).toHaveBeenCalledWith(
      COURSE_ID,
      ROPES.id,
      ROPES.removal,
      true,
    );
    expect((await dialog().findByText(/is back/)).textContent).toContain('Learners see it now.');
  });

  it('requires an explicit published restore after refreshing an old draft dialog', async () => {
    const next = { ...ROPES, removal: '2024-11-06T10:00:00.000002Z' };
    actions.restoreLessonAction
      .mockResolvedValueOnce({
        kind: 'restore_needs_confirmation',
        list: { kind: 'read', page: { lessons: [next], next: null } },
      })
      .mockResolvedValueOnce({ kind: 'restored', module: 'Practice' });
    show([ROPES]);
    await open();
    await userEvent.click(button('Restore Ropes'));

    const notice = await dialog().findByRole('alert');
    expect(notice.textContent).toContain('was published');
    expect(document.activeElement?.contains(notice)).toBe(true);
    expect(actions.restoreLessonAction).toHaveBeenCalledTimes(1);

    await userEvent.click(button('Restore to published course: Ropes'));
    expect(actions.restoreLessonAction).toHaveBeenLastCalledWith(
      COURSE_ID,
      ROPES.id,
      next.removal,
      true,
    );
    expect((await dialog().findByText(/is back/)).textContent).toContain('Learners see it now.');
  });

  it('stay, with the reason, when one does not fit', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'in_the_way', why: 'module_full' });
    show([ROPES]);
    await open();
    await userEvent.click(button('Restore Ropes'));
    expect((await dialog().findByRole('alert')).textContent).toMatch(/last module already has 100/);
    expect(button('Restore Ropes')).toBeTruthy();
  });

  it('stay when one was removed again meanwhile: with its new name, for a restore of that', async () => {
    const now = { ...LADDERS, title: 'Ladders at work', removal: '2024-11-06T10:00:00.000001Z' };
    const list = { kind: 'read', page: { lessons: [now, ROPES], next: null } };
    actions.restoreLessonAction.mockResolvedValueOnce({ kind: 'removed_again', list });
    show([LADDERS, ROPES]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    const said = await dialog().findByRole('alert');
    expect(said.textContent).toContain('It was restored and removed again since you opened');
    expect(document.activeElement?.contains(said)).toBe(true);
    actions.restoreLessonAction.mockResolvedValue({ kind: 'restored', module: 'Practice' });
    await userEvent.click(button('Restore Ladders at work'));
    const asked = [COURSE_ID, now.id, now.removal, undefined];
    expect(actions.restoreLessonAction).toHaveBeenLastCalledWith(...asked);
  });

  it('keep their rows when they could not be read again', async () => {
    const list = { kind: 'unreachable' };
    actions.restoreLessonAction.mockResolvedValue({ kind: 'removed_again', list });
    show([LADDERS, ROPES]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    expect((await dialog().findByRole('alert')).textContent).not.toContain('up to date');
    expect(dialog().getAllByRole('listitem')).toHaveLength(2);
  });

  it('are asked for once, however often the button is pressed', async () => {
    actions.restoreLessonAction.mockReturnValue(new Promise(() => undefined));
    show([LADDERS, ROPES]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    await userEvent.click(button('Restore Ropes'));
    expect(actions.restoreLessonAction).toHaveBeenCalledTimes(1);
  });

  it('say so when no answer came', async () => {
    actions.restoreLessonAction.mockRejectedValue(new Error('offline'));
    show([ROPES]);
    await open();
    await userEvent.click(button('Restore Ropes'));
    expect((await dialog().findByRole('alert')).textContent).toContain('could not be reached');
  });
});
