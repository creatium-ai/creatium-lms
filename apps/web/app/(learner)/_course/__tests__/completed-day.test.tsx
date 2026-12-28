import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { changed, done, ITEMS, only } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { THEMES } from '../../_themes';
import { CourseView } from '../CourseView';
import { ItemView } from '../ItemView';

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
    expect(date?.textContent).toBe('26 Dec 2026');
    expect(date?.getAttribute('datetime')).toBe(MARKED.completedDay);
    expect(container.textContent).not.toMatch(/Lesson completed|was added later/);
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
  expect(text).toContain('on 26 Dec 2026');
});
