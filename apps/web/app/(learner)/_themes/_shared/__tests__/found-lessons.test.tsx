import type { FoundLesson } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../../test/learning';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { findLessons } from '../../../_client/lesson-search';
import { Courses as AtlasCourses } from '../../atlas/Courses';
import { Courses as PaperCourses } from '../../paper/Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../_client/lesson-search', () => ({ findLessons: vi.fn() }));

const COURSE = '00000000-0000-4000-8000-000000000001';
const ITEM = '00000000-0000-4000-8000-000000000002';
const lesson = (over: Partial<FoundLesson> = {}): FoundLesson => ({
  courseId: COURSE,
  courseTitle: 'Warehouse start',
  itemId: ITEM,
  kind: 'page',
  title: 'Lifting a box',
  piece: {
    text: 'Keep the box close. A box is heavy.',
    marks: [
      [9, 12],
      [22, 25],
    ],
  },
  ...over,
});
type Answer = Awaited<ReturnType<typeof findLessons>>;
const page = (items: FoundLesson[], nextCursor: string | null = null): Answer => ({
  ok: true,
  data: { items, nextCursor },
});
const FAILED: Answer = { ok: false, failure: { code: 'offline', status: 0, requestId: null } };
const DEACTIVATED: Answer = {
  ok: false,
  failure: { code: 'deactivated', status: 403, requestId: null },
};
const answers = (...all: Answer[]) =>
  all.forEach((one) => vi.mocked(findLessons).mockResolvedValueOnce(one));

const type = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
const wait = (ms = 300) => act(() => vi.advanceTimersByTimeAsync(ms));
const group = () => screen.queryByRole('region', { name: 'In lessons' });
const NOTHING = 'No course or lesson found.';
const SEARCHING = 'Searching lessons…';
const statuses = () =>
  screen
    .getAllByRole('status')
    .map((node) => node.textContent)
    .filter(Boolean);

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(findLessons).mockReset();
  resetNavigation('/courses');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each([
  ['Atlas', AtlasCourses],
  ['Paper', PaperCourses],
])('the lessons found in %s', (_theme, Courses) => {
  const show = () => renderInTheme(<Courses first={{ items: [myCourse()], nextCursor: null }} />);

  it.each([
    ['matches', page([lesson()]), ['1 lesson found.']],
    ['no matches', page([]), [NOTHING]],
    ['an error', FAILED, []],
  ] as const)(
    'shows one search status until the first response brings %s',
    async (_, answer, expected) => {
      const pending = Promise.withResolvers<Answer>();
      vi.mocked(findLessons).mockReturnValueOnce(pending.promise);
      show();
      const input = screen.getByRole('searchbox');
      input.focus();
      type('box');
      await wait();
      expect(findLessons).toHaveBeenCalledOnce();
      expect(statuses()).toEqual([SEARCHING]);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(group()).toBeNull();

      await act(async () => pending.resolve(answer));
      expect(statuses()).toEqual(expected);
      expect(screen.queryByText(SEARCHING)).toBeNull();
      expect(screen.queryByRole('alert') !== null).toBe(!answer.ok);
      expect(group() !== null).toBe(answer.ok && answer.data.items.length > 0);
      expect(document.activeElement).toBe(input);
    },
  );

  it('come once the person stops typing, each a link with the words marked', async () => {
    answers(page([lesson()]));
    show();
    type('bo');
    await wait(200);
    type(' box ');
    await wait(299);
    expect(findLessons).not.toHaveBeenCalled();
    expect(screen.queryByText(NOTHING)).toBeNull();
    await wait(1);
    expect(vi.mocked(findLessons).mock.calls).toEqual([['box', null]]);
    expect(group()?.textContent).toBe(
      'In lessonsLifting a boxWarehouse startKeep the box close. A box is heavy.',
    );
    expect([...document.querySelectorAll('mark')].map((one) => one.textContent)).toEqual([
      'box',
      'box',
    ]);
    expect(screen.getByRole('link', { name: 'Lifting a box' }).getAttribute('href')).toBe(
      `/courses/${COURSE}/items/${ITEM}`,
    );
    expect(screen.getByText('1 lesson found.')).toBeTruthy();
    expect(screen.queryByText(NOTHING)).toBeNull();
  });

  it('are not looked for with one letter, nor under a state', async () => {
    show();
    type('b');
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'In progress' }));
    type('box');
    await wait();
    expect(findLessons).not.toHaveBeenCalled();
    expect(screen.getByText('No course has that name.')).toBeTruthy();
  });

  it('say nothing of their own when there are none', async () => {
    answers(page([]));
    show();
    type('box');
    await wait();
    expect(group()).toBeNull();
    expect(screen.getByText(NOTHING)).toBeTruthy();
  });

  it('rechecks the same words when the course list changes without becoming empty', async () => {
    const open = myCourse();
    const first = { items: [open], nextCursor: null };
    const late = Promise.withResolvers<Answer>();
    answers(page([lesson({ courseId: open.course.id })], 'next'));
    vi.mocked(findLessons).mockReturnValueOnce(late.promise);
    answers(page([]));
    const { rerender } = renderInTheme(<Courses first={first} />);
    type('box');
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Show more lessons' }));
    expect(findLessons).toHaveBeenLastCalledWith('box', 'next');

    const closed = { ...open, available: false, ended: true };
    const updated = { items: [closed], nextCursor: null };
    const input = screen.getByRole<HTMLInputElement>('searchbox');
    input.focus();
    rerender(<Courses first={updated} />);
    expect(group()).toBeNull();
    expect(input.value).toBe('box');
    expect(document.activeElement).toBe(input);
    await wait();
    expect(findLessons).toHaveBeenLastCalledWith('box', null);
    expect(screen.getByText(NOTHING)).toBeTruthy();

    await act(async () => late.resolve(DEACTIVATED));
    rerender(<Courses first={updated} />);
    await wait();
    expect(navigation.refresh).not.toHaveBeenCalled();
    expect(findLessons).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('searchbox')).toBe(input);
  });

  const replacement = lesson({ itemId: COURSE, title: 'Box cutters' });
  it.each([
    ['a new first match', page([replacement, lesson()]), '2 lessons found.'],
    ['no matches', page([]), NOTHING],
  ] as const)(
    'keeps the search and moves focus when a stale cursor restarts with %s',
    async (_, result, status) => {
      const failure = { code: 'validation_failed', status: 400, requestId: null } as const;
      answers(page([lesson()], 'gone'), { ok: false, failure }, result);
      show();
      type('box');
      await wait();
      const more = screen.getByRole('button', { name: 'Show more lessons' });
      more.focus();
      fireEvent.click(more);
      await wait(0);

      expect(vi.mocked(findLessons).mock.calls).toEqual([
        ['box', null],
        ['box', 'gone'],
        ['box', null],
      ]);
      const input = screen.getByRole('searchbox');
      expect(screen.getByDisplayValue('box')).toBe(input);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(statuses()).toEqual([status]);
      const target =
        status === NOTHING ? input : screen.getByRole('link', { name: replacement.title });
      expect(document.activeElement).toBe(target);
    },
  );
});

describe('the lessons found', () => {
  const show = () =>
    renderInTheme(<AtlasCourses first={{ items: [myCourse()], nextCursor: null }} />);
  const press = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    await wait(0);
  };

  it('open an undivided course at its own address, named once', async () => {
    answers(page([lesson({ itemId: null, title: 'Warehouse start', piece: null })]));
    show();
    type('ware');
    await wait();
    expect(group()?.textContent).toBe('In lessonsWarehouse start');
    expect(screen.getByRole('link', { name: 'Warehouse start' }).getAttribute('href')).toBe(
      `/courses/${COURSE}`,
    );
  });

  it('go on with the next ones, and focus the first of them', async () => {
    answers(page([lesson()], 'next'), page([lesson({ itemId: COURSE, title: 'Box cutters' })]));
    show();
    type('box');
    await wait();
    await press('Show more lessons');
    expect(vi.mocked(findLessons).mock.calls[1]).toEqual(['box', 'next']);
    expect(document.activeElement?.textContent).toBe('Box cutters');
    expect(screen.getByText('2 lessons found.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more lessons' })).toBeNull();
  });

  it('keeps the matches if restarting after an expired cursor fails, then replaces them', async () => {
    const failure = { code: 'validation_failed', status: 400, requestId: null } as const;
    const replacement = lesson({ itemId: COURSE, title: 'Box cutters' });
    answers(page([lesson()], 'gone'), { ok: false, failure }, FAILED, page([replacement]));
    show();
    type('box');
    await wait();
    await press('Show more lessons');
    expect(screen.getByRole('link', { name: 'Lifting a box' })).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    await press('Try again');
    expect(vi.mocked(findLessons).mock.calls).toEqual([
      ['box', null],
      ['box', 'gone'],
      ['box', null],
      ['box', null],
    ]);
    expect(screen.queryByRole('link', { name: 'Lifting a box' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Box cutters' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([401, 403])('clears the old matches if restarting returns %s', async (status) => {
    const stale = { code: 'validation_failed', status: 400, requestId: null } as const;
    const refusal = { code: 'not_allowed', status, requestId: null };
    answers(
      page([lesson()], 'gone'),
      { ok: false, failure: stale },
      { ok: false, failure: refusal },
    );
    show();
    type('box');
    await wait();
    expect(screen.getByRole('link', { name: 'Lifting a box' })).toBeTruthy();
    await press('Show more lessons');
    expect(screen.queryByRole('link', { name: 'Lifting a box' })).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it.each([401, 403])(
    'clears the matches and cursor when loading more returns %s',
    async (status) => {
      const refusal = { code: 'not_allowed', status, requestId: null };
      const replacement = lesson({ itemId: COURSE, title: 'Box cutters' });
      answers(page([lesson()], 'next'), { ok: false, failure: refusal }, page([replacement]));
      show();
      type('box');
      await wait();
      expect(screen.getByRole('link', { name: 'Lifting a box' })).toBeTruthy();
      await press('Show more lessons');
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Lifting a box' })).toBeNull();
      await press('Try again');
      expect(vi.mocked(findLessons).mock.calls).toEqual([
        ['box', null],
        ['box', 'next'],
        ['box', null],
      ]);
      expect(screen.getByRole('link', { name: 'Box cutters' })).toBeTruthy();
    },
  );

  it('ignores a delayed page after leaving All and starts from page one on return', async () => {
    let late!: (answer: Answer) => void;
    const replacement = lesson({ itemId: COURSE, title: 'Box cutters' });
    answers(page([lesson()], 'next'));
    vi.mocked(findLessons).mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    answers(page([replacement]));
    show();
    type('box');
    await wait();
    await press('Show more lessons');
    await press('In progress');
    expect(group()).toBeNull();
    await act(async () => late(page([lesson({ title: 'Late result' })])));
    expect(screen.queryByRole('link', { name: 'Late result' })).toBeNull();
    await press('All');
    await wait();
    expect(vi.mocked(findLessons).mock.calls).toEqual([
      ['box', null],
      ['box', 'next'],
      ['box', null],
    ]);
    expect(screen.getByRole('link', { name: 'Box cutters' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Lifting a box' })).toBeNull();
  });

  it('come once when a new course moved them on to the next page too', async () => {
    const next = lesson({ itemId: COURSE, title: 'Box cutters' });
    answers(page([lesson()], 'next'), page([lesson(), next]));
    show();
    type('box');
    await wait();
    await press('Show more lessons');
    expect(screen.getAllByRole('link', { name: 'Lifting a box' })).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe('Box cutters');
    expect(screen.getByText('2 lessons found.')).toBeTruthy();
  });

  it('come once when one shown earlier is found by its description now', async () => {
    const last = lesson({ itemId: COURSE, title: 'Box cutters' });
    const next = lesson({ itemId: crypto.randomUUID(), title: 'Boxes' });
    const words = { text: 'About a box', marks: [[8, 11]] as [number, number][] };
    const again = lesson({ title: 'Lifting', piece: words });
    answers(page([lesson(), last], 'next'), page([next, again]));
    show();
    type('box');
    await wait();
    await press('Show more lessons');
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links.filter((href) => href?.endsWith(ITEM))).toHaveLength(1);
    expect(screen.getByText('3 lessons found.')).toBeTruthy();
  });

  it('can be looked for again after it failed', async () => {
    answers(FAILED, page([lesson()]));
    show();
    type('box');
    await wait();
    expect(screen.getByRole('alert').textContent).toContain('Lessons could not be searched.');
    expect(screen.queryByText(NOTHING)).toBeNull();
    expect(navigation.refresh).not.toHaveBeenCalled();
    await press('Try again');
    expect(document.activeElement?.textContent).toBe('Lifting a box');
    expect(group()).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([null, 'next'])('keeps focus while retrying cursor %s', async (cursor) => {
    const result = cursor === null ? page([]) : page([lesson()]);
    let finish!: (answer: Answer) => void;
    const response = new Promise<Answer>((resolve) => {
      finish = resolve;
    });
    answers(...(cursor === null ? [FAILED] : [page([lesson()], cursor), FAILED]));
    vi.mocked(findLessons).mockReturnValueOnce(response);
    show();
    type('box');
    await wait();
    if (cursor !== null) {
      await press('Show more lessons');
    }
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    expect(vi.mocked(findLessons).mock.lastCall).toEqual(['box', cursor]);
    expect(document.activeElement).toBe(retry);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    await act(() => finish(result));
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('keeps retry focus after another failure and returns to search when empty', async () => {
    answers(FAILED, FAILED, page([]));
    show();
    type('box');
    await wait();
    await press('Try again');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
    await press('Try again');
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('leaves focus in the search box if the learner returned to it', async () => {
    answers(FAILED);
    let finish: (answer: Answer) => void = () => undefined;
    vi.mocked(findLessons).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    show();
    type('box');
    await wait();
    await press('Try again');
    const input = screen.getByRole('searchbox');
    input.focus();
    await act(async () => finish(page([lesson()])));
    expect(document.activeElement).toBe(input);
  });

  it('keeps matches in place while typing and removes the old paging button', async () => {
    answers(page([lesson()], 'next'), page([]));
    show();
    type('box');
    await wait();
    type('boxe');
    expect(group()?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(SEARCHING)).toBeNull();
    expect(screen.getByRole('link', { name: 'Lifting a box' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more lessons' })).toBeNull();
    await wait();
    expect(group()).toBeNull();
  });

  it('clears the previous error before the next search starts', async () => {
    answers(FAILED, page([]));
    show();
    type('box');
    await wait();
    expect(screen.getByRole('alert')).toBeTruthy();
    type('ladd');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(NOTHING)).toBeNull();
    await wait();
    expect(screen.getByText(NOTHING)).toBeTruthy();
  });

  it.each([
    ['Atlas', AtlasCourses],
    ['Paper', PaperCourses],
  ])(
    'shows only the account state if another lesson page is refused in %s',
    async (_name, Courses) => {
      answers(page([lesson()], 'next'), DEACTIVATED);
      renderInTheme(<Courses first={{ items: [myCourse()], nextCursor: 'more-courses' }} />);
      type('box');
      await wait();
      expect(group()).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Show more courses' })).toBeTruthy();
      await press('Show more lessons');
      const headings = screen.getAllByRole('heading', { level: 1 });
      expect(headings.map((node) => node.textContent)).toEqual(['Your account is turned off']);
      expect(group()).toBeNull();
      expect(screen.queryByRole('searchbox')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Show more courses' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(navigation.refresh).toHaveBeenCalledOnce();
    },
  );

  it('forgets a held search when the course list empties and fills again', async () => {
    let finish: (answer: Answer) => void = () => undefined;
    answers(page([lesson()], 'next'));
    vi.mocked(findLessons).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const full = <AtlasCourses first={{ items: [myCourse()], nextCursor: null }} />;
    const { rerender } = renderInTheme(full);
    type('box');
    await wait();
    expect(group()).toBeTruthy();
    await press('Show more lessons');
    expect(findLessons).toHaveBeenLastCalledWith('box', 'next');

    rerender(<AtlasCourses first={{ items: [], nextCursor: null }} />);
    expect(screen.getByText('You don’t have any courses yet.')).toBeTruthy();
    await act(async () => finish(DEACTIVATED));
    expect(screen.getByText('You don’t have any courses yet.')).toBeTruthy();
    expect(navigation.refresh).not.toHaveBeenCalled();

    rerender(full);
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('');
    expect(group()).toBeNull();
    expect(findLessons).toHaveBeenCalledTimes(2);
  });

  it('ignores an old deactivation answer even after returning to the same search', async () => {
    let late: (answer: Answer) => void = () => undefined;
    vi.mocked(findLessons).mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    answers(page([lesson()]));
    show();
    type('box');
    await wait();
    type('other');
    type('box');
    await wait();
    await act(async () => late(DEACTIVATED));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: 'Lifting a box' })).toBeTruthy();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it('are those of the words typed last, however late an answer comes', async () => {
    let late: (answer: Answer) => void = () => undefined;
    vi.mocked(findLessons).mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    answers(page([lesson({ title: 'Ladders' })]));
    show();
    type('box');
    await wait();
    type('ladd');
    await wait();
    await act(async () => late(page([lesson()])));
    expect(screen.getByRole('link', { name: 'Ladders' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Lifting a box' })).toBeNull();
  });

  it('are listed once when the same words are typed again, and go with the words', async () => {
    answers(page([lesson()]), page([lesson()]));
    show();
    type('box');
    await wait();
    type('boxe');
    type('box');
    await wait();
    expect(screen.getAllByRole('link', { name: 'Lifting a box' })).toHaveLength(1);
    type('');
    expect(group()).toBeNull();
  });
});
