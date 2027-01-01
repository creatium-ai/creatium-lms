import type { MyCourse } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchCourses } from '../../_client/learner-api';
import type { Enroll, EnrollAnswer } from '../../_courses/offers';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../_client/found-elsewhere', () => ({
  findElsewhere: async () => ({ ok: true, data: { notifications: [], policies: [] } }),
}));
vi.mock('../../_client/lesson-search', () => ({
  findLessons: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
}));

const NOT_ENROLLED = 'Not enrolled';
const button = 'button';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const course = (n: number, title: string): MyCourse =>
  myCourse({ enrolmentId: id(n + 4), course: { ...myCourse().course, id: id(n), title } });
const OWN = [course(1, 'Ladders'), course(2, 'Fire safety')];
const offer = (n: number, title: string) => ({ id: id(n), title, cover: '/a.jpg' });
const none = { items: [], nextCursor: null };
const offers = () => ({ ...none, items: [offer(3, 'Listening'), offer(4, 'Closing')] });
const enrollIn = (title: string) =>
  screen.getByRole(button, { name: new RegExp(`Enroll(ing)? in ${title}`) });
const press = (name: string) => fireEvent.click(screen.getByRole(button, { name }));
const titles = () =>
  [...document.querySelectorAll('ul [data-course]')].map(
    (row) => row.querySelector('h3, b')?.textContent,
  );

beforeEach(() => {
  resetNavigation('/courses');
  vi.mocked(fetchCourses).mockReset();
});
afterEach(cleanup);

describe.each(THEMES)('courses to enroll in, in $name', ({ id: theme, Courses }) => {
  const isRoom = theme === 'studio';
  const show = (enroll: Enroll = vi.fn<Enroll>(async () => 'enrolled'), own = OWN) => {
    const first = { items: own, nextCursor: own.length > 0 ? 'more' : null };
    renderInTheme(<Courses first={first} offers={offers()} enroll={enroll} />);
    if (isRoom && own.length > 0) {
      press(NOT_ENROLLED);
    }
    return enroll;
  };

  it('has a choice of its own, only where there are any', () => {
    renderInTheme(<Courses first={{ items: OWN, nextCursor: null }} offers={none} />);
    expect(screen.queryByRole(button, { name: NOT_ENROLLED })).toBeNull();
    cleanup();
    show();
    press(NOT_ENROLLED);
    expect(titles()).toEqual(['Listening', 'Closing']);
    expect(screen.queryByRole(button, { name: 'Show more courses' })).toBeNull();
    if (!isRoom) {
      press('All');
      expect(titles()).toEqual(['Ladders', 'Fire safety', 'Listening', 'Closing']);
      press('Not started');
      expect(titles()).toEqual(['Ladders', 'Fire safety']);
    }
  });

  it('goes back to the first choice when there are none to offer any more', () => {
    const first = { items: OWN, nextCursor: null };
    const { rerender } = renderInTheme(<Courses first={first} offers={offers()} />);
    press(NOT_ENROLLED);
    expect(titles()).toEqual(['Listening', 'Closing']);
    rerender(<Courses first={first} offers={none} />);
    expect(
      screen.getByRole(button, { name: isRoom ? 'To do' : 'All', pressed: true }),
    ).toBeTruthy();
    expect(screen.getByText('Ladders')).toBeTruthy();
    expect(screen.queryByText('You are enrolled in all of them.')).toBeNull();
  });

  it('shows them to someone with no course of their own', async () => {
    show(undefined, []);
    expect(titles()).toEqual(['Listening', 'Closing']);
    fireEvent.click(enrollIn('Listening'));
    const link = await screen.findByRole('link', { name: /Listening/ });
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(titles()).toEqual(['Listening', 'Closing']);
  });

  it('makes one an own course at the same place, and enrolls once', async () => {
    const enroll = show();
    const before = titles();
    enrollIn('Listening').focus();
    fireEvent.click(enrollIn('Listening'));
    fireEvent.click(enrollIn('Listening'));
    const link = await screen.findByRole('link', { name: /Listening/ });
    expect(link.getAttribute('href')).toBe(`/courses/${id(3)}`);
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(link.closest('[data-course]')?.textContent).toContain('Not started');
    expect(titles()).toEqual(before);
    expect(enroll).toHaveBeenCalledTimes(1);
    press(isRoom ? 'To do' : 'Not started');
    expect(titles()).toContain('Listening');
    press(NOT_ENROLLED);
    expect(titles()).toEqual(['Closing']);
  });

  it('can become the active course right away', async () => {
    show();
    fireEvent.click(enrollIn('Closing'));
    await screen.findByRole('link', { name: /Closing/ });
    press('Make active: Closing');
    const active =
      document.querySelector('[data-course][aria-current]') ??
      screen.getByRole('region', { name: 'Active course' });
    expect(active.textContent).toContain('Closing');
    expect(screen.getAllByText('Closing')).toHaveLength(1);
  });

  it('says that it failed, and tries again', async () => {
    const enroll = vi
      .fn<Enroll>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('failed')
      .mockResolvedValueOnce('enrolled');
    show(enroll);
    for (const _failure of [1, 2]) {
      enrollIn('Listening').focus();
      fireEvent.click(enrollIn('Listening'));
      expect((await screen.findByRole('alert')).textContent).toContain('Try again.');
      expect(document.activeElement).toBe(enrollIn('Listening'));
    }
    fireEvent.click(enrollIn('Listening'));
    expect(await screen.findByRole('link', { name: /Listening/ })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves the focus with someone who moved on', async () => {
    let answer: (value: EnrollAnswer) => void = () => undefined;
    show(vi.fn(() => new Promise<EnrollAnswer>((resolve) => (answer = resolve))));
    fireEvent.click(enrollIn('Listening'));
    enrollIn('Closing').focus();
    await act(async () => answer('enrolled'));
    expect(screen.getByRole('link', { name: /Listening/ })).toBeTruthy();
    expect(document.activeElement).toBe(enrollIn('Closing'));
  });

  it('says that a course is gone, and asks the server what is wrong with an account', async () => {
    show(vi.fn<Enroll>().mockResolvedValueOnce('unavailable').mockResolvedValueOnce('refused'));
    fireEvent.click(enrollIn('Listening'));
    const gone = await screen.findByText('No longer available');
    await waitFor(() => expect(document.activeElement).toBe(gone));
    expect(navigation.refresh).not.toHaveBeenCalled();
    fireEvent.click(enrollIn('Closing'));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
  });

  it('shows each once, after the own courses of every page', async () => {
    const items = [course(5, 'Toolbox'), course(3, 'Listening')];
    vi.mocked(fetchCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
    show();
    press(isRoom ? 'To do' : 'All');
    press('Show more courses');
    await screen.findByText('Toolbox');
    if (isRoom) {
      expect(titles()).toEqual(['Fire safety', 'Toolbox', 'Listening']);
      press(NOT_ENROLLED);
      expect(titles()).toEqual(['Closing']);
    } else {
      expect(titles()).toEqual(['Ladders', 'Fire safety', 'Toolbox', 'Listening', 'Closing']);
    }
  });

  it.runIf(!isRoom)('finds them by name', () => {
    show();
    const find = screen.getByRole('searchbox');
    fireEvent.change(find, { target: { value: 'clos' } });
    expect(titles()).toEqual(['Closing']);
  });
});
