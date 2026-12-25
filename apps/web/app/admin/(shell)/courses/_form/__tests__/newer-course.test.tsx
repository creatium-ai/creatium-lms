import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course } from '../../../../../_api/course-shape';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeCourseAction } from '../../_actions/actions';
import { CONTENT_COPY as LEAVE } from '../../_modules/content-copy';
import { rulesOf, valuesOf } from '../course-form';
import { CourseForm } from '../CourseForm';
import { PAGE_COPY } from '../video-page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/courses/1/edit',
}));
vi.mock('../../_actions/actions', () => ({
  changeCourseAction: vi.fn(),
  sendPictureAction: vi.fn(),
}));

const OPENED: Course = { ...aCourse(), category: 'Sales', updatedAt: '2026-12-01T08:00:00.000Z' };
const RENAMED: Course = {
  ...OPENED,
  category: 'Field sales',
  updatedAt: '2026-12-01T09:00:00.000Z',
};
const formOf = (course: Course) => (
  <CourseForm
    course={course}
    rules={rulesOf(course)}
    initial={valuesOf(course)}
    categories={['Field sales', 'Safety', 'Sales']}
  />
);
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const chip = (name: string) => screen.getByRole('button', { name });
const save = () => userEvent.click(chip('Save changes'));
type Sent = {
  shownCategory?: string;
  rules: { contentFixed?: boolean };
} & {
  values: { category: string };
};
const sent = () => vi.mocked(changeCourseAction).mock.calls.map(([, input]) => input as Sent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: OPENED.id });
});
afterEach(cleanup);

/** The page draws the form again with what the course is by now, while it is open. */
describe('a form that stays open while its course is changed elsewhere', () => {
  it('still tells the category it opened with, so an untouched one is not taken for a choice', async () => {
    const { rerender } = renderInTheme(formOf(OPENED));
    fireEvent.change(field('Course name'), { target: { value: 'Price talks' } });
    rerender(formOf(RENAMED));
    await save();
    expect(sent()[0]).toMatchObject({ shownCategory: 'Sales', values: { category: 'Sales' } });
  });

  it("sends the author's own choice of category", async () => {
    const { rerender } = renderInTheme(formOf(OPENED));
    rerender(formOf(RENAMED));
    await userEvent.click(chip('Safety'));
    await save();
    expect(sent()[0]).toMatchObject({ shownCategory: 'Sales', values: { category: 'Safety' } });
  });

  it('does not send the address it opened with over a newer one', async () => {
    const { rerender } = renderInTheme(formOf(OPENED));
    fireEvent.change(field('Course name'), { target: { value: 'Price talks' } });
    const content = { kind: 'link', url: 'https://new.example.org/', completionRule: 'on_open' };
    rerender(formOf({ ...OPENED, content } as Course));
    await save();
    expect(sent()[0].rules.contentFixed).toBe(true);
  });

  it('keeps the video page it opened with, which was let through before', async () => {
    const watch = 'https://www.youtube.com/watch?v=abcDEF123_-';
    const page = {
      kind: 'video',
      url: watch,
      durationSeconds: 60,
      completionPercent: 90,
      file: null,
    };
    const { rerender } = renderInTheme(formOf({ ...OPENED, content: page } as Course));
    rerender(
      formOf({ ...OPENED, content: { ...page, url: 'https://m.example.org/a.mp4' } } as Course),
    );
    await save();
    expect(screen.queryByText(PAGE_COPY.refused)).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  it('asks nothing before leaving, as nothing was typed', async () => {
    const { rerender } = renderInTheme(formOf(OPENED));
    rerender(formOf(RENAMED));
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: LEAVE.leaveTitle })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
