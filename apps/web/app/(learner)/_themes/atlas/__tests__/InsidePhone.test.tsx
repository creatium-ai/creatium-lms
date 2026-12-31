import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { ITEMS, outline } from '../../../../../test/outline';
import { renderInTheme } from '../../../../../test/render';
import { ItemView } from '../../../_course/ItemView';
import { toCourse } from '../../../_learning/from-outline';
import { PreviewCourse } from '../../../_preview/PreviewCourse';
import { PreviewRoom } from '../../../_preview/room';
import { LearnerMessage } from '../../../_ui/LearnerMessage';
import { Course } from '../Course';
import { PHONE } from '../CourseSearch';
import { Frame } from '../Frame';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../inside.module.css', () => ({ default: { frame: 'frame', back: 'back', bar: 'bar' } }));

const paths = { signInPath: null, signOutPath: null };
const shell = {
  brand: { logo: 'Example', picture: null, owner: 'Example' },
  person: { name: 'Sam', hasAdminAccess: false },
  look: null,
  background: null,
  signOutPath: null,
};
const source = outline({ coverVersion: '1' });

beforeEach(() => {
  resetNavigation(`/courses/${source.courseId}`);
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === PHONE }),
  );
  vi.stubGlobal('BroadcastChannel', undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the Courses menu until a course has its own Back link', () => {
  // jsdom applies screen rules but cannot check the width.
  const css = readFileSync(join(__dirname, '../inside.module.css'), 'utf8');
  const frame = (loaded: boolean) => (
    <Frame {...shell}>
      <style>{css.replace(PHONE, 'screen')}</style>
      {loaded ? (
        <Course course={toCourse(source, null)} />
      ) : (
        <LearnerMessage kind="unreachable" {...paths} />
      )}
    </Frame>
  );
  const { rerender } = renderInTheme(frame(false));
  const header = screen.getByRole('banner');
  const courses = within(header).getByRole('link', { name: 'Courses' });
  expect(courses.getAttribute('href')).toBe('/courses');
  expect(getComputedStyle(header.parentElement!).getPropertyValue('--tabs')).not.toBe('0px');
  rerender(frame(true));
  expect(screen.queryByRole('banner')).toBeNull();
});

it('takes authors back to the admin course list from a preview', () => {
  renderInTheme(
    <PreviewRoom>
      <PreviewCourse outline={source} about={null} screen={Course} />
    </PreviewRoom>,
  );
  const back = screen.getByRole('link', { name: 'Back to Courses' });
  expect(back.getAttribute('href')).toBe('/admin/courses');
});

it('scrolls the list to the current lesson each time it opens', () => {
  renderInTheme(
    <Frame {...shell}>
      <ItemView outline={source} itemId={ITEMS.objections} paths={paths} />
    </Frame>,
  );
  const more = screen.getByLabelText('All lessons');
  const list = document.getElementById(more.getAttribute('aria-controls')!)!;
  const row = list.querySelector<HTMLElement>('[aria-current]')!;
  Object.defineProperty(list, 'clientHeight', { value: 300 });
  Object.defineProperty(row, 'offsetHeight', { value: 60 });
  vi.spyOn(row, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 900 - list.scrollTop, 300, 60),
  );
  for (const start of [0, 1100]) {
    list.scrollTop = start;
    fireEvent.click(more);
    const { top, bottom } = row.getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(list.clientHeight);
    expect(list.parentElement!.scrollTop).toBe(0);
    fireEvent.click(more);
  }
});
