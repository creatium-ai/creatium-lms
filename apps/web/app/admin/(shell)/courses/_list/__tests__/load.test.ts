// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import {
  fetchCourses,
  fetchReportCourses,
  loadCourseCategories,
} from '../../../../../_api/courses';
import type { ListState } from '../list-state';
import { hasOwn, loadHomeCourses, loadHomeResults, loadList, loadReportList } from '../load';
import type { ListView } from '../load';

vi.mock('../../../../../_api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchReportCourses: vi.fn(),
  loadCourseCategories: vi.fn(),
}));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

type Answer = Awaited<ReturnType<typeof fetchCourses>>;
const FIRST: ListState = {
  q: null,
  status: null,
  type: null,
  category: null,
  after: null,
  page: null,
  size: 25,
  look: 'cards',
};
const LATER: ListState = { ...FIRST, q: 'price', after: 'abc', page: 2 };
const page = (nextCursor: string | null = null, total?: number): Answer => ({
  ok: true,
  data: { items: [aCourse()], nextCursor, total },
});
const answers = (...list: Answer[]): void => {
  list.forEach((answer) => vi.mocked(fetchCourses).mockResolvedValueOnce(answer));
};

beforeEach(() => {
  vi.mocked(fetchCourses).mockReset();
  vi.mocked(fetchReportCourses).mockReset();
  vi.mocked(loadCourseCategories).mockReset().mockResolvedValue([]);
});

describe('one page of courses', () => {
  it('asks the API for exactly the state in the address, and how many there are', async () => {
    answers(page());
    await loadList(LATER, false);
    expect(fetchCourses).toHaveBeenCalledWith(
      'search=price&single=false&cursor=abc&limit=25&total=true',
    );
  });

  it('asks for those that open one thing of their own in place of the rest', async () => {
    answers(page());
    await loadList(FIRST, false, true);
    expect(fetchCourses).toHaveBeenCalledWith('single=true&limit=25');
    expect(loadCourseCategories).toHaveBeenCalledWith(true);
  });

  it('knows whether there are any of those, and shows the way when it could not ask', async () => {
    answers(page(), { ok: true, data: { items: [], nextCursor: null } });
    answers({ ok: false, kind: 'unavailable', reason: 'network' });
    expect([await hasOwn(), await hasOwn(), await hasOwn()]).toEqual([true, false, true]);
  });

  it('hands on each course as a card, with the next page', async () => {
    answers(page('next-1', 144));
    expect(await loadList({ ...FIRST, status: 'published' }, false)).toMatchObject({
      kind: 'courses',
      courses: [{ id: aCourse().id, title: 'Handling price objections', kind: 'link' }],
      next: 'next-1',
      total: 144,
      recovered: false,
    });
  });

  it('starts again from the first page when only the page link went stale', async () => {
    answers({ ok: false, kind: 'invalid', paths: ['query.cursor'] }, page());
    expect(await loadList(LATER, false)).toMatchObject({
      kind: 'courses',
      state: { ...LATER, after: null, page: null },
      recovered: true,
    });
  });

  it('says a refused search is a problem with the search', async () => {
    answers({ ok: false, kind: 'invalid', paths: ['query.search'] });
    expect(await loadList(LATER, false)).toMatchObject({
      kind: 'problem',
      problem: { kind: 'search' },
    });
  });

  it('says when the API could not be reached, or refused the person', async () => {
    answers(
      { ok: false, kind: 'unavailable', reason: 'network' },
      { ok: false, kind: 'forbidden' },
    );
    expect(await loadList(FIRST, false)).toMatchObject({ problem: { kind: 'unavailable' } });
    expect(await loadList(FIRST, false)).toMatchObject({ problem: { kind: 'forbidden' } });
  });
});

describe('the courses by category', () => {
  const sales = { category: 'Sales', count: 9, courses: [aCourse()] };
  const others = { category: null, count: 1, courses: [aCourse()] };
  const section = { category: 'Sales', count: 9, courses: [{ kind: 'link' }] };

  it('stand in for the pages until something is searched, filtered or paged', async () => {
    vi.mocked(loadCourseCategories).mockResolvedValue([sales, others]);
    answers(page(), page(), page(), page());
    expect(await loadList(FIRST, false)).toMatchObject({
      categories: ['Sales'],
      sections: [section, { category: null }],
    });
    for (const state of [LATER, { ...FIRST, after: 'c' }, { ...FIRST, look: 'list' as const }]) {
      expect(await loadList(state, false)).toMatchObject({ categories: ['Sales'], sections: null });
    }
  });

  it('already say how many there are, so nobody counts them again', async () => {
    vi.mocked(loadCourseCategories).mockResolvedValueOnce([sales, others]);
    vi.mocked(loadCourseCategories).mockResolvedValueOnce([{ ...others, count: 144 }]);
    answers(page(), page('next-1'));
    expect(await loadList(FIRST, false)).toMatchObject({ total: 10 });
    expect(await loadList(FIRST, false)).toMatchObject({ sections: null, total: 144 });
    expect(String(vi.mocked(fetchCourses).mock.calls)).not.toContain('total');
  });

  it('are left out when no course has one, or they could not be read', async () => {
    answers(page(), page());
    vi.mocked(loadCourseCategories).mockResolvedValueOnce([others]).mockResolvedValueOnce(null);
    expect(await loadList(FIRST, false)).toMatchObject({ kind: 'courses', sections: null });
    expect(await loadList(FIRST, false)).toMatchObject({ kind: 'courses', sections: null });
  });
});

describe('how many learn a course', () => {
  const DRAFT = '22222222-2222-4222-8222-222222222209';
  const items = [aCourse(), aCourse({ id: DRAFT, title: 'Renewal call', published: false })];
  const numbers = { learners: 2, completed: 0 };
  const cover = { coverPhoto: null, coverVersion: null };
  const waiting = { id: DRAFT, title: 'Renewal call', published: false, ...cover, ...numbers };
  const live = { ...waiting, id: aCourse().id, published: true, learners: 9, completed: 3 };
  const countsOf = async (view: ListView) =>
    view.kind === 'courses' ? [...((await view.counts) ?? [])] : null;
  const asked = () =>
    vi
      .mocked(fetchReportCourses)
      .mock.calls.map(([query]) => Object.fromEntries(new URLSearchParams(query)));

  beforeEach(() => {
    answers({ ok: true, data: { items, nextCursor: null } });
    vi.mocked(fetchReportCourses).mockResolvedValue({
      ok: true,
      data: { items: [waiting], nextCursor: null },
    });
  });

  it('is read for every card of a page in one request, and does not hold up the page', async () => {
    let answer = (): void => undefined;
    vi.mocked(fetchReportCourses).mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve({ ok: true, data: { items: [live, waiting], nextCursor: null } });
      }),
    );
    const view = await loadList(LATER, true);
    expect(view).toMatchObject({ courses: [{ id: live.id }, { id: DRAFT }] });
    answer();
    expect(await countsOf(view)).toEqual([
      [live.id, { learners: 9, completed: 3 }],
      [DRAFT, numbers],
    ]);
    expect(asked()).toEqual([{ search: 'price', single: 'false', cursor: 'abc', limit: '100' }]);
  });

  it('is read for the drafts alone when they are rows', async () => {
    const view = await loadList({ ...LATER, look: 'list' }, true);
    expect(view).toMatchObject({ courses: [{ counts: null }, { id: DRAFT, counts: numbers }] });
    expect(asked()).toEqual([
      { search: 'price', single: 'false', cursor: 'abc', published: 'false', limit: '100' },
    ]);
  });

  it('is read for the cards under each category', async () => {
    vi.mocked(loadCourseCategories).mockResolvedValue([
      { category: 'Sales', count: 2, courses: items },
    ]);
    expect(await countsOf(await loadList(FIRST, true))).toEqual([[DRAFT, numbers]]);
  });

  it('is not asked for someone who may not read it, or with nothing to ask about', async () => {
    await loadList(FIRST, false);
    answers(page());
    await loadList({ ...FIRST, look: 'list' }, true);
    expect(fetchReportCourses).not.toHaveBeenCalled();
  });

  it('comes with the courses themselves for someone who only reads progress', async () => {
    const view = await loadReportList(FIRST);
    expect(await countsOf(view)).toEqual([[DRAFT, numbers]]);
    expect(fetchReportCourses).toHaveBeenCalledOnce();
  });
});

describe('the courses on Home', () => {
  const { id, title } = aCourse();
  const counted = {
    id,
    title,
    published: true,
    coverPhoto: null,
    coverVersion: null,
    learners: 3,
    completed: 1,
  };

  it('have their numbers, for a person who may read progress', async () => {
    answers(page());
    vi.mocked(fetchReportCourses).mockResolvedValue({
      ok: true,
      data: { items: [counted], nextCursor: null },
    });
    expect(await loadHomeCourses(true)).toMatchObject([
      { id, kind: 'link', counts: { learners: 3, completed: 1 } },
    ]);
    expect(vi.mocked(fetchCourses).mock.calls).toEqual(vi.mocked(fetchReportCourses).mock.calls);
    expect(String(vi.mocked(fetchCourses).mock.calls)).not.toContain('total');
  });

  it('are the results alone for a person who manages no courses', async () => {
    vi.mocked(fetchReportCourses).mockResolvedValue({
      ok: true,
      data: { items: [counted], nextCursor: null },
    });
    expect(await loadHomeResults()).toMatchObject([
      { id, title, kind: null, counts: { learners: 3, completed: 1 } },
    ]);
    expect(fetchCourses).not.toHaveBeenCalled();
    vi.mocked(fetchReportCourses).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await loadHomeResults()).toBeNull();
  });

  it('do without them for an author, and nobody asks for them', async () => {
    answers(page());
    expect(await loadHomeCourses(false)).toMatchObject([{ id, counts: null }]);
    expect(fetchReportCourses).not.toHaveBeenCalled();
  });

  it('still show when only the numbers could not be read', async () => {
    answers(page());
    vi.mocked(fetchReportCourses).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await loadHomeCourses(true)).toMatchObject([{ id, counts: null }]);
  });

  it('are null when the courses themselves could not be read', async () => {
    answers({ ok: false, kind: 'forbidden' });
    expect(await loadHomeCourses(false)).toBeNull();
  });
});
