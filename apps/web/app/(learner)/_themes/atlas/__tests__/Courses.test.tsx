import type { MyCourse } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearnerPath } from '../../../../../test/learner-paths';
import { attemptProgress, myCourse } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { LearnerPath } from '../../../_learning/paths';
import { Courses } from '../Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../_client/found-elsewhere', () => ({
  findElsewhere: async () => ({ ok: true, data: { notifications: [], policies: [] } }),
}));
vi.mock('../../../_client/lesson-search', () => ({
  findLessons: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const course = (n: number, title: string, over: Partial<MyCourse> = {}): MyCourse =>
  myCourse({ enrolmentId: id(n), course: { ...myCourse().course, id: id(n), title }, ...over });
const STARTED = { state: 'in_progress' as const, attempt: attemptProgress({ progress: 0.4 }) };
const DONE = { state: 'completed' as const, completedAt: '2020-01-03T12:00:00.000Z' };
const ALL = [
  course(1, 'Fire safety', STARTED),
  course(2, 'Ladders', { dueAt: '2020-01-02T12:00:00.000Z' }),
  course(3, 'Data privacy', DONE),
  course(4, 'First aid', { ...DONE, available: false }),
];
const show = (items: MyCourse[] = ALL, paths: LearnerPath[] = []) =>
  renderInTheme(<Courses first={{ items, nextCursor: null }} paths={paths} />);
const cards = () =>
  [...document.querySelectorAll('[data-course]')].map(
    (card) => `${card.querySelector('h3')?.textContent}: ${card.children[2]?.textContent}`,
  );
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => resetNavigation('/courses'));
afterEach(cleanup);

describe('the page with all courses', () => {
  it('has the cards of the home, each with its state and one fact', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeTruthy();
    expect(cards()).toEqual([
      'Fire safety: In progress40%',
      'Ladders: Overduedue Jan 2, 2020',
      'Data privacy: Completedon Jan 3, 2020',
      'First aid: no longer available',
    ]);
    expect(screen.getByRole('link', { name: 'Ladders' }).getAttribute('href')).toBe(
      `/courses/${id(2)}`,
    );
    expect(screen.queryByRole('link', { name: 'First aid' })).toBeNull();
  });

  it('says by when to finish one in progress too, also when it is not late', () => {
    show([course(9, 'Fire safety', { ...STARTED, dueAt: '2099-01-04T12:00:00.000Z' })]);
    expect(cards()).toEqual(['Fire safety: In progress40%due Jan 4, 2099']);
    const day = document.querySelector('[data-due]');
    expect(day?.textContent).toBe('due Jan 4, 2099');
    expect(day?.previousElementSibling?.textContent).toBe('40%');
  });

  it('says what was added to a course they had finished', () => {
    show([course(8, 'Fire safety', { ...DONE, itemCounts: { total: 3, completed: 2 } })]);
    expect(cards()).toEqual(['Fire safety: 1 required lesson left']);
  });

  it.each([
    ['In progress', ['Fire safety: In progress40%']],
    ['Not started', ['Ladders: Overduedue Jan 2, 2020']],
    ['Completed', ['Data privacy: Completedon Jan 3, 2020', 'First aid: no longer available']],
  ])('narrows to %s', (name, expected) => {
    show();
    press(name);
    expect(screen.getByRole('button', { name, pressed: true })).toBeTruthy();
    expect(cards()).toEqual(expected);
  });

  it('searches by name', async () => {
    show();
    const find = screen.getByRole('searchbox', { name: 'Search your courses' });
    fireEvent.change(find, { target: { value: 'ladd' } });
    expect(cards()).toHaveLength(1);
    fireEvent.change(find, { target: { value: 'nothing like it' } });
    expect(await screen.findByText('No course or lesson found.')).toBeTruthy();
  });

  it('welcomes a person who has no courses', () => {
    show([]);
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeTruthy();
    expect(screen.getByText('You don’t have any courses yet.')).toBeTruthy();
  });
});

describe('the active course', () => {
  const current = () => document.querySelector<HTMLElement>('[data-course][aria-current="true"]');

  it('changes with the pin on the picture, and takes the focus', () => {
    show();
    expect(within(current()!).getByText('Active')).toBeTruthy();
    press('Make active: Ladders');
    expect(current()?.textContent).toContain('Ladders');
    expect(document.activeElement?.textContent).toBe('Ladders');
    expect(window.location.search).toBe(`?course=${id(2)}`);
  });

  it('is the one due soonest while nothing is started, as on the home', () => {
    const later = course(5, 'Later', { dueAt: '2099-01-04T12:00:00.000Z' });
    const sooner = course(6, 'Sooner', { dueAt: '2098-12-30T12:00:00.000Z' });
    show([course(7, 'Whenever'), later, sooner]);
    expect(current()?.textContent).toContain('Sooner');
  });

  it('is never a finished one', () => {
    show();
    expect(screen.queryByRole('button', { name: 'Make active: Data privacy' })).toBeNull();
  });
});

it('keeps the courses of a learning path in their order, two rows of them first', () => {
  const steps = Array.from({ length: 9 }, (_, n) => ({ id: id(n + 1), title: `Course ${n + 1}` }));
  const items = steps.slice(0, 8).map(({ title }, n) => course(n + 1, title));
  show(items, [aLearnerPath('Safe on site', steps)]);
  const list = () =>
    within(screen.getByRole('list', { name: 'Courses of Safe on site, in order' })).getAllByRole(
      'listitem',
    );
  expect(list()).toHaveLength(8);
  press('Show all 9 in this path');
  expect(list()).toHaveLength(9);
  // The last one is not in the list of courses yet: only its name and place are known.
  expect(list()[8]?.textContent).toBe('Course 99');
});
