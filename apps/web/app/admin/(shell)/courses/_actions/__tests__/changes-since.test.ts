// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { fetchCourse, updateCourse } from '../../../../../_api/courses';
import { valuesOf, type FormValues } from '../../_form/course-form';
import { seenFormOf } from '../../_form/seen-form';
import { changeCourse } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  createCourse: vi.fn(),
  fetchCourse: vi.fn(),
  setCoursePublished: vi.fn(),
  updateCourse: vi.fn(),
}));
vi.mock('../../../../../_api/course-pictures', () => ({ saveCoursePicture: vi.fn() }));

const COURSE = aCourse({
  title: 'Price talk',
  description: null,
  objectives: ['Ask', 'Listen'],
  category: 'Sales',
});
const was = valuesOf(COURSE);
const change = (typed: Partial<FormValues>, rules = { contentFixed: true }) =>
  changeCourse(COURSE_ID, { values: { ...was, ...typed }, was, rules });
const sent = () => vi.mocked(updateCourse).mock.calls[0]?.[1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: COURSE });
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: COURSE });
});

describe('a change of a course, with what its form opened with', () => {
  it.each([
    [{ title: 'Mine' }, { title: 'Mine', was: { title: 'Price talk' } }],
    [{ description: 'Mine' }, { description: 'Mine', was: { description: '' } }],
    [{ objectives: 'Ask' }, { objectives: ['Ask'], was: { objectives: ['Ask', 'Listen'] } }],
    [{ category: '' }, { category: null, was: { category: 'Sales' } }],
  ])('sends only %o', async (typed, body) => {
    expect(await change(typed)).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(sent()).toEqual(body);
  });

  it('sends nothing when nothing was changed', async () => {
    expect(await change({})).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('sends a chosen photo with nothing to compare', async () => {
    await change({ coverPhoto: 'desk-forest' });
    expect(sent()?.was).toBeUndefined();
  });

  it('answers with the course as it is now when someone else changed the same', async () => {
    const now = aCourse({ title: 'Theirs' });
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['title'] });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: now });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'conflict', now: seenFormOf(now) });
  });

  it('says so too when the course cannot be read, and that it is gone when it is', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['title'] });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'conflict', now: null });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'gone' });
  });

  it('leaves any other refusal as it was', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'conflict' });
    expect(fetchCourse).not.toHaveBeenCalled();
  });
});
