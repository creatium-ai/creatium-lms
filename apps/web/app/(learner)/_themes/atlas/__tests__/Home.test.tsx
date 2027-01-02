import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../test/render';
import type { CourseCard, HomeCourse, LearnerHome } from '../../../_home/model';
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
const AID = card('b', 'First aid', { due: { at: '2020-01-04T12:00:00.000Z', overdue: false } });
const LADDERS = card('c', 'Ladders', { due: { at: '2020-01-02T12:00:00.000Z', overdue: true } });
const PRIVACY = card('d', 'Data privacy', {
  state: 'completed',
  percent: 100,
  completedAt: '2020-01-03T12:00:00.000Z',
});
const ACTIVE: HomeCourse = {
  ...FIRE,
  action: 'Continue',
  href: '/courses/a/items/During',
  upskillHref: '/upskill/a',
  unit: 'Lessons',
  modules: [],
  about: '3 of 8 lessons',
  next: {
    title: 'During a fire',
    kind: 'Video · 12 min',
    left: '4 min left',
    href: '/courses/a/items/During',
  },
};
// One of the 13 closed before it was finished.
const TOTALS = {
  all: 13,
  inProgress: 3,
  finished: 5,
  notStarted: 4,
  dueSoon: 2,
  timeSpentSeconds: 24_000,
};
const NOTHING: LearnerHome = {
  coach: null,
  skills: [],
  totals: TOTALS,
  courses: [],
  hasMore: false,
  hasFinishedAll: false,
  active: null,
};
const homeOf = (over: Partial<LearnerHome> = {}): LearnerHome => ({
  ...NOTHING,
  courses: [FIRE, AID, LADDERS, PRIVACY],
  active: ACTIVE,
  ...over,
});
const show = (over?: Partial<LearnerHome>) => renderInTheme(<Home home={homeOf(over)} />);
const course = () => within(screen.getByRole('region', { name: 'Active course' }));
const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
const cards = () =>
  within(screen.getByRole('list', { name: 'Your courses' }))
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent);
const figures = () =>
  screen.getAllByRole('definition').map(({ textContent, firstElementChild }) => {
    return firstElementChild?.getAttribute('aria-label') ?? textContent;
  });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('the active course', () => {
  it('says how far it is, and goes on with the next lesson', () => {
    show();
    expect(course().getByRole('heading', { name: 'Fire safety' })).toBeTruthy();
    expect(course().getByText('3 of 8 lessons')).toBeTruthy();
    expect(course().getByText('40%').parentElement?.textContent).toBe('40% done');
    expect(hrefOf('Continue Fire safety')).toBe('/courses/a/items/During');
  });

  it('names the lesson that comes next, with what is left of it, and opens it', () => {
    show();
    expect(hrefOf('Next: During a fire Video, 4 min left')).toBe('/courses/a/items/During');
  });

  it('says only what the next lesson is when it has no length', () => {
    const next = { title: 'The plan', kind: 'Web page', href: '/courses/a/items/Plan' };
    show({ active: { ...ACTIVE, next } });
    expect(hrefOf('Next: The plan Web page')).toBe('/courses/a/items/Plan');
    cleanup();
    show({ active: { ...ACTIVE, next: undefined } });
    expect(course().getAllByRole('link')).toHaveLength(1);
  });

  it('says that lessons were added since they finished it', () => {
    show({ active: { ...ACTIVE, percent: 66, added: 1 } });
    expect(course().getByText('1 required lesson left')).toBeTruthy();
    expect(course().queryByText('3 of 8 lessons')).toBeNull();
  });

  it('is an empty circle before the start', () => {
    const active = { ...ACTIVE, state: 'not_started' as const, percent: null, about: undefined };
    const { container } = show({ active });
    expect(course().getByText('0%')).toBeTruthy();
    expect(container.querySelectorAll('circle')).toHaveLength(1);
  });

  it('says so when every course is finished, and still opens it', () => {
    show({ hasFinishedAll: true, active: { ...ACTIVE, state: 'completed', action: 'Open' } });
    expect(course().getByText('You have finished all your courses')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Fire safety' })).toBeTruthy();
  });
});

describe('the numbers', () => {
  it('are those of the server, for all their courses', () => {
    show();
    expect(screen.getAllByRole('term').map(({ textContent }) => textContent)).toEqual([
      'In progress',
      'Completed',
      'Due soon',
      'Time spent',
    ]);
    expect(figures()).toEqual(['3', '5', '2', '6h 40m']);
  });

  it('say what still waits when no time was recorded, and a zero only for a real zero', () => {
    show({ totals: { ...TOTALS, dueSoon: 0, timeSpentSeconds: 0 } });
    expect(screen.queryByText('Time spent')).toBeNull();
    expect(screen.getByText('Not started', { selector: 'dt' })).toBeTruthy();
    expect(figures()).toEqual(['3', '5', '0', '4']);
  });

  it('show a dash that says so when they could not load', () => {
    show({ totals: null });
    expect(figures()).toEqual(Array.from({ length: 4 }, () => 'Could not load'));
  });
});

describe('the courses', () => {
  it('each say their state with one fact, the open one first', () => {
    show();
    expect(cards()).toEqual([
      'Fire safetyIn progress40%',
      'LaddersOverduedue Jan 2, 2020',
      'First aidNot starteddue Jan 4, 2020',
      'Data privacyCompletedon Jan 3, 2020',
    ]);
    expect(hrefOf('Ladders')).toBe('/courses/c');
  });

  it('say what was added to a finished one, in place of how far it is', () => {
    show({ courses: [{ ...FIRE, percent: 66, added: 2 }] });
    expect(cards()).toEqual(['Fire safety2 required lessons left']);
  });

  it('show the day to be on time for on every screen', () => {
    const { container } = show();
    const shown = [...container.querySelectorAll('[data-due]')].map((fact) => fact.textContent);
    expect(shown).toEqual(['due Jan 2, 2020', 'due Jan 4, 2020']);
  });

  it.each(['Asia/Kolkata', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
    'give the same due day in %s',
    (zone) => {
      vi.stubEnv('TZ', zone);
      const due = { at: '2099-12-28T23:59:59.000Z', overdue: false };
      show({ courses: [{ ...AID, due }] });
      expect(cards()).toEqual(['First aidNot starteddue Dec 28, 2099']);
      vi.unstubAllEnvs();
    },
  );

  it('can be narrowed to those in progress or completed', () => {
    show();
    press('Completed');
    expect(cards()).toEqual(['Data privacyCompletedon Jan 3, 2020']);
    press('In progress');
    expect(cards()).toEqual(['Fire safetyIn progress40%']);
    expect(screen.getByRole('button', { name: 'In progress', pressed: true })).toBeTruthy();
  });

  it('say when a choice has none, and only as much as is known', () => {
    show({ courses: [FIRE] });
    press('Completed');
    expect(screen.getByRole('status').textContent).toBe('Courses you finish show here.');
    cleanup();
    show({ courses: [FIRE], hasMore: true });
    press('Completed');
    expect(screen.getByRole('status').textContent).toBe('None among your latest courses.');
    expect(hrefOf('See all 13')).toBe('/courses');
  });

  it('are four at most, with a way to the rest', () => {
    const many = Array.from({ length: 5 }, (_, index) => card(`${index}`, `Course ${index}`));
    show({ courses: many.slice(1) });
    expect(cards()).toHaveLength(4);
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull();
    cleanup();
    show({ courses: many });
    expect(cards()).toHaveLength(4);
    expect(hrefOf('See all 13')).toBe('/courses');
    cleanup();
    show({ courses: many, totals: null });
    expect(hrefOf('See all')).toBe('/courses');
  });

  it('say on a finished one that access to it ended, and still open its page', () => {
    show({
      courses: [{ ...PRIVACY, closed: { endsAt: '2026-01-14T23:59:59.000Z', ended: true } }],
    });
    expect(cards()[0]).toContain('Your access ended on Jan 14, 2026');
    expect(hrefOf('Data privacy')).toBe('/courses/d');
  });

  it('show the picture the admin area shows', () => {
    const { container } = show({ courses: [FIRE] });
    expect(container.querySelector('[data-cover]')?.getAttribute('src')).toBe('/a.webp');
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
    expect(container.querySelector('path')?.getAttribute('d')).toBe(SECTION_ICONS.courses);
  });

  it('keeps the numbers beside the courses once none can be opened', () => {
    show({ courses: [PRIVACY], active: null, hasHistory: true });
    expect(figures()).toEqual(['3', '5', '2', '6h 40m']);
    expect(screen.getByText('No courses are open right now.')).toBeTruthy();
    expect(cards()).toHaveLength(1);
  });

  it('hides the shared photo when the company has its own picture', () => {
    renderInTheme(
      <div data-picture="own">
        <Home home={NOTHING} />
      </div>,
    );
    const photo = document.querySelector('img[data-shared-cover]')!;
    expect(getComputedStyle(photo).display).toBe('none');
  });

  it('has no numbers for somebody who never had a course', () => {
    show({ courses: [], active: null, hasHistory: false });
    expect(screen.getByText('You don’t have any courses yet.')).toBeTruthy();
    expect(document.querySelector('img[data-shared-cover]')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Add a course' })).toBeNull();
    expect(screen.queryByText('Completed', { selector: 'dt' })).toBeNull();
  });

  it('says so when all are finished and none is left to open', () => {
    show({ courses: [], active: null, hasFinishedAll: true });
    expect(screen.getByText('You have finished all your courses.')).toBeTruthy();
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
