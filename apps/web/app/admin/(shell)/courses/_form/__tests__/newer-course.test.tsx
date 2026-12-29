import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course } from '../../../../../_api/course-shape';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeCourseAction, sendPictureAction } from '../../_actions/actions';
import { CONTENT_COPY as LEAVE } from '../../_modules/content-copy';
import { COVER_COPY } from '../../_cover/cover-copy';
import { shrink } from '../../../brand/_screen/shrink';
import { seenFormOf } from '../seen-form';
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
vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));

const OPENED: Course = { ...aCourse(), category: 'Sales', updatedAt: '2026-12-01T08:00:00.000Z' };
const RENAMED: Course = {
  ...OPENED,
  category: 'Field sales',
  updatedAt: '2026-12-01T09:00:00.000Z',
};
const formOf = (course: Course) => (
  <CourseForm {...seenFormOf(course)} categories={['Field sales', 'Safety', 'Sales']} />
);
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const chip = (name: string) => screen.getByRole('button', { name });
const isChosen = (name: string) => chip(name).getAttribute('aria-pressed') === 'true';
const save = () => userEvent.click(chip('Save changes'));
type Sent = {
  shownCategory?: string;
  unansweredSince?: string;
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
  it('warns before leaving if the original category is chosen again after a move', async () => {
    renderInTheme(formOf(OPENED));
    await userEvent.click(chip('Safety'));
    vi.mocked(changeCourseAction).mockResolvedValueOnce({
      kind: 'category_moved',
      category: 'Field sales',
    });
    await save();
    await screen.findByText(/Field sales.*now/);
    expect(isChosen('Field sales')).toBe(true);
    await userEvent.click(chip('Sales'));
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('alertdialog', { name: LEAVE.leaveTitle })).toBeTruthy();
  });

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
    expect(sent()[0]?.rules.contentFixed).toBe(true);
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

describe('saving again after a save whose answer was lost', () => {
  const lose = () => vi.mocked(changeCourseAction).mockRejectedValueOnce(new Error('offline'));
  const chooseSafety = async () => {
    renderInTheme(formOf(OPENED));
    await userEvent.click(chip('Safety'));
    await save();
    await screen.findByText(/could not be reached/);
  };

  it('has the server look at the course first, when the lost save had another category', async () => {
    lose();
    await chooseSafety();
    await save();
    expect(sent().map(({ unansweredSince }) => unansweredSince)).toEqual([
      undefined,
      OPENED.updatedAt,
    ]);
  });

  it('looks too when the category was put back to the one it opened with', async () => {
    lose();
    await chooseSafety();
    await userEvent.click(chip('Sales'));
    await save();
    expect(sent()[1]).toMatchObject({
      shownCategory: 'Sales',
      unansweredSince: OPENED.updatedAt,
      values: { category: 'Sales' },
    });
  });

  it('takes the category the course has now, says so, and saves what is chosen then', async () => {
    lose();
    await chooseSafety();
    const moved = { kind: 'category_moved', category: 'Field sales' } as const;
    vi.mocked(changeCourseAction).mockResolvedValueOnce(moved);
    await save();
    expect(await screen.findByText(/is in “Field sales” now/)).toBeTruthy();
    expect(isChosen('Field sales')).toBe(true);
    await save();
    expect(sent()[2]).toMatchObject({
      shownCategory: 'Field sales',
      values: { category: 'Field sales' },
    });
    expect(sent()[2]?.unansweredSince).toBeUndefined();
  });

  it('still looks from when the form opened, after someone else changed the name', async () => {
    lose();
    await chooseSafety();
    const now = { ...OPENED, title: 'Theirs', category: 'Safety', updatedAt: RENAMED.updatedAt };
    const refused = { kind: 'changed_meanwhile', now: seenFormOf(now) } as const;
    vi.mocked(changeCourseAction).mockResolvedValueOnce(refused);
    fireEvent.change(field('Course name'), { target: { value: 'Mine' } });
    await save();
    await screen.findByText(/Course name is now “Theirs”/);
    // With the newer time it would pass for a category that nobody touched, and be called saved.
    await userEvent.click(chip('Sales'));
    await save();
    expect(sent()[2]).toMatchObject({
      shownCategory: 'Sales',
      unansweredSince: OPENED.updatedAt,
      values: { category: 'Sales' },
    });
  });

  it('does not look when the lost save left the category alone', async () => {
    lose();
    renderInTheme(formOf(OPENED));
    fireEvent.change(field('Course name'), { target: { value: 'Price talks' } });
    await save();
    await screen.findByText(/could not be reached/);
    await save();
    expect(sent().map(({ unansweredSince }) => unansweredSince)).toEqual([undefined, undefined]);
  });

  it('sends the category once when only the picture failed', async () => {
    const picture = { contentType: 'image/png', data: 'iVBORw0KGgo=' } as const;
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(shrink).mockResolvedValue(picture);
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'unreachable' });
    renderInTheme(formOf(OPENED));
    await userEvent.click(chip('Safety'));
    await userEvent.click(chip(COVER_COPY.changeLabel));
    const input = document.querySelector<HTMLInputElement>('input[type=file]');
    await userEvent.upload(
      input as HTMLInputElement,
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await save();
    await screen.findByText(/but not the picture/);
    await save();
    expect(sent()[1]).toMatchObject({ shownCategory: 'Safety', values: { category: 'Safety' } });
  });
});
