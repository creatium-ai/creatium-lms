import type { RemovedItem } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { itemId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { CoursePanel, type CoursePanelProps } from '../../_course/CoursePanel';
import { REMOVED_COPY as C } from '../copy';
import type { PageResult } from '../load';

const actions = vi.hoisted(() => ({ olderLessonsAction: vi.fn(), restoreLessonAction: vi.fn() }));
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

beforeEach(() => {
  actions.olderLessonsAction.mockReset();
  actions.restoreLessonAction.mockReset();
});
afterEach(cleanup);

describe('a restore while the course is being read again', () => {
  it('keeps the reply but retires stale actions when the list cannot be read', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'restored', module: 'Practice' });
    const { rerender } = show([LADDERS, ROPES]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    const reply = await dialog().findByText(/is back/);
    rerender(panel(null));
    expect(dialog().getByText(/is back/)).toBe(reply);
    expect(document.activeElement?.contains(reply)).toBe(true);
    expect(dialog().queryByRole('button', { name: 'Restore Ropes' })).toBeNull();
    expect(dialog().getByText(/could not be read/)).toBeTruthy();
    await userEvent.click(button(C.done));
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('keeps the reason when the last removed lesson of an empty course is gone', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'gone' });
    const { rerender } = show([LADDERS], { state: 'no_content' });
    await open();
    await userEvent.click(button('Restore Ladders'));
    const reply = await dialog().findByText(/no longer here/);
    rerender(panel([], { state: 'no_content' }));
    expect(dialog().getByText(/no longer here/)).toBe(reply);
    expect(document.activeElement?.contains(reply)).toBe(true);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('keeps focus on another lesson chosen while the reply was pending', async () => {
    const pending = Promise.withResolvers<{ kind: 'restored'; module: string }>();
    actions.restoreLessonAction.mockReturnValue(pending.promise);
    show([LADDERS, ROPES]);
    await open();
    await userEvent.click(button('Restore Ladders'));
    await userEvent.tab();
    const next = button('Restore Ropes');
    expect(document.activeElement).toBe(next);
    await act(async () => pending.resolve({ kind: 'restored', module: 'Practice' }));
    expect(dialog().getByText(/is back/)).toBeTruthy();
    expect(document.activeElement).toBe(next);
  });
});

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
    const [ladders, ropes] = dialog().getAllByRole('listitem');
    if (!ladders || !ropes) {
      throw new Error('Expected both removed lessons');
    }
    expect(ladders.textContent).toMatch(
      /Video Removed \d{1,2} Nov 2024Kept until \d{1,2} Dec 2024/,
    );
    expect(ladders.textContent).toContain(C.started);
    expect(ropes.textContent).toMatch(/Page Removed \d{1,2} Nov 2024/);
    expect(ropes.textContent).not.toContain(C.started);
    expect(Array.from(ladders.querySelectorAll('time'), (time) => time.dateTime)).toEqual([
      TIMES.removedAt,
      TIMES.keptUntil,
    ]);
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

  it('requires the published action when the course is live', async () => {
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
    expect(await dialog().findByText('“Ropes” is back, at the end of “Practice”.')).toBeTruthy();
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
    expect(await dialog().findByText('“Ropes” is back, at the end of “Practice”.')).toBeTruthy();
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

  it('uses the fresh cursor immediately after a restore conflict rereads the list', async () => {
    const oldPage = Promise.withResolvers<PageResult>();
    const freshPage = Promise.withResolvers<PageResult>();
    const now = { ...LADDERS, title: 'Fresh removal', removal: '2024-11-06T10:00:00.000001Z' };
    actions.olderLessonsAction
      .mockReturnValueOnce(oldPage.promise)
      .mockReturnValueOnce(freshPage.promise);
    actions.restoreLessonAction.mockResolvedValueOnce({
      kind: 'removed_again',
      list: { kind: 'read', page: { lessons: [now], next: 'fresh-cursor' } },
    });
    show([LADDERS], { removed: { lessons: [LADDERS], next: 'old-cursor' } });
    await open();
    await userEvent.click(button(C.more));
    await userEvent.click(button('Restore Ladders'));
    await dialog().findByText('Fresh removal');
    await userEvent.click(button(C.more));
    expect(actions.olderLessonsAction.mock.calls).toEqual([
      [COURSE_ID, 'old-cursor'],
      [COURSE_ID, 'fresh-cursor'],
    ]);
    await act(async () =>
      oldPage.resolve({ kind: 'read', page: { lessons: [ROPES], next: null } }),
    );
    expect(dialog().queryByText('Ropes')).toBeNull();
    await act(async () => freshPage.resolve({ kind: 'read', page: { lessons: [], next: null } }));
    expect(dialog().getAllByRole('listitem')).toHaveLength(1);
  });

  it.each(['old-cursor', 'fresh-cursor'])(
    'uses only the effective %s after the server refreshes the first page',
    async (cursor) => {
      const pending = Promise.withResolvers<PageResult>();
      actions.olderLessonsAction
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce({ kind: 'read', page: { lessons: [ROPES], next: null } });
      const { rerender } = show([LADDERS], { removed: { lessons: [LADDERS], next: 'old-cursor' } });
      await open();
      await userEvent.click(button(C.more));
      rerender(panel([LADDERS], { removed: { lessons: [LADDERS], next: cursor } }));
      if (cursor === 'fresh-cursor') {
        await userEvent.click(button(C.more));
        expect(actions.olderLessonsAction).toHaveBeenLastCalledWith(COURSE_ID, cursor);
      }
      await act(async () =>
        pending.resolve({
          kind: 'read',
          page: { lessons: [{ ...ROPES, title: 'Earlier response' }], next: null },
        }),
      );
      expect(
        dialog().getByText(cursor === 'old-cursor' ? 'Earlier response' : 'Ropes'),
      ).toBeTruthy();
      expect(actions.olderLessonsAction).toHaveBeenCalledTimes(cursor === 'old-cursor' ? 1 : 2);
    },
  );

  it('returns to the draft action when a later course view shows it was unpublished', async () => {
    actions.restoreLessonAction
      .mockResolvedValueOnce({
        kind: 'restore_needs_confirmation',
        list: { kind: 'read', page: { lessons: [ROPES], next: null } },
      })
      .mockResolvedValueOnce({ kind: 'restored', module: 'Practice' });
    const { rerender } = show([ROPES]);
    await open();
    await userEvent.click(button('Restore Ropes'));
    await dialog().findByRole('button', { name: 'Restore to published course: Ropes' });
    rerender(panel([ROPES], { course: aCourse({ published: true }), state: 'published' }));
    rerender(panel([ROPES]));
    expect(dialog().queryByText(/Choose Restore to published course/)).toBeNull();
    await userEvent.click(button('Restore Ropes'));
    expect(actions.restoreLessonAction).toHaveBeenLastCalledWith(
      COURSE_ID,
      ROPES.id,
      ROPES.removal,
      undefined,
    );
    expect((await dialog().findByRole('status')).textContent).toContain(
      '“Ropes” is back, at the end of “Practice”.',
    );
    expect(dialog().queryByText(/Learners see it now/)).toBeNull();
  });

  it('keeps an unrelated restore warning when publication changes', async () => {
    actions.restoreLessonAction.mockResolvedValue({ kind: 'in_the_way', why: 'module_full' });
    const { rerender } = show([ROPES], {
      course: aCourse({ published: true }),
      state: 'published',
    });
    await open();
    await userEvent.click(button('Restore to published course: Ropes'));
    await dialog().findByText(/last module already has 100/);
    rerender(panel([ROPES]));
    expect(dialog().getByRole('alert').textContent).toContain('last module already has 100');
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
