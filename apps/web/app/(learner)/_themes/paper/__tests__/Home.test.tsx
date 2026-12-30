import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { CourseCard, HomeCourse, HomeModule, LearnerHome } from '../../../_home/model';
import { Home } from '../Home';
import { SECTION_ICONS } from '../../_shared/section-icons';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const card = (id: string, title: string, over: Partial<CourseCard> = {}): CourseCard => ({
  id,
  title,
  cover: `/${id}.webp`,
  state: 'not_started',
  percent: null,
  href: `/learner?course=${id}`,
  ...over,
});
const FIRE = card('a', 'Fire safety', { state: 'in_progress', percent: 40 });
const AID = card('b', 'First aid');
const part = (title: string, state: HomeModule['state'], percent: number): HomeModule => ({
  id: title,
  title,
  state,
  percent,
  href: `/courses/a/items/${title}`,
});
const MODULES = [
  part('Before', 'done', 100),
  part('During', 'current', 50),
  part('After', 'started', 25),
  part('Later', 'not_started', 0),
];
const ACTIVE: HomeCourse = {
  ...FIRE,
  action: 'Continue',
  href: '/courses/a/items/During',
  upskillHref: '/courses/a/upskill',
  unit: 'Modules',
  modules: MODULES,
};
const NOTHING: LearnerHome = {
  coach: null,
  skills: [],
  courses: [],
  hasMore: false,
  hasFinishedAll: false,
  active: null,
};
const homeOf = (over: Partial<LearnerHome> = {}): LearnerHome => ({
  ...NOTHING,
  courses: [FIRE, AID],
  active: ACTIVE,
  ...over,
});
const show = (over?: Partial<LearnerHome>) => renderInTheme(<Home home={homeOf(over)} />);
describe('the other courses', () => {
  it('stand in a row below the open one, four at most', () => {
    const more = ['Data privacy', 'First call', 'Safe lifting', 'Good notes'];
    const courses = [FIRE, AID, ...more.map((title, at) => card(`m${at}`, title))];
    show({ courses });
    const row = within(screen.getByRole('list', { name: 'Your other courses' }));
    const names = row.getAllByRole('heading').map(({ textContent }) => textContent);
    expect(names).toEqual(['First aid', 'Data privacy', 'First call', 'Safe lifting']);
    expect(row.getByRole('link', { name: 'First aid' }).getAttribute('href')).toBe('/courses/b');
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/courses');
  });

  it('keep the course that is open when the list of all is opened', () => {
    navigation.search = '?course=a';
    show({ hasMore: true });
    const all = screen.getByRole('link', { name: 'See all' });
    expect(all.getAttribute('href')).toBe('/courses?course=a');
    resetNavigation('/');
  });

  it('are left out for someone with one course', () => {
    show({ courses: [FIRE] });
    expect(screen.queryByText('Your other courses')).toBeNull();
  });
});

const course = () => within(screen.getByRole('region', { name: 'Active course' }));
const opener = () => screen.getByRole('button', { name: 'Change course' });
const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

afterEach(cleanup);

describe('the active course', () => {
  it('says how far it is, and goes on with the next lesson', () => {
    show();
    expect(course().getByRole('heading', { name: 'Fire safety' })).toBeTruthy();
    expect(course().getByText('40% done')).toBeTruthy();
    expect(hrefOf('Continue Fire safety')).toBe('/courses/a/items/During');
  });

  it('says so when every course is finished, and still opens it', () => {
    show({ hasFinishedAll: true, active: { ...ACTIVE, state: 'completed', action: 'Open' } });
    expect(course().getByText('You have finished all your courses')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Fire safety' })).toBeTruthy();
  });

  it('changes to another course from the arrow, which Escape closes again', () => {
    show();
    expect(screen.queryByRole('link', { name: /^First aid Not started/ })).toBeNull();
    fireEvent.click(opener());
    expect(hrefOf('First aid Not started')).toBe('/learner?course=b');
    const now = screen.getByRole('link', { name: 'Fire safety 40% done' });
    expect(now.getAttribute('aria-current')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(opener());
  });

  it('closes the list on a press elsewhere, and moves the focus to the course picked', () => {
    const { rerender } = show();
    fireEvent.click(opener());
    fireEvent.click(document.body);
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    const active = { ...ACTIVE, ...AID, modules: [] };
    rerender(<Home home={homeOf({ active })} />);
    expect(document.activeElement?.textContent).toBe('First aid');
  });

  it('does not offer to change to a finished course that closed', () => {
    const closed = { endsAt: '2026-01-14T23:59:59.000Z', ended: true };
    show({ courses: [FIRE, { ...AID, closed }] });
    expect(screen.queryByRole('button', { name: 'Change course' })).toBeNull();
  });

  it('has no arrow with one course, and a way to all of them when there are more', () => {
    show({ courses: [FIRE] });
    expect(screen.queryByRole('button', { name: 'Change course' })).toBeNull();
    cleanup();
    show({ courses: [FIRE], hasMore: true });
    fireEvent.click(opener());
    expect(hrefOf('See all my courses')).toBe('/courses');
  });
});

describe('its modules', () => {
  it('numbers them, and offers Upskill on the current one only', () => {
    show();
    const list = within(screen.getByRole('list', { name: 'Modules' }));
    expect(list.getAllByRole('listitem').map((each) => each.textContent)).toEqual([
      '1BeforeDone',
      '2During50%Upskill',
      '3After25%',
      '4LaterNot started',
    ]);
    expect(hrefOf('Upskill in Fire safety')).toBe('/courses/a/upskill');
    expect(hrefOf('After')).toBe('/courses/a/items/After');
  });

  it('opens on the page with the current one', () => {
    const before = ['A', 'B', 'C', 'D'].map((title) => part(title, 'done', 100));
    show({ active: { ...ACTIVE, modules: [...before, ...MODULES] } });
    expect(screen.getByText('During')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('2 of 2');
  });

  it('can be tried again when they did not load, and leaves the course open', () => {
    show({ active: { ...ACTIVE, modules: null } });
    expect(screen.getByText('The modules could not load.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continue Fire safety' })).toBeTruthy();
  });

  it('is a wide banner without any for a course of one item', () => {
    const { container } = show({ active: { ...ACTIVE, modules: [] } });
    expect(screen.queryByRole('list', { name: 'Modules' })).toBeNull();
    expect(container.querySelector('[data-modules="off"]')).toBeTruthy();
  });

  it('leaves Upskill to the course itself where no card is the current one', () => {
    show({ active: { ...ACTIVE, modules: [] } });
    expect(course().getByRole('link', { name: 'Upskill in Fire safety' })).toBeTruthy();
    expect(hrefOf('Upskill in Fire safety')).toBe('/courses/a/upskill');
    cleanup();
    show({ active: { ...ACTIVE, modules: [], state: 'completed', action: 'Open' } });
    expect(screen.queryByRole('link', { name: 'Upskill in Fire safety' })).toBeNull();
  });
});

describe('with no course to show', () => {
  it('says when they could not load, on one small card', () => {
    const { container } = show({ courses: null, active: null });
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      'Your courses could not load.',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(container.querySelector('[data-coach]')).toBeNull();
    expect(container.querySelector('path')?.getAttribute('d')).toBe(SECTION_ICONS.courses);
  });

  it('says so when all are finished and none is left to open', () => {
    show({ courses: [], active: null, hasFinishedAll: true });
    expect(screen.getByText('You have finished all your courses.')).toBeTruthy();
  });

  it('keeps the row of the coach when they could not load', () => {
    const coach = { name: 'Ada', image: null, href: 'https://coach.example.org' };
    show({ courses: null, active: null, coach });
    const row = within(screen.getByRole('region', { name: 'Your coach' }));
    expect(row.getByRole('button', { name: 'Talk to your coach' })).toBeTruthy();
  });
});

describe('the skills', () => {
  it('come after the course, each with its page and its figures', () => {
    const skill = { id: 's1', title: 'Negotiation', score: 50, href: '/skills/s1' };
    show({ skills: [skill] });
    const list = within(screen.getByRole('list', { name: 'Your skills' }));
    expect(list.getByRole('listitem').textContent).toBe('Negotiation50%On track');
    expect(hrefOf('Negotiation')).toBe('/skills/s1');
    expect(hrefOf('Analytics for Negotiation')).toBe('/analytics?skill=s1');
  });

  it('take no place for the people who have none', () => {
    show();
    expect(screen.queryByText('Your skills')).toBeNull();
  });
});

it('shows the picture of the course it is open on', () => {
  show();
  const region = screen.getByRole('region', { name: 'Active course' });
  expect(region.querySelector('[data-cover]')?.getAttribute('src')).toBe('/a.webp');
});
