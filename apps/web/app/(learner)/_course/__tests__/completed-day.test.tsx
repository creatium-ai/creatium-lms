import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { changed, done, ITEMS, only } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { Lesson } from '../../_themes/studio/Lesson';
import { CourseView } from '../CourseView';
import { ItemView } from '../ItemView';
import { LessonsIn } from '../look';

vi.mock('next/navigation', async () => {
  const { navigation, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => navigation };
});

const PATHS = { signInPath: null, signOutPath: null };
// Marked at 01:30 in India, while it was still the day before in UTC.
const MARKED = {
  state: 'completed',
  completedAt: '2026-12-25T20:00:00.000Z',
  completedDay: '2026-12-26',
} as const;

const lesson = { ...changed(only(ITEMS.pricing), done), ...MARKED };

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubEnv('TZ', 'Europe/London');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ['a course that was never divided', <CourseView course={myCourse(MARKED)} paths={PATHS} />],
  [
    'the last lesson of a course',
    <ItemView outline={lesson} itemId={ITEMS.pricing} paths={PATHS} />,
  ],
])('says after %s the day somebody marked', (_what, page) => {
  const text = renderInTheme(page).container.textContent;
  expect(text).toContain('Course completed');
  expect(text).toContain('on 26 Dec 2026');
});

it.each(['paper', 'studio'])(
  'shows course completion separately from an unopened lesson in %s',
  (theme) => {
    const source = only(ITEMS.objections);
    const item = (marked: boolean) => (
      <ItemView
        outline={marked ? { ...source, ...MARKED, completedByHand: true } : source}
        itemId={ITEMS.objections}
        paths={PATHS}
      />
    );
    const page = (marked: boolean) =>
      theme === 'studio' ? <LessonsIn frame={Lesson}>{item(marked)}</LessonsIn> : item(marked);
    const { rerender } = renderInTheme(page(false));
    const play = screen.getByRole('button', { name: 'Play video' });

    play.focus();
    rerender(page(true));

    const completed = screen.getByText('Course completed').closest('[role="status"]');
    expect(completed?.querySelector('time')?.dateTime).toBe(MARKED.completedDay);
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play video' })).toBe(play);
    expect(document.activeElement).toBe(play);
  },
);

it('shows the chosen completion day in the Studio frame of a standalone course', () => {
  const { container } = renderInTheme(
    <LessonsIn frame={Lesson}>
      <CourseView course={myCourse(MARKED)} paths={PATHS} />
    </LessonsIn>,
  );
  const dates = Array.from(container.querySelectorAll('[role="status"] time'), (day) =>
    day.getAttribute('datetime'),
  );
  expect(dates).toContain(MARKED.completedDay);
  expect(dates).not.toContain(MARKED.completedAt);
});
