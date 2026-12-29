import { cleanup } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { changed, done, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { toCourse } from '../../_learning/from-outline';
import { THEMES } from '../../_themes';
import { CourseView } from '../CourseView';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => navigation };
});

const PATHS = { signInPath: null, signOutPath: null };
const LATER = '2099-01-08T23:59:59.000Z';
const PASSED = '2026-01-08T23:59:59.000Z';

interface When {
  dueAt: string | null;
  /** The day of a learning path that holds the course. */
  pathDueAt?: string;
  finished?: boolean;
}
const standing = ({ dueAt, pathDueAt, finished = false }: When) => ({
  dueAt,
  pathDueAt,
  state: finished ? ('completed' as const) : ('in_progress' as const),
  completedAt: finished ? PASSED : null,
});
const outlineOf = (when: When, source: MyOutline = outline()): MyOutline => ({
  ...(when.finished ? changed(source, done) : source),
  ...standing(when),
});

const SCREENS = THEMES.flatMap(({ name, Course, Panel }) => [
  {
    name: `a course of lessons, in ${name}`,
    draw: (when: When) => <Course course={toCourse(outlineOf(when), null)} />,
  },
  {
    name: `a course of one lesson, in ${name}`,
    draw: (when: When) => (
      <Panel>
        <ItemView
          outline={outlineOf(when, only(ITEMS.pricing))}
          itemId={ITEMS.pricing}
          paths={PATHS}
        />
      </Panel>
    ),
  },
  {
    name: `a course that was never divided, in ${name}`,
    draw: (when: When) => (
      <Panel>
        <CourseView course={{ ...myCourse(), ...standing(when) }} paths={PATHS} />
      </Panel>
    ),
  },
]);

beforeEach(() => void vi.stubGlobal('matchMedia', () => new EventTarget()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const wordsOf = (screen: JSX.Element): string => {
  renderInTheme(screen);
  return document.body.textContent;
};

it.each(THEMES)('shows the marked day in $name even west of UTC', ({ Panel }) => {
  vi.stubEnv('TZ', 'Pacific/Honolulu');
  const course = myCourse({
    state: 'completed',
    completedAt: '2026-12-31T10:05:00.000Z',
    completedDay: '2027-01-01',
  });
  renderInTheme(
    <Panel>
      <CourseView course={course} paths={PATHS} />
    </Panel>,
  );
  const date = document.querySelector('[role="status"] time');
  expect(date?.textContent).toBe('Jan 1, 2027');
  expect(date?.getAttribute('datetime')).toBe('2027-01-01');
});

describe.each(SCREENS)('$name', ({ draw }) => {
  it('says when it is due', () => {
    const words = wordsOf(draw({ dueAt: LATER }));
    expect(words).toContain('Due January 8');
    expect(words).not.toContain('Overdue');
  });

  it('says that the day has passed', () => {
    expect(wordsOf(draw({ dueAt: PASSED }))).toContain('Due January 8 · Overdue');
  });

  it('says the day of its learning path when that comes first, or is the only one', () => {
    const alone = wordsOf(draw({ dueAt: null, pathDueAt: LATER }));
    expect(alone).toContain('Due January 8');
    expect(alone).not.toContain('Overdue');
    cleanup();
    const both = wordsOf(draw({ dueAt: '2099-03-09T23:59:59.000Z', pathDueAt: PASSED }));
    expect(both).toContain('Due January 8 · Overdue');
    cleanup();
    const own = wordsOf(draw({ dueAt: LATER, pathDueAt: '2099-03-09T23:59:59.000Z' }));
    expect(own).toContain('Due January 8');
  });

  it('is not late through a learning path once it is finished', () => {
    const words = wordsOf(draw({ dueAt: null, pathDueAt: PASSED, finished: true }));
    expect(words).not.toMatch(/due/i);
  });

  it('is never late once it is finished, and says nothing without a date', () => {
    expect(wordsOf(draw({ dueAt: PASSED, finished: true }))).not.toContain('Overdue');
    cleanup();
    expect(wordsOf(draw({ dueAt: null }))).not.toMatch(/due/i);
  });
});

it('is not late any more with its one lesson done, before the course is read again', () => {
  const source = { ...changed(only(ITEMS.pricing), done), dueAt: PASSED };
  const words = wordsOf(<ItemView outline={source} itemId={ITEMS.pricing} paths={PATHS} />);
  expect(words).not.toContain('Overdue');
});
