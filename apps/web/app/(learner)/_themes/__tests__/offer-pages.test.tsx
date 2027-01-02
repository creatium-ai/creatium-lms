import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchCourses } from '../../_client/learner-api';
import { fetchOffers } from '../../_client/offers';
import type { Enroll } from '../../_courses/offers';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../_client/offers', () => ({ fetchOffers: vi.fn() }));
vi.mock('../../_client/lesson-search', () => ({
  findLessons: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
}));

const button = 'button';
const SHOW_MORE = 'Show more courses';
const NOT_ENROLLED = 'Not enrolled';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const course = (n: number, title: string) =>
  myCourse({ enrolmentId: id(n + 4), course: { ...myCourse().course, id: id(n), title } });
const offer = (n: number, title: string) => ({ id: id(n), title, cover: '/a.jpg' });
const own = (nextCursor: string | null = null) => ({ items: [course(1, 'Ladders')], nextCursor });
const offers = () => ({ items: [offer(3, 'Closing')], nextCursor: 'next' });
const LAST = { ok: true, data: { items: [offer(4, 'Listening')], nextCursor: null } } as const;
const failed = (code: 'unreachable' | 'unauthenticated') =>
  ({ ok: false, failure: { code, status: 0, requestId: null } }) as const;
const press = (name: string) => fireEvent.click(screen.getByRole(button, { name }));
const more = () => screen.queryByRole(button, { name: SHOW_MORE });
const enrollIn = (title: string) => screen.getByRole(button, { name: `Enroll in ${title}` });
const titles = () =>
  [...document.querySelectorAll('ul [data-course]')].map(
    (row) => row.querySelector('h3, b')?.textContent,
  );

beforeEach(() => {
  resetNavigation('/courses');
  vi.mocked(fetchCourses).mockReset();
  vi.mocked(fetchOffers).mockReset().mockResolvedValue(LAST);
});
afterEach(cleanup);

describe.each(THEMES)('more courses to join, in $name', ({ id: theme, Courses }) => {
  it.each(['own', 'offered'])(
    'keeps focus on a filter chosen while %s courses load',
    async (list) => {
      const ownPage = Promise.withResolvers<Awaited<ReturnType<typeof fetchCourses>>>();
      const offerPage = Promise.withResolvers<Awaited<ReturnType<typeof fetchOffers>>>();
      vi.mocked(fetchCourses).mockReturnValueOnce(ownPage.promise);
      vi.mocked(fetchOffers).mockReturnValueOnce(offerPage.promise);
      renderInTheme(<Courses first={own('own')} offers={offers()} />);
      if (list === 'offered') {
        press(NOT_ENROLLED);
      }
      const load = screen.getByRole(button, { name: SHOW_MORE });
      load.focus();
      fireEvent.click(load);
      expect(load.getAttribute('aria-busy')).toBe('true');
      const filter = screen.getByRole(button, { name: NOT_ENROLLED });
      filter.focus();
      if (list === 'offered') {
        offerPage.resolve(LAST);
        await screen.findByText('Listening');
        expect(screen.getByText('Loaded 2 course offers.')).toBeTruthy();
      } else {
        ownPage.resolve({ ok: true, data: { items: [course(2, 'Toolbox')], nextCursor: null } });
        await screen.findByText('Toolbox');
        expect(screen.getByText('Loaded 2 enrolled courses.')).toBeTruthy();
      }
      expect(document.activeElement).toBe(filter);
    },
  );

  it('announces enrolled courses loaded even after switching to offers', async () => {
    const page = Promise.withResolvers<Awaited<ReturnType<typeof fetchCourses>>>();
    vi.mocked(fetchCourses).mockReturnValueOnce(page.promise);
    renderInTheme(<Courses first={own('own')} offers={offers()} />);
    press(SHOW_MORE);
    press(NOT_ENROLLED);
    page.resolve({ ok: true, data: { items: [course(2, 'Toolbox')], nextCursor: null } });
    await screen.findByText('Loaded 2 enrolled courses.');
    expect(titles()).toEqual(['Closing']);
  });

  it('shows the next page of them, and moves the focus to its first', async () => {
    renderInTheme(<Courses first={own('own')} offers={offers()} />);
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    await screen.findByText('Listening');
    expect(fetchOffers).toHaveBeenCalledExactlyOnceWith('next');
    expect(fetchCourses).not.toHaveBeenCalled();
    expect(titles()).toEqual(['Closing', 'Listening']);
    await waitFor(() => {
      const focused = document.activeElement?.closest('[data-course]');
      expect(focused?.getAttribute('data-course')).toBe(id(4));
    });
    expect(screen.getByText('Loaded 2 course offers.')).toBeTruthy();
    expect(more()).toBeNull();
  });

  it('announces each new page without repeating the other list or a failed read', async () => {
    vi.mocked(fetchCourses).mockResolvedValueOnce({
      ok: true,
      data: { items: [course(2, 'Toolbox')], nextCursor: null },
    });
    vi.mocked(fetchOffers)
      .mockResolvedValueOnce({ ok: true, data: { ...LAST.data, nextCursor: 'another' } })
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [offer(5, 'Planning')], nextCursor: 'last' },
      })
      .mockResolvedValueOnce(failed('unreachable'))
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [offer(6, 'Selling')], nextCursor: null },
      });
    renderInTheme(<Courses first={own('own')} offers={offers()} />);
    press(SHOW_MORE);
    const status = await screen.findByText('Loaded 2 enrolled courses.');
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    await screen.findByText('Listening');
    expect(status.textContent).toBe('Loaded 2 course offers.');
    press(SHOW_MORE);
    await screen.findByText('Planning');
    expect(status.textContent).toBe('Loaded 3 course offers.');
    press(SHOW_MORE);
    await screen.findByText('More courses could not load.');
    expect(status.textContent).toBe('');
    press('Try again');
    await screen.findByText('Selling');
    expect(status.textContent).toBe('Loaded 4 course offers.');
  });

  it('leaves out earlier offers when announcing a new enrolled page', async () => {
    vi.mocked(fetchCourses).mockResolvedValueOnce({
      ok: true,
      data: { items: [course(2, 'Toolbox')], nextCursor: null },
    });
    renderInTheme(<Courses first={own('own')} offers={offers()} />);
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    const status = await screen.findByText('Loaded 2 course offers.');
    press(theme === 'studio' ? 'To do' : 'All');
    press(SHOW_MORE);
    await screen.findByText('Toolbox');
    expect(status.textContent).toBe('Loaded 2 enrolled courses.');
  });

  it('moves focus from Show more to a new offer even when another page remains', async () => {
    vi.mocked(fetchOffers).mockResolvedValueOnce({
      ok: true,
      data: { ...LAST.data, nextCursor: 'another' },
    });
    renderInTheme(<Courses first={own()} offers={offers()} />);
    press(NOT_ENROLLED);
    const load = screen.getByRole(button, { name: SHOW_MORE });
    load.focus();
    fireEvent.click(load);
    const added = await screen.findByText('Listening');
    expect(more()).toBe(load);
    await waitFor(() => expect(document.activeElement).toBe(added.closest('[data-course]')));
  });

  it('keeps a focused retry in view on each failed page without scrolling after moving on', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof fetchCourses>>>();
    vi.mocked(fetchCourses)
      .mockResolvedValueOnce(failed('unreachable'))
      .mockResolvedValueOnce(failed('unreachable'))
      .mockReturnValueOnce(pending.promise);
    const item = myCourse({ course: { ...myCourse().course, coverVersion: 'v1' } });
    renderInTheme(<Courses first={{ items: [item], nextCursor: 'own' }} offers={offers()} />);
    const load = screen.getByRole(button, { name: SHOW_MORE });
    const scroll = vi.fn();
    load.scrollIntoView = scroll;
    load.focus();
    for (const attempt of [1, 2]) {
      fireEvent.click(load);
      await screen.findByRole(button, { name: 'Try again' });
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(attempt));
      expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
      expect(document.activeElement).toBe(load);
    }
    fireEvent.click(load);
    const filter = screen.getByRole(button, { name: NOT_ENROLLED });
    filter.focus();
    pending.resolve(failed('unreachable'));
    await screen.findByRole(button, { name: 'Try again' });
    expect(document.activeElement).toBe(filter);
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('can try again, and lets the server say what is wrong with an account', async () => {
    vi.mocked(fetchOffers)
      .mockResolvedValueOnce(failed('unreachable'))
      .mockResolvedValueOnce(failed('unauthenticated'));
    renderInTheme(<Courses first={own()} offers={offers()} />);
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole(button, { name: /try again|show more/i }));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
  });

  it('keeps a course joined from a later page when the browser comes back', async () => {
    const [first, list] = [own(), offers()];
    const page = <Courses first={first} offers={list} enroll={async () => 'enrolled'} />;
    renderInTheme(page);
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    await screen.findByText('Listening');
    fireEvent.click(enrollIn('Listening'));
    await screen.findByRole('link', { name: /Listening/ });
    cleanup();
    renderInTheme(page);
    expect(screen.getByRole('link', { name: /Listening/ })).toBeTruthy();
  });

  it('takes back a request for a course of a later page', async () => {
    const items = [{ ...offer(4, 'Listening'), way: 'requested' as const }];
    vi.mocked(fetchOffers).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
    const enroll = vi.fn<Enroll>().mockResolvedValue('ask');
    renderInTheme(<Courses first={own()} offers={offers()} enroll={enroll} />);
    press(NOT_ENROLLED);
    press(SHOW_MORE);
    await screen.findByText('Listening');
    const back = () => document.querySelector<HTMLElement>(`[data-course="${id(4)}"] button`)!;
    fireEvent.click(back());
    fireEvent.click(back());
    await waitFor(() => expect(back().textContent).toBe('Ask to join'));
    expect(enroll).toHaveBeenCalledExactlyOnceWith(id(4), true);
  });

  it('forgets an old refusal once the page has a new list', async () => {
    const enroll = vi
      .fn<Enroll>()
      .mockResolvedValueOnce('failed')
      .mockResolvedValueOnce('unavailable')
      .mockResolvedValueOnce('enrolled');
    const items = [offer(3, 'Closing'), offer(4, 'Listening'), offer(5, 'Planning')];
    const page = () => (
      <Courses first={own()} offers={{ items, nextCursor: null }} enroll={enroll} />
    );
    const { rerender } = renderInTheme(page());
    press(NOT_ENROLLED);
    fireEvent.click(enrollIn('Closing'));
    await screen.findByRole('alert');
    fireEvent.click(enrollIn('Listening'));
    await screen.findByText('No longer available');
    fireEvent.click(enrollIn('Planning'));
    await screen.findByRole('link', { name: /Planning/ });
    rerender(page());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('No longer available')).toBeNull();
    expect(enrollIn('Closing')).toBeTruthy();
    expect(enrollIn('Listening')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Planning/ })).toBeTruthy();
  });

  it.runIf(theme !== 'studio')('reads the own courses first under All', async () => {
    const page = { items: [course(2, 'Toolbox')], nextCursor: null };
    vi.mocked(fetchCourses).mockResolvedValue({ ok: true, data: page });
    renderInTheme(<Courses first={own('own')} offers={offers()} />);
    press(SHOW_MORE);
    await screen.findByText('Toolbox');
    expect(fetchOffers).not.toHaveBeenCalled();
    press(SHOW_MORE);
    await screen.findByText('Listening');
    expect(titles()).toEqual(['Ladders', 'Toolbox', 'Closing', 'Listening']);
    expect(more()).toBeNull();
  });

  it.runIf(theme !== 'studio')('finds a course only in what is shown so far', async () => {
    renderInTheme(<Courses first={own()} offers={offers()} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'listen' } });
    expect(titles()).toEqual([]);
    expect(await screen.findByText(/shown so far/)).toBeTruthy();
    press(SHOW_MORE);
    await screen.findByText('Listening');
    expect(titles()).toEqual(['Listening']);
    expect(screen.getByText('Loaded 2 course offers.')).toBeTruthy();
  });
});
