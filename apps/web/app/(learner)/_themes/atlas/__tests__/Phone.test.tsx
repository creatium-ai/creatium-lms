import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../../test/learning';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { HomeCourse, LearnerHome } from '../../../_home/model';
import { Courses } from '../Courses';
import { Home } from '../Home';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/lesson-search', () => ({ findLessons: vi.fn() }));

const PATH = '/courses';
const TITLE = 'Sales onboarding';
const SEARCH = 'Search courses';
const active: HomeCourse = {
  id: 'one',
  title: TITLE,
  cover: '/sales.webp',
  state: 'in_progress',
  percent: 16,
  about: '1 of 6 lessons',
  action: 'Continue',
  href: '/courses/one/items/two',
  upskillHref: '/courses/one/upskill',
  unit: 'Lessons',
  modules: [],
};
const home: LearnerHome = {
  active,
  courses: [active, { ...active, id: 'two', title: 'Discovery calls' }],
  coach: null,
  skills: [],
  hasMore: false,
  hasFinishedAll: false,
};

function expectCourseLinks(): void {
  const cards = screen.getAllByRole('listitem');
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    expect(within(card).getAllByRole('link')).toHaveLength(1);
  }
}

beforeEach(() => {
  resetNavigation('/learner');
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { matches: media === '(width < 700px)', media }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('submits the home search to Courses with the words in q', () => {
  renderInTheme(<Home home={home} />);
  const form = screen.getByRole<HTMLFormElement>('search');
  expect(form.method).toBe('get');
  expect(form.getAttribute('action')).toBe(PATH);
  const input = within(form).getByRole('searchbox', { name: SEARCH });
  fireEvent.change(input, { target: { value: TITLE } });
  expect(new FormData(form).get('q')).toBe(TITLE);
});

it('offers See all even for a short list and opens each card with one link', () => {
  renderInTheme(<Home home={home} />);
  expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(PATH);
  expectCourseLinks();
});

it('names the ring with the percentage and what it means', () => {
  renderInTheme(<Home home={home} />);
  expect(screen.getByRole('img', { name: '16% done' })).toBeTruthy();
});

it('starts the Courses filter with the submitted query and lets the learner clear it', () => {
  resetNavigation(PATH);
  navigation.search = '?q=sales+on';
  const first = myCourse();
  const second = myCourse({
    enrolmentId: 'second',
    course: { ...first.course, id: 'two', title: TITLE },
  });
  renderInTheme(<Courses first={{ items: [first, second], nextCursor: null }} />);
  const input = screen.getByRole<HTMLInputElement>('searchbox', { name: SEARCH });
  expect(input.value).toBe('sales on');
  expect(screen.getByRole('listitem').querySelector('a')?.textContent).toBe(TITLE);
  fireEvent.change(input, { target: { value: '' } });
  expectCourseLinks();
});
