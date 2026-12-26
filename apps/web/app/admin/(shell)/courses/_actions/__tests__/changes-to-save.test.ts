// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import type { Course } from '../../../../../_api/course-shape';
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
const OPENED = valuesOf(COURSE);
const SAVED = { kind: 'saved', id: COURSE_ID, updatedAt: COURSE.updatedAt };
const change = (typed: Partial<FormValues>, ...lost: Partial<FormValues>[]) =>
  changeCourse(COURSE_ID, {
    values: { ...OPENED, ...typed },
    rules: { contentFixed: true },
    shownCategory: OPENED.category,
    opened: {
      values: OPENED,
      updatedAt: COURSE.updatedAt,
      unanswered: lost.map((sent) => ({ ...OPENED, ...sent })),
    },
  });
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
    [{ category: '' }, { category: null }],
    [{ title: ' Price talk ', category: 'Safety' }, { category: 'Safety' }],
  ])('sends only %o', async (typed, body) => {
    expect(await change(typed)).toEqual(SAVED);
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
    expect(await change({ title: 'Mine' })).toEqual({
      kind: 'changed_meanwhile',
      now: seenFormOf(now),
    });
  });

  it('says so too when the course cannot be read, and that it is gone when it is', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['title'] });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'changed_meanwhile', now: null });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'gone' });
  });

  it('leaves any other refusal as it was', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'conflict' });
    expect(fetchCourse).not.toHaveBeenCalled();
  });
});

describe('a change after a save that got no answer', () => {
  const LATER = '2026-12-24T10:00:00.000Z';
  const stored = (now: Partial<typeof COURSE>) =>
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: { ...COURSE, ...now } });
  const landed = { title: 'Mine', updatedAt: LATER };
  const lost = { title: 'Mine' };

  it('puts the old text back over what that save had stored', async () => {
    stored(landed);
    expect(await change({}, lost)).toEqual(SAVED);
    expect(sent()).toEqual({ title: 'Price talk', was: { title: 'Mine' } });
  });

  it.each([
    ['is not sent again when it was stored', landed, undefined],
    ['is sent again when it never arrived', {}, { title: 'Mine', was: { title: 'Price talk' } }],
  ])('%s', async (_, now, body) => {
    stored(now);
    expect(await change(lost, lost)).toMatchObject({ kind: 'saved', id: COURSE_ID });
    expect(sent()).toEqual(body);
  });

  it('knows the older of two such saves too', async () => {
    stored({ title: 'First', updatedAt: LATER });
    await change({ title: 'Third' }, { title: 'First' }, { title: 'Second' });
    expect(sent()).toEqual({ title: 'Third', was: { title: 'First' } });
  });

  it.each([
    ['changed it since', { title: 'Theirs', updatedAt: LATER }],
    ['put the old one back since', { updatedAt: LATER }],
  ])('leaves it to the author when someone else %s', async (_, now) => {
    stored(now);
    const course = { ...COURSE, ...now };
    expect(await change(lost, lost)).toEqual({
      kind: 'changed_meanwhile',
      now: seenFormOf(course),
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('does not look when that save had changed none of these', async () => {
    await change({ title: 'Mine' }, { category: 'Safety' });
    expect(fetchCourse).not.toHaveBeenCalled();
  });

  it('saves nothing when the course cannot be read', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await change(lost, lost)).toEqual({ kind: 'unreachable' });
    expect(updateCourse).not.toHaveBeenCalled();
  });
});

describe('what a course opens', () => {
  const link = (url: string) => ({ kind: 'link', url, completionRule: 'on_open' }) as const;
  const video = {
    kind: 'video',
    url: 'https://a.example.org/v.mp4',
    file: null,
    durationSeconds: 65,
    completionPercent: 80,
  } as const;
  const save = async (content: Course['content'], typed: Partial<FormValues>, lost?: object) => {
    const opened = valuesOf({ ...COURSE, content });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: { ...COURSE, content } });
    const unanswered = lost ? [{ ...opened, ...lost }] : [];
    return changeCourse(COURSE_ID, {
      values: { ...opened, ...typed },
      rules: {},
      shownCategory: opened.category,
      opened: { values: opened, updatedAt: COURSE.updatedAt, unanswered },
    });
  };

  it('goes with all that it was', async () => {
    await save(video, { percent: '90' });
    const { file: _, ...was } = video;
    expect(sent()).toEqual({ content: { ...was, completionPercent: 90 }, was: { content: was } });
  });

  it('is told as a file when it was an uploaded one', async () => {
    const file = { id: COURSE_ID, name: 'a.mp4', sizeBytes: 9 } as never;
    await save({ ...video, url: null, file }, link('https://mine.example.org/'));
    expect(sent()?.was).toEqual({
      content: { kind: 'video', completionPercent: 80, durationSeconds: null },
    });
  });

  it('is not sent when it is as it was', async () => {
    await save(link('https://a.example.org/'), { title: 'Mine' });
    expect(sent()).toEqual({ title: 'Mine', was: { title: 'Price talk' } });
  });

  it('is put back over what a save without an answer had stored', async () => {
    const [old, mine] = ['https://old.example.org/', 'https://mine.example.org/'];
    const opened = valuesOf({ ...COURSE, content: link(old) });
    const data = { ...COURSE, content: link(mine), updatedAt: '2026-12-24T10:00:00.000Z' };
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data });
    await changeCourse(COURSE_ID, {
      values: opened,
      rules: {},
      opened: {
        values: opened,
        updatedAt: COURSE.updatedAt,
        unanswered: [{ ...opened, url: mine }],
      },
    });
    expect(sent()).toMatchObject({ content: link(old), was: { content: link(mine) } });
  });
});
