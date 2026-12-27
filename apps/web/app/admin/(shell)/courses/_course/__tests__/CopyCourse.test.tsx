import { companyLimitMessage } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCoach, aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeToolAction, copyCourseAction, publishCourseAction } from '../../_actions/actions';
import type { CopyResult } from '../../_actions/copy';
import { defaultPhotoOf } from '../../_cover/picture';
import { abilitiesOf } from '../abilities';
import { CourseScreen, type Mark } from '../CourseScreen';

const COPY_ID = '22222222-2222-4222-8222-222222222299';
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({
  changeToolAction: vi.fn(),
  copyCourseAction: vi.fn(),
  publishCourseAction: vi.fn(),
}));

const COURSE = aCourse({ content: null, moduleCounts: { modules: 1, items: 1 } });
const TOOLS = [
  { id: '22222222-2222-4222-8222-2222222222a1', name: 'Quiz tool' },
  { id: '22222222-2222-4222-8222-2222222222a2', name: 'Practice coach' },
];
const OF_TOOL = aCourse({
  published: false,
  content: { kind: 'lti', toolId: TOOLS[0]?.id ?? '', url: 'https://quiz.example.org/launch' },
});
const screenOf = (mark: Mark, course: typeof COURSE) => (
  <CourseScreen
    view={{ kind: 'course', course }}
    assigned={null}
    learners={null}
    abilities={abilitiesOf(['courses.manage'])}
    mark={mark}
    tools={course.content?.kind === 'lti' ? { kind: 'list', tools: TOOLS } : undefined}
  />
);
/** What it returns shows the course as it was read again. */
const show = (mark: Mark = null, course = COURSE) => {
  const { rerender } = renderInTheme(screenOf(mark, course));
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
  return (now: typeof COURSE) => rerender(screenOf(mark, now));
};
const copyButton = () =>
  within(screen.getByRole('group', { name: 'Course details' })).getByRole('button', {
    name: /Copy course/,
  });

beforeEach(() => {
  vi.mocked(copyCourseAction).mockReset().mockResolvedValue({ kind: 'copied', id: COPY_ID });
  vi.mocked(changeToolAction).mockReset();
  router.push.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('copying a course from its page', () => {
  it('opens the copy, and sends one request however often it is pressed', async () => {
    let answer: (result: CopyResult) => void = () => undefined;
    vi.mocked(copyCourseAction).mockReturnValue(new Promise((done) => (answer = done)));
    show();
    fireEvent.click(copyButton());
    fireEvent.click(copyButton());
    answer({ kind: 'copied', id: COPY_ID });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COPY_ID}?copied=1`),
    );
    fireEvent.click(copyButton());
    expect(copyCourseAction).toHaveBeenCalledTimes(1);
    const photo = defaultPhotoOf(COURSE.title)?.name;
    expect(copyCourseAction).toHaveBeenCalledWith(COURSE_ID, photo, expect.any(String));
  });

  const keys = () => vi.mocked(copyCourseAction).mock.calls.map(([, , key]) => key);
  async function pressTwice(first: CopyResult | Error, words: RegExp): Promise<void> {
    const action = vi.mocked(copyCourseAction);
    if (first instanceof Error) {
      action.mockRejectedValueOnce(first);
    } else {
      action.mockResolvedValueOnce(first);
    }
    show();
    fireEvent.click(copyButton());
    await screen.findByText(words);
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  }

  it('asks with the same key again while no answer has come', async () => {
    await pressTwice(new Error('lost'), /could not be reached/);
    expect(keys()[1]).toBe(keys()[0]);
  });

  /** Presses Copy without an answer, does what is given, and presses Copy again. */
  async function pressAround(
    course: typeof COURSE,
    change: (again: ReturnType<typeof show>) => void | Promise<void>,
  ) {
    vi.mocked(copyCourseAction).mockRejectedValueOnce(new Error('lost'));
    const again = show(null, course);
    fireEvent.click(copyButton());
    await screen.findByText(/could not be reached/);
    await change(again);
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  }

  it('asks with the same key when the page was read again and the course is as it was', async () => {
    await pressAround(COURSE, (again) => again({ ...COURSE }));
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('asks for a new copy once the course is another than at the last press', async () => {
    const now = { ...COURSE, title: 'Second edition', updatedAt: '2026-12-01T10:00:00.000Z' };
    await pressAround(COURSE, (again) => again(now));
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  it.each(['Cancel', 'Save'])(
    'asks with the same key when the form for the tool was opened and left with %s, unchanged',
    async (way) => {
      await pressAround(OF_TOOL, async () => {
        press('Change tool');
        press(way);
        await isClosed();
      });
      expect(changeToolAction).not.toHaveBeenCalled();
      expect(keys()[1]).toBe(keys()[0]);
    },
  );

  // A copy is a draft either way, so the one that was made is as good.
  it('asks with the same key after an unpublish without an answer', async () => {
    vi.mocked(publishCourseAction).mockRejectedValue(new Error('lost'));
    await pressAround({ ...COURSE, published: true }, async () => {
      press('Unpublish');
      const question = await screen.findByRole('alertdialog');
      fireEvent.click(within(question).getByRole('button', { name: 'Unpublish' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });
    expect(publishCourseAction).toHaveBeenCalled();
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('asks for a new copy after a change of the tool, though that had no answer either', async () => {
    vi.mocked(changeToolAction).mockRejectedValue(new Error('lost'));
    await pressAround(OF_TOOL, async () => {
      press('Change tool');
      fireEvent.change(screen.getByRole('textbox', { name: 'Link for this course' }), {
        target: { value: 'https://quiz.example.org/part-2' },
      });
      press('Save');
      await screen.findAllByText(/could not be reached/);
      await waitFor(() => expect(changeToolAction).toHaveBeenCalled());
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', false),
      );
      press('Cancel');
      await isClosed();
    });
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('works over plain http, where there is no randomUUID', async () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('can be pressed again when the press itself fails', async () => {
    vi.stubGlobal('crypto', {});
    show();
    fireEvent.click(copyButton());
    expect(await screen.findByText(/could not be reached/)).toBeTruthy();
    vi.unstubAllGlobals();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  it('asks with a new key once the copy of the last one is deleted', async () => {
    await pressTwice({ kind: 'copy_deleted' }, /has been deleted/);
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('asks for another copy with a new key, when the page is opened again', async () => {
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    cleanup();
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copyCourseAction).toHaveBeenCalledTimes(2));
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  // By then the course, or the copy that the first press made, can be another than it was.
  it.each<[string, (answer: (result: CopyResult | Promise<never>) => void) => void]>([
    ['had no answer', (answer) => answer(Promise.reject(new Error('lost')))],
    ['had its answer after the person left', (answer) => answer({ kind: 'copied', id: COPY_ID })],
  ])('asks for a new copy of a course changed since a press that %s', async (_how, comes) => {
    let answer: (result: CopyResult | Promise<never>) => void = () => undefined;
    vi.mocked(copyCourseAction).mockReturnValueOnce(new Promise((done) => (answer = done)));
    show();
    fireEvent.click(copyButton());
    cleanup();
    await act(async () => comes(answer));
    expect(router.push).not.toHaveBeenCalled();
    show(null, { ...COURSE, title: 'Joining the team, second edition' });
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it.each<[CopyResult, RegExp]>([
    [{ kind: 'no_room', why: 'No room is left.' }, /No room is left/],
    [{ kind: 'gone' }, /no longer exists/],
  ])('says why there is no copy, and can be tried again: %o', async (result, words) => {
    vi.mocked(copyCourseAction).mockResolvedValueOnce(result);
    show();
    fireEvent.click(copyButton());
    expect((await screen.findByText(words)).closest('[role="alert"]')).not.toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  it('leads to the deleted courses when the storage is full', async () => {
    const why = companyLimitMessage('storage', 500);
    vi.mocked(copyCourseAction).mockResolvedValueOnce({ kind: 'no_room', why });
    show();
    fireEvent.click(copyButton());
    expect(await screen.findByRole('link', { name: 'See deleted courses' })).toBeTruthy();
  });

  it('says on the new page that it is the copy', () => {
    show('copied', { ...COURSE, published: false });
    const said = screen.getByText(/This is your copy/).textContent;
    expect(said).toMatch(/It is a draft, and nobody is enrolled/);
    expect(said).not.toMatch(/may not read/);
  });

  // A press after a lost answer opens the copy as it is by now.
  it('says nothing of a draft when the copy has been published meanwhile', () => {
    show('copied', { ...COURSE, published: true });
    const said = screen.getByText(/This is your copy/).textContent;
    expect(said).toMatch(/published since it was made/);
    expect(said).not.toMatch(/draft|nobody/);
  });

  it('says of a copied coach that it may read nothing about a learner yet', () => {
    show('copied', aCoach({ published: false }));
    expect(screen.getByText(/It may not read anything about a learner until/)).toBeTruthy();
  });
});
