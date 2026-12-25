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
  finished?: boolean;
}
const standing = ({ dueAt, finished = false }: When) => ({
  dueAt,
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
});

const wordsOf = (screen: JSX.Element): string => {
  renderInTheme(screen);
  return document.body.textContent;
};

describe.each(SCREENS)('$name', ({ draw }) => {
  it('says when it is due', () => {
    const words = wordsOf(draw({ dueAt: LATER }));
    expect(words).toContain('Due January 8');
    expect(words).not.toContain('Overdue');
  });

  it('says that the day has passed', () => {
    expect(wordsOf(draw({ dueAt: PASSED }))).toContain('Due January 8 · Overdue');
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
