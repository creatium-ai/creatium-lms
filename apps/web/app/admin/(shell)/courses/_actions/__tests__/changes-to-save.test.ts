// @vitest-environment node
import { revalidatePath } from 'next/cache';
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
const VERSION = crypto.randomUUID();
const change = (typed: Partial<FormValues>, ...lost: Partial<FormValues>[]) =>
  changeCourse(COURSE_ID, {
    values: { ...OPENED, ...typed },
    rules: { contentFixed: true },
    shownCategory: OPENED.category,
    opened: {
      values: OPENED,
      videoId: null,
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
    [{ category: '' }, { category: null, was: { category: 'Sales' } }],
    [
      { title: ' Price talk ', category: 'Safety' },
      { category: 'Safety', was: { category: 'Sales' } },
    ],
    [
      { title: 'Mine', category: 'Safety' },
      { title: 'Mine', category: 'Safety', was: { title: 'Price talk', category: 'Sales' } },
    ],
  ])('sends only %o', async (typed, body) => {
    expect(await change(typed)).toEqual(SAVED);
    expect(sent()).toEqual(body);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
  });

  it.each<[string, Partial<FormValues>[], boolean | undefined]>([
    ['left out while nobody touched it', [{}], undefined],
    ['sent when it was changed', [{ inOrder: false }], false],
    [
      'left out after another change got no answer',
      [{ title: 'Mine' }, { title: 'Mine' }],
      undefined,
    ],
    ['sent again after its save got no answer', [{ inOrder: false }, { inOrder: false }], false],
    ['sent when it was put back after such a save', [{}, { inOrder: false }], true],
  ])('has the order of the lessons %s', async (_, [typed, ...lost], order) => {
    const [was, ...unanswered] = [{}, ...lost].map((one) => ({ ...OPENED, inOrder: true, ...one }));
    const updatedAt = COURSE.updatedAt;
    await changeCourse(COURSE_ID, {
      values: { ...OPENED, inOrder: true, description: 'Mine', ...typed },
      rules: { contentFixed: true },
      shownCategory: OPENED.category,
      opened: { values: was, videoId: null, updatedAt, unanswered },
    });
    expect(sent()).toMatchObject({ description: 'Mine' });
    expect(sent()?.inOrder).toBe(order);
    expect(sent()?.was).not.toHaveProperty('inOrder');
  });

  it.each([
    ['without its last slash', 'https://mine.example.org', 'https://mine.example.org/'],
    [
      'with a space',
      'https://mine.example.org/My file.pdf',
      'https://mine.example.org/My%20file.pdf',
    ],
    ['in capitals', 'https://MINE.Example.org/ok', 'https://mine.example.org/ok'],
    ['with the usual port', 'https://mine.example.org:443/ok', 'https://mine.example.org/ok'],
    ['of a video page', 'https://youtu.be/abc?t=9', 'https://youtu.be/abc?t=9'],
    ['as it is stored', 'https://mine.example.org/ok', 'https://mine.example.org/ok'],
  ])('knows its own address %s after an answer that was lost', async (_, typed, url) => {
    const link = { kind: 'link', url, completionRule: 'on_confirm' } as const;
    const stored = aCourse({ ...COURSE, content: link, updatedAt: '2027-01-02T00:00:00.000Z' });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: stored });
    const mine = { ...OPENED, url: typed };
    const given = (values: FormValues) => ({
      values,
      rules: {},
      shownCategory: OPENED.category,
      opened: { values: OPENED, videoId: null, updatedAt: COURSE.updatedAt, unanswered: [mine] },
    });
    expect((await changeCourse(COURSE_ID, given(mine))).kind).toBe('saved');
    expect(updateCourse).not.toHaveBeenCalled();
    // The next address, typed over the lost one.
    const next = { ...mine, url: 'https://next.example.org/' };
    expect((await changeCourse(COURSE_ID, given(next))).kind).toBe('saved');
    expect(sent()?.was).toEqual({ content: link });
  });

  it.each([
    ['two spaces in a line', { objectives: ['Ask  twice'] }, { objectives: 'Ask  twice\nMine' }],
    ['a fixed space', { objectives: ['10\u00a0% off'] }, { objectives: '10\u00a0% off\nMine' }],
    ['breaks of Windows', { description: 'One\r\nTwo' }, { description: 'One\nTwo\nMine' }],
    ['spaces around the name', { title: '\u00a0Price  talk ' }, { title: 'Mine' }],
  ])('sends one field of a course with %s, and of the others none', async (_, awkward, typed) => {
    const opened = valuesOf(aCourse({ ...COURSE, ...awkward }));
    const given = (values: FormValues) => ({
      values,
      rules: { contentFixed: true },
      shownCategory: opened.category,
      opened: { values: opened, videoId: null, updatedAt: COURSE.updatedAt, unanswered: [] },
    });
    await changeCourse(COURSE_ID, given({ ...opened, ...typed }));
    const [field] = Object.keys(typed);
    expect(sent()).toEqual({
      [field as string]: expect.anything(),
      was: { [field as string]: expect.anything() },
    });
    vi.mocked(updateCourse).mockClear();
    await changeCourse(COURSE_ID, given({ ...opened, category: 'Safety' }));
    expect(sent()).toEqual({ category: 'Safety', was: { category: 'Sales' } });
  });

  it('is no change to type the line breaks of a text the other way', async () => {
    const opened = { ...OPENED, description: 'One\r\nTwo' };
    await changeCourse(COURSE_ID, {
      values: { ...opened, description: 'One\nTwo' },
      rules: { contentFixed: true },
      shownCategory: OPENED.category,
      opened: { values: opened, videoId: null, updatedAt: COURSE.updatedAt, unanswered: [] },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('says no more than that it failed when an older API does not know the comparison', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'invalid', paths: ['body'] });
    expect(await change({ title: 'Mine' })).toEqual({ kind: 'failed', requestId: null });
  });

  it('neither sends nor reloads unchanged details before a picture can be sent', async () => {
    expect(await change({})).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(updateCourse).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([[VERSION], [null]])(
    'sends a chosen photo with the uploaded picture that was seen: %j',
    async (coverVersion) => {
      await changeCourse(COURSE_ID, {
        values: { ...OPENED, coverPhoto: 'desk-forest' },
        rules: { contentFixed: true },
        shownCategory: OPENED.category,
        opened: {
          values: OPENED,
          videoId: null,
          updatedAt: COURSE.updatedAt,
          unanswered: [],
          coverVersion,
        },
      });
      expect(sent()).toEqual({ coverPhoto: 'desk-forest', was: { coverVersion } });
    },
  );

  it('sends a chosen photo with nothing to compare when it is not known which was seen', async () => {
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

  it.each([
    ['Field sales', 'Field sales'],
    [null, ''],
  ])(
    'says which category it has now (%j) when that is all they changed',
    async (stored, category) => {
      const now = aCourse({ category: stored });
      vi.mocked(updateCourse).mockResolvedValue({
        ok: false,
        kind: 'conflict',
        paths: ['category'],
      });
      vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: now });
      expect(await change({ category: 'Safety' })).toEqual({ kind: 'category_moved', category });
    },
  );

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

  it('answers with when it was stored once nothing is left to send', async () => {
    stored(landed);
    expect(await change(lost, lost)).toEqual({ ...SAVED, updatedAt: LATER });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
  });

  it('takes nobody else for its own later save, when a try found all of it stored', async () => {
    stored(landed);
    const found = await change(lost, lost);
    expect(found).toEqual({ ...SAVED, updatedAt: LATER });
    // The next name never arrives. The one after it stands on the time that was answered.
    const next = { ...OPENED, title: 'Next' };
    const again = await changeCourse(COURSE_ID, {
      values: next,
      rules: { contentFixed: true },
      shownCategory: OPENED.category,
      opened: {
        values: { ...OPENED, ...lost },
        videoId: null,
        updatedAt: 'updatedAt' in found ? found.updatedAt : '',
        unanswered: [next],
      },
    });
    expect(again.kind).toBe('saved');
    expect(sent()).toEqual({ title: 'Next', was: { title: 'Mine' } });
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

  it.each([
    ['is saved when only a lost picture of mine came in between', { coverVersion: 'new' }, 'saved'],
    ['is left to the author when that picture never arrived', {}, 'changed_meanwhile'],
  ])('%s', async (_, now, kind) => {
    stored({ ...now, updatedAt: LATER });
    const values = { ...OPENED, ...lost };
    const opened = { values: OPENED, videoId: null, updatedAt: COURSE.updatedAt };
    const result = await changeCourse(COURSE_ID, {
      values,
      rules: { contentFixed: true },
      shownCategory: OPENED.category,
      opened: { ...opened, unanswered: [values], coverBefore: COURSE.coverVersion ?? null },
    });
    expect(result.kind).toBe(kind);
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
      rules: { keepsFile: true },
      shownCategory: opened.category,
      opened: {
        values: opened,
        videoId: seenFormOf({ ...COURSE, content }).file?.videoId ?? null,
        updatedAt: COURSE.updatedAt,
        unanswered,
      },
    });
  };

  it('goes with all that it was', async () => {
    await save(video, { percent: '90' });
    const { file: _, ...was } = video;
    expect(sent()).toEqual({ content: { ...was, completionPercent: 90 }, was: { content: was } });
  });

  const uploaded = (videoId: string) =>
    ({ ...video, url: null, file: { videoId, fileName: 'a.mp4' } }) as Course['content'];
  const OWN = '66666666-6666-4666-8666-666666666601';
  const THEIRS = '66666666-6666-4666-8666-666666666602';

  it.each([
    ['a link is saved', link('https://mine.example.org/')],
    ['the share to watch is changed', { percent: '95' }],
  ])('is told as the file it was when %s', async (_, typed) => {
    await save(uploaded(OWN), typed);
    expect(sent()?.was).toEqual({
      content: { kind: 'video', videoId: OWN, completionPercent: 80, durationSeconds: null },
    });
  });

  it.each([
    ['is saved again after a lost answer while it is the same file', OWN, 'saved'],
    ['is left to the author when another file is there after it', THEIRS, 'changed_meanwhile'],
  ])('%s', async (_, videoId, kind) => {
    const opened = valuesOf({ ...COURSE, content: uploaded(OWN) });
    const mine = { ...opened, percent: '95' };
    const content = { ...uploaded(videoId), completionPercent: 95 } as Course['content'];
    const updatedAt = '2026-12-24T10:00:00.000Z';
    vi.mocked(fetchCourse).mockResolvedValue({
      ok: true,
      data: { ...COURSE, content, updatedAt },
    });
    const result = await changeCourse(COURSE_ID, {
      values: mine,
      rules: { keepsFile: true },
      shownCategory: opened.category,
      opened: {
        values: opened,
        videoId: OWN,
        updatedAt: COURSE.updatedAt,
        unanswered: [mine],
      },
    });
    expect(result.kind).toBe(kind);
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('is refused as today when it became a package right before the save', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['content'] });
    const before = { ...COURSE, content: link('https://a.example.org/') };
    const now = { ...COURSE, content: { kind: 'scorm' } } as Course;
    const opened = valuesOf(before);
    vi.mocked(fetchCourse)
      .mockResolvedValueOnce({ ok: true, data: before })
      .mockResolvedValueOnce({ ok: true, data: now });
    const result = await changeCourse(COURSE_ID, {
      values: { ...opened, url: 'https://mine.example.org/' },
      rules: {},
      opened: { values: opened, videoId: null, updatedAt: COURSE.updatedAt, unanswered: [] },
    });
    expect(result).toEqual({ kind: 'conflict' });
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
        videoId: null,
        updatedAt: COURSE.updatedAt,
        unanswered: [{ ...opened, url: mine }],
      },
    });
    expect(sent()).toMatchObject({ content: link(old), was: { content: link(mine) } });
  });
});
