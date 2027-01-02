import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { learningSummary } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { totalsOf } from '../../../_learning/totals';
import { PHONE } from '../CourseSearch';
import { Loading } from '../loading/Loading';
import { Analytics } from '../parts';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const HEADING = 'heading';
const AT = '2026-12-08T09:00:00.000Z';
const COURSE = { title: 'Sales onboarding', at: AT, id: 'sales', percent: 16 };
const MONTHS = 'Finished by month';
const SKILL = { title: 'Listening', id: 'listen', level: 2, target: 3, practice: null };
const courses = {
  ...totalsOf(learningSummary()),
  all: 5,
  finished: 1,
  inProgress: 3,
  notStarted: 1,
  timeSpentSeconds: 5400,
  recent: [
    COURSE,
    { ...COURSE, title: 'On site', id: 'site', percent: null },
    { ...COURSE, title: 'Writing', id: 'write', percent: null, added: 2 },
  ],
};
const toggle = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const show = () => renderInTheme(<Analytics learning={{ courses, skills: [] }} />);

beforeEach(() => {
  resetNavigation('/analytics');
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === PHONE }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it.each(['analytics', 'settings'] as const)(
  'announces loading on %s without fake controls',
  (page) => {
    renderInTheme(<Loading screen={page} />);
    expect(screen.getByRole('status').textContent).toBe('Loading page');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  },
);

it('puts the three counts together and keeps each course and its status', () => {
  show();
  expect(screen.getByRole(HEADING, { level: 1 }).textContent).toBe('Progress');
  expect(screen.getAllByRole('term').map((term) => term.parentElement?.textContent)).toEqual([
    'Done1',
    'Started3',
    'To start1',
  ]);
  expect(screen.getByRole(HEADING, { name: 'Recent courses' })).toBeTruthy();
  const list = screen.getByRole('list');
  expect(list.querySelectorAll('img[alt=""]')).toHaveLength(3);
  const link = within(list).getByRole('link', { name: /Sales onboarding.*16%/ });
  expect(link.getAttribute('href')).toBe('/courses/sales');
  expect(link.querySelector('i')?.style.width).toBe('16%');
  expect(within(list).getByText('Completed')).toBeTruthy();
  expect(within(list).getByText('2 required lessons left')).toBeTruthy();
});

it('opens and closes the original chart, recorded time and activity dates', () => {
  show();
  const chart = () => screen.queryByRole(HEADING, { name: 'Courses completed each month' });
  expect(chart()).toBeNull();
  toggle(MONTHS);
  expect(within(chart()!.parentElement!).getAllByRole('listitem')).toHaveLength(6);
  expect(screen.getByText(/1h 30m/)).toBeTruthy();
  expect(document.querySelector('time')?.dateTime).toBe(AT);
  toggle(MONTHS);
  expect(chart()).toBeNull();
});

it('keeps the skill picker, deep link and both empty states', () => {
  const learning = { courses: totalsOf(learningSummary()), skills: [SKILL] };
  const { rerender } = renderInTheme(<Analytics learning={learning} skill={SKILL.id} />);
  expect(screen.getByText('No scores yet')).toBeTruthy();
  toggle('All courses');
  expect(screen.getByText('Courses you open show here.')).toBeTruthy();
  toggle(MONTHS);
  expect(screen.getByText('Finish a course to see it here.')).toBeTruthy();
  expect(screen.queryByText(/Time spent/)).toBeNull();
  rerender(<Analytics learning={{ ...learning, courses: { ...learning.courses, all: 0 } }} />);
  expect(screen.getByText('No courses yet')).toBeTruthy();
  toggle(SKILL.title);
  expect(window.location.search).toBe('?skill=listen');
});
