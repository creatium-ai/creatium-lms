import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../../test/learning';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { HomeCourse, LearnerHome } from '../../../_home/model';
import { Courses } from '../Courses';
import { Frame } from '../Frame';
import { Home } from '../Home';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/found-elsewhere', () => ({
  findElsewhere: async () => ({ ok: true, data: { notifications: [], policies: [] } }),
}));
vi.mock('../../../_client/lesson-search', () => ({ findLessons: vi.fn() }));

const PATH = '/courses';
const TITLE = 'Sales onboarding';
const SEARCH = 'Search courses';
const BRAND = { logo: 'Example', picture: null, owner: 'Example' };
const PERSON = { name: 'Priya Shah', hasAdminAccess: false };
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
  window.history.replaceState(null, '', '/');
});

it.each([
  ['', '/courses#find'],
  ['?course=two', '/courses?course=two#find'],
])('opens the search of the list from the top of the home at "%s"', (address, href) => {
  navigation.search = address;
  renderInTheme(
    <Frame brand={BRAND} person={PERSON} look={null} background={null} signOutPath="/auth/sign-out">
      <Home home={home} />
    </Frame>,
  );
  expect(screen.getByRole('link', { name: SEARCH }).getAttribute('href')).toBe(href);
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('opens each card with one link', () => {
  renderInTheme(<Home home={home} />);
  expectCourseLinks();
});

it('names the ring with the percentage and what it means', () => {
  renderInTheme(<Home home={home} />);
  expect(screen.getByRole('img', { name: '16% done' })).toBeTruthy();
});

it.each([
  ['#find', true],
  ['', false],
])('is ready to type in the search at "%s": %s', (hash, isReady) => {
  resetNavigation(PATH);
  window.history.replaceState(null, '', PATH + hash);
  const first = myCourse();
  const second = myCourse({
    enrolmentId: 'second',
    course: { ...first.course, id: 'two', title: TITLE },
  });
  renderInTheme(<Courses first={{ items: [first, second], nextCursor: null }} />);
  const input = screen.getByRole<HTMLInputElement>('searchbox', { name: SEARCH });
  expect(document.activeElement === input).toBe(isReady);
  fireEvent.change(input, { target: { value: 'sales on' } });
  expect(screen.getByRole('listitem').querySelector('a')?.textContent).toBe(TITLE);
  fireEvent.change(input, { target: { value: '' } });
  expectCourseLinks();
  fireEvent.blur(input);
  expect(window.location.href.endsWith(PATH)).toBe(true);
});
