import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { changed, done, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { THEMES } from '../../_themes';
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

it.each(THEMES)(
  'shows the marked day in $name while the only lesson is unfinished',
  ({ Panel }) => {
    const source = { ...only(ITEMS.pricing), ...MARKED, completedByHand: true };
    const { container, getByRole } = renderInTheme(
      <Panel>
        <ItemView outline={source} itemId={ITEMS.pricing} paths={PATHS} />
      </Panel>,
    );
    const date = container.querySelector('[role="status"] time');
    expect(date?.textContent).toBe('Dec 26, 2026');
    expect(date?.getAttribute('datetime')).toBe(MARKED.completedDay);
    expect(container.textContent).not.toMatch(/Lesson completed|your course stays completed/);
    expect(getByRole('button', { name: /^Open the page/ })).toBeTruthy();
  },
);

it.each([
  ['a course that was never divided', <CourseView course={myCourse(MARKED)} paths={PATHS} />],
  [
    'the last lesson of a course',
    <ItemView outline={lesson} itemId={ITEMS.pricing} paths={PATHS} />,
  ],
])('says after %s the day somebody marked', (_what, page) => {
  const text = renderInTheme(page).container.textContent;
  expect(text).toContain('Course completed');
  expect(text).toContain('on Dec 26, 2026');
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

    const label = theme === 'studio' ? 'Completed on' : 'Course completed';
    const completed = screen.getByText(label).closest('[role="status"]');
    expect(completed?.querySelector('time')?.dateTime).toBe(MARKED.completedDay);
    expect(screen.queryAllByText('Course completed')).toHaveLength(theme === 'studio' ? 0 : 1);
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play video' })).toBe(play);
    expect(document.activeElement).toBe(play);
  },
);

it('shows the learner’s lesson completion in a marked course with other unfinished lessons', () => {
  const source = changed(outline(), (item) => (item.id === ITEMS.objections ? done(item) : item));
  const marked = { ...source, ...MARKED, completedByHand: true };
  renderInTheme(<ItemView outline={marked} itemId={ITEMS.objections} paths={PATHS} />);

  const completed = screen.getByText('Lesson completed').closest('[role="status"]');
  const ownDay = source.modules
    .flatMap(({ items }) => items)
    .find(({ id }) => id === ITEMS.objections)?.attempt?.completedAt;
  expect(ownDay).toBeTruthy();
  expect(completed?.querySelector('time')?.dateTime).toBe(ownDay);
  expect(screen.queryByText('Course completed')).toBeNull();
});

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
