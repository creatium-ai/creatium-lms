import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { defaultPhotoOf } from '../../_cover/picture';
import { NewFileScreen } from '../NewFileScreen';
import { NEW_FILE_COPY as C } from '../copy';

const api = vi.hoisted(() => ({
  createCourse: vi.fn(),
  updateCourse: vi.fn(),
  fetchCourse: vi.fn(),
}));
vi.mock('../../../../../_api/courses', () => api);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
// The real actions, without the server around them.
vi.mock('../../_actions/actions', async () => {
  const { addCourse } = await import('../../_actions/add-course');
  const { changeCourse } = await import('../../_actions/change');
  return { addCourseAction: addCourse, changeCourseAction: changeCourse };
});

const theirs = aCourse({
  title: 'Theirs now',
  description: 'Their line.',
  content: null,
  published: false,
});
const next = () => userEvent.click(screen.getByRole('button', { name: C.next }));
const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Course name/ });
const description = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Description/ });

/** The first try gets no answer; the second finds the course as someone else has left it. */
async function retried(): Promise<void> {
  api.createCourse
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValue({ ok: true, data: theirs });
  renderInTheme(<NewFileScreen kind="video" />);
  await userEvent.type(name(), 'Working at height');
  await next();
  await next();
}

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation('/admin/courses/library');
});
afterEach(cleanup);

it('does not go on over a course someone else changed: it shows what is there', async () => {
  await retried();

  expect(await screen.findByText(/This course was changed since it was added/)).toBeTruthy();
  expect(screen.getByText('Course name is now “Theirs now”.')).toBeTruthy();
  expect(name().value).toBe('Working at height');
  expect(description().value).toBe('Their line.');
  expect(navigation.push).not.toHaveBeenCalled();
});

it('then sends only what was typed, as a change of that course', async () => {
  api.updateCourse.mockResolvedValue({ ok: true, data: theirs });
  await retried();
  await next();

  expect(api.updateCourse.mock.calls).toEqual([
    [
      COURSE_ID,
      expect.objectContaining({ title: 'Working at height', was: { title: 'Theirs now' } }),
    ],
  ]);
  const [, sent] = api.updateCourse.mock.calls[0] as [string, Record<string, unknown>];
  expect(Object.entries(sent).filter(([, value]) => value !== undefined)).toHaveLength(2);
  expect(navigation.push).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}/video`);
});

const LOST = { ok: false, kind: 'unavailable', reason: 'network' };
const firstTry = aCourse({
  title: 'Working at height',
  description: null,
  content: null,
  published: false,
  coverPhoto: defaultPhotoOf('Working at height')?.name,
});

/** The first try gets no answer, and then other words are typed. */
async function retyped(): Promise<void> {
  api.createCourse.mockResolvedValueOnce(LOST).mockResolvedValue({ ok: true, data: firstTry });
  renderInTheme(<NewFileScreen kind="video" />);
  await userEvent.type(name(), 'Working at height');
  await next();
  await userEvent.type(name(), ', part two');
}

it('checks the original title and cover version when words typed after a lost answer change the default photo', async () => {
  api.updateCourse.mockResolvedValue({ ok: true, data: firstTry });
  await retyped();
  await next();

  expect(api.updateCourse.mock.calls).toEqual([
    [
      COURSE_ID,
      expect.objectContaining({
        title: 'Working at height, part two',
        coverPhoto: defaultPhotoOf('Working at height, part two')?.name,
        was: { title: 'Working at height', coverVersion: null },
      }),
    ],
  ]);
  expect(navigation.push).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}/video`);
});

it('stays checked when that change gets no answer and someone else was there', async () => {
  api.updateCourse.mockResolvedValue(LOST);
  await retyped();
  await next();
  api.createCourse.mockResolvedValue({ ok: true, data: theirs });
  await next();

  expect(api.updateCourse).toHaveBeenCalledTimes(1);
  expect(await screen.findByText('Course name is now “Theirs now”.')).toBeTruthy();
  expect(navigation.push).not.toHaveBeenCalled();
});
