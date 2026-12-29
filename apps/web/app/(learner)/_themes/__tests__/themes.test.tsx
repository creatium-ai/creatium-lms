import { LEARNER_THEMES, type LearnerThemeId } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { learningSummary } from '../../../../test/learning';
import { navigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { levelOf, type LearnerHome } from '../../_home/model';
import { SAMPLE_HOME } from '../../_home/sample';
import { SAMPLE_SKILLS, SAMPLE_UPSKILL } from '../../_learning/sample';
import { SAMPLE_COURSES } from '../../_learning/sample-courses';
import { SAMPLE_COURSE_LIST } from '../../_learning/sample-list';
import { sampleSummary } from '../../_learning/sample-summary';
import { totalsOf } from '../../_learning/totals';
import { THEMES, themeFrom } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const NOW = new Date('2026-12-22T10:00:00.000Z');
const LEARNING = { courses: totalsOf(sampleSummary(NOW)), skills: SAMPLE_SKILLS };
const NONE = { total: 0, notStarted: 0, inProgress: 0, completed: 0 };
const NO_LEARNING = { courses: totalsOf(learningSummary({ courses: NONE })), skills: [] };
const HOME: LearnerHome = {
  ...SAMPLE_HOME,
  courses: [],
  hasMore: false,
  hasFinishedAll: false,
  active: null,
};
/** What the themes say or place in their own way. */
interface Own {
  menu: readonly (readonly [name: string, href: string])[];
  skillLevel: number;
  active: () => HTMLElement | null;
  finished: string;
  /** What a course says that was finished before some of its items were added. */
  added: RegExp;
  /** The button of an item that is open, but not the next one. */
  later: string;
}
const PAPER: Own = {
  menu: [
    ['Home', '/learner'],
    ['Progress', '/analytics'],
  ],
  skillLevel: 3,
  active: () => document.querySelector<HTMLElement>('[data-course][aria-current="true"]'),
  finished: 'Done',
  added: /3 lessons were added since then.*The course stays completed\./,
  later: 'Open Ask the sales coach',
};
const OWN: Readonly<Record<LearnerThemeId, Own>> = {
  paper: PAPER,
  atlas: { ...PAPER, finished: 'Completed' },
  studio: {
    menu: [
      ['Home', '/learner'],
      ['Settings', '/settings'],
    ],
    skillLevel: 2,
    active: () => screen.getByRole('region', { name: 'Active course' }),
    finished: 'Finished',
    added: /^Completed on Dec 8, 2026 · \d+ of \d+ done$/,
    later: 'Start Ask the sales coach',
  },
};
const BRAND = { logo: 'Example', picture: null, owner: 'Example' };

afterEach(cleanup);

it('has a theme for every id that an admin can pick, the default first', () => {
  expect(THEMES.map(({ id }) => id)).toEqual(LEARNER_THEMES);
});

it('picks the named theme, and the default for a name it does not know', () => {
  expect(themeFrom('studio').name).toBe('Room');
  expect(themeFrom('paper').name).toBe('Paper');
  expect(themeFrom('gone')).toBe(THEMES[0]);
  expect(themeFrom(null)).toBe(THEMES[0]);
  expect(THEMES[0]?.name).toBe('Atlas');
});

// Any theme added to THEMES has to pass these too.
describe.each(THEMES)('$name', ({ id, Shell, Home }) => {
  const frame = { brand: BRAND, look: null, background: null, signOutPath: null };

  it('draws the menu, marks the open page, and holds the screen', () => {
    navigation.pathname = '/courses';
    renderInTheme(
      <Shell person={{ name: 'Asha', hasAdminAccess: false }} {...frame}>
        <Home home={HOME} />
      </Shell>,
    );
    const link = (name: string) => screen.getByRole('link', { name });
    expect(link('Courses').getAttribute('aria-current')).toBe('page');
    for (const [name, href] of OWN[id].menu) {
      expect(link(name).getAttribute('href')).toBe(href);
      expect(link(name).getAttribute('aria-current')).toBeNull();
    }
    expect(screen.getByRole('main').id).toBe('learner-main');
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
    for (const { title } of SAMPLE_HOME.skills) {
      expect(screen.getByRole('heading', { level: OWN[id].skillLevel, name: title })).toBeTruthy();
    }
  });

  it('draws no menu while nobody is signed in', () => {
    renderInTheme(
      <Shell person={null} {...frame}>
        text
      </Shell>,
    );
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('main').textContent).toBe('text');
  });

  it('works without a coach', () => {
    renderInTheme(<Home home={{ ...HOME, coach: null }} />);
    expect(screen.queryByText('Talk to your coach')).toBeNull();
    expect(screen.getByText('Lead generation')).toBeTruthy();
  });
});

describe.each(THEMES)('$name, the other screens', (theme) => {
  const own = OWN[theme.id];
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  /** Where modules fold, every one starts closed. */
  const openModules = () =>
    screen
      .queryAllByRole('button', { expanded: false })
      .forEach((module) => fireEvent.click(module));

  it('swaps the active course, and shows finished ones on their own', () => {
    renderInTheme(<theme.Courses first={SAMPLE_COURSE_LIST} />);
    const active = () => within(own.active()!);
    expect(active().getByText('Sales onboarding')).toBeTruthy();
    press('Make active: New managers');
    expect(active().getByText('New managers')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('New managers');
    expect(screen.getByText('Sales onboarding')).toBeTruthy();
    press(own.finished);
    expect(screen.getByText('Product knowledge')).toBeTruthy();
    expect(screen.queryByText('Sales onboarding')).toBeNull();
  });

  it('offers the next item of a course, and holds back what is not open yet', () => {
    renderInTheme(<theme.Course course={SAMPLE_COURSES[0]!} />);
    openModules();
    expect(
      screen.getByRole('link', { name: 'Start Renewal call with a tough buyer' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: own.later })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Pricing check/ })).toBeNull();
  });

  it('opens an item that is done again, and says it is done', () => {
    renderInTheme(<theme.Course course={SAMPLE_COURSES[0]!} />);
    openModules();
    const row = within(screen.getByText('Welcome').closest('li')!);
    expect(row.getByText('Done')).toBeTruthy();
    expect(row.getByRole('link', { name: 'Open Welcome again' })).toBeTruthy();
  });

  it('keeps a finished course finished when an item was added since', () => {
    const [course] = SAMPLE_COURSES;
    const { rerender } = renderInTheme(
      <theme.Course course={{ ...course!, finishedOn: '2026-12-08T12:00:00.000Z' }} />,
    );
    expect(screen.getByText('Dec 8, 2026')).toBeTruthy();
    const said = (_: string, node: Element | null) =>
      node?.tagName === 'P' && own.added.test(node.textContent);
    expect(screen.getByText(said)).toBeTruthy();
    rerender(<theme.Course course={SAMPLE_COURSES.at(-1)!} />);
    expect(screen.queryByText(said)).toBeNull();
  });

  it('never says that items were added to a course that somebody marked as completed', () => {
    const marked = { finishedOn: '2026-12-08', marked: true };
    renderInTheme(<theme.Course course={{ ...SAMPLE_COURSES[0]!, ...marked }} />);
    expect(screen.getByText('Dec 8, 2026')).toBeTruthy();
    expect(screen.queryByText(/added since/)).toBeNull();
  });

  it('lists what helps with a skill by kind, and says when there is none', () => {
    renderInTheme(<theme.Upskill upskill={{ ...SAMPLE_UPSKILL[0]!, assessments: [] }} />);
    expect(screen.getByRole('link', { name: 'Start Sales onboarding' })).toBeTruthy();
    press('Roleplay');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    press('Assessments');
    expect(screen.getByText('No assessments here yet.')).toBeTruthy();
  });

  it('opens analytics on the asked skill, and handles none, one and many sessions', () => {
    renderInTheme(<theme.Analytics learning={LEARNING} skill="closing-deals" />);
    expect(screen.getByText('No scores yet')).toBeTruthy();
    press('Discovery calls');
    expect(screen.getByRole('img', { name: 'Not enough sessions yet' })).toBeTruthy();
    press('Sales operations');
    expect(screen.getByText('+18')).toBeTruthy();
  });

  it.each([
    [
      'courses',
      <theme.Courses key="1" first={{ items: [], nextCursor: null }} />,
      theme.id === 'studio' ? 'No courses yet' : /You don['’]t have any courses yet\./,
    ],
    [
      'courses to add up',
      <theme.Analytics key="2" learning={NO_LEARNING} />,
      'Your progress shows here once you have a course.',
    ],
  ])('says so when there are no %s', (_, page, text) => {
    renderInTheme(page);
    expect(screen.getByText(text)).toBeTruthy();
  });
});

// It has no card for the person, so without this line the page would be only its title.
it('says so in the Room when there are no connectors', () => {
  const { Settings } = themeFrom('studio');
  renderInTheme(<Settings connectors={[]} />);
  expect(screen.getByText('Your admin has not turned on any connectors yet.')).toBeTruthy();
});

it('sorts scores into levels', () => {
  expect([null, 0, 49, 50].map((score) => levelOf({ score }))).toEqual([
    'not_started',
    'needs_work',
    'needs_work',
    'on_track',
  ]);
});
