// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { createCourse, fetchCourse, updateCourse } from '../../../../../_api/courses';
import { defaultPhotoOf } from '../../_cover/picture';
import { EMPTY_FORM } from '../../_form/course-form';
import { changeOfMet } from '../../_form/course-met';
import { seenFormOf } from '../../_form/seen-form';
import { addCourse } from '../add-course';
import { changeCourse } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  createCourse: vi.fn(),
  fetchCourse: vi.fn(),
  updateCourse: vi.fn(),
}));

const KEY = crypto.randomUUID();
const FIRST = { ...EMPTY_FORM, title: 'Price talk' };
const LATER = { ...EMPTY_FORM, title: 'Price talk, second edition' };
const photo = (title: string) => defaultPhotoOf(title)?.name ?? null;
/** The course as the first try made it. */
const made = (changes: Parameters<typeof aCourse>[0] = {}) =>
  aCourse({
    title: FIRST.title,
    description: null,
    content: null,
    published: false,
    coverPhoto: photo(FIRST.title),
    ...changes,
  });
const there = (course = made()) =>
  vi.mocked(createCourse).mockResolvedValue({ ok: true, data: course });
const changed = () => vi.mocked(updateCourse).mock.calls[0]?.[1];

beforeEach(() => {
  vi.resetAllMocks();
  there();
  vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: made() });
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: made() });
});

describe('a new course that an earlier try made, with other words in the form by now', () => {
  it('saves them as a checked change while the recovered course is a draft', async () => {
    expect(await addCourse(LATER, KEY, [FIRST])).toMatchObject({ kind: 'saved', id: COURSE_ID });

    expect(changed()).toMatchObject({
      title: LATER.title,
      coverPhoto: photo(LATER.title),
      was: { title: FIRST.title },
    });
    expect(changed()).not.toHaveProperty('content');
  });

  it('returns the recovered live course for review before writing the changed form', async () => {
    there(made({ published: true }));
    expect(await addCourse(LATER, KEY, [FIRST])).toMatchObject({
      kind: 'changed_meanwhile',
      now: { course: { id: COURSE_ID } },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('lets a pending picture retry reach the upload without treating its placeholder as a choice', async () => {
    const coverPhoto = photo(FIRST.title);
    const sent = { ...FIRST, coverPhoto };
    const coverVersion = crypto.randomUUID();
    there(made({ coverPhoto: null, coverVersion }));

    expect(await addCourse(sent, KEY, [sent], true)).toMatchObject({
      kind: 'saved',
      id: COURSE_ID,
    });
    expect(createCourse).toHaveBeenCalledWith(expect.objectContaining({ key: KEY, coverPhoto }));
    expect(vi.mocked(createCourse).mock.calls[0]?.[0]).not.toHaveProperty('coverIsDefault');
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('changes only the details of a recovered draft while its picture is pending', async () => {
    there(made({ coverPhoto: null, coverVersion: crypto.randomUUID() }));
    const sent = { ...FIRST, coverPhoto: photo(FIRST.title) };
    const revised = { ...LATER, coverPhoto: photo(LATER.title) };

    expect(await addCourse(revised, KEY, [sent], true)).toMatchObject({
      kind: 'saved',
      id: COURSE_ID,
    });
    expect(changed()).toMatchObject({ title: LATER.title, was: { title: FIRST.title } });
    expect(changed()?.coverPhoto).toBeUndefined();
    expect(changed()?.was).not.toHaveProperty('coverVersion');
  });

  it('asks for review before uploading to a recovered published course', async () => {
    there(made({ published: true }));
    expect(await addCourse(FIRST, KEY, [FIRST], true)).toMatchObject({
      kind: 'changed_meanwhile',
      now: { published: true },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('accepts the confirmed live picture retry only if its saved details still match', async () => {
    there(made({ published: true }));
    expect(await addCourse(FIRST, KEY, [FIRST], true, true)).toEqual({
      kind: 'saved',
      id: COURSE_ID,
    });
    expect(updateCourse).not.toHaveBeenCalled();

    there(made({ published: true, title: 'Colleague title' }));
    expect(await addCourse(FIRST, KEY, [FIRST], true, true)).toMatchObject({
      kind: 'changed_meanwhile',
      now: { published: true, initial: { title: 'Colleague title' } },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('returns an unseen uploaded cover for review before replacing it with a stock photo', async () => {
    const coverVersion = crypto.randomUUID();
    there(made({ coverPhoto: null, coverVersion }));
    expect(await addCourse({ ...FIRST, coverPhoto: 'desk-sunset' }, KEY, [FIRST])).toMatchObject({
      kind: 'changed_meanwhile',
      now: { course: { coverVersion } },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('sends the reviewed version with the confirmed stock photo replacement', async () => {
    const coverVersion = crypto.randomUUID();
    const now = seenFormOf(made({ coverPhoto: null, coverVersion }));
    const chosen = { ...FIRST, coverPhoto: 'desk-sunset' as const };
    const input = { ...changeOfMet(chosen, now), rules: { contentOptional: true } };

    expect(await changeCourse(COURSE_ID, input)).toMatchObject({ kind: 'saved' });
    expect(changed()).toMatchObject({ coverPhoto: chosen.coverPhoto, was: { coverVersion } });
  });

  it('saves a photo chosen only now, and writes nothing once the course has it', async () => {
    const chosen = { ...FIRST, coverPhoto: 'desk-sunset' as const };

    await addCourse(chosen, KEY, [FIRST]);
    there(made({ coverPhoto: 'desk-sunset' }));
    await addCourse(chosen, KEY, [FIRST, chosen]);

    expect(vi.mocked(updateCourse).mock.calls).toHaveLength(1);
    expect(changed()).toMatchObject({ coverPhoto: 'desk-sunset' });
  });

  it('leaves a picture of its own that the course has by now', async () => {
    there(made({ coverPhoto: null, coverVersion: '2' }));

    await addCourse(LATER, KEY, [FIRST]);

    expect(changed()?.coverPhoto).toBeUndefined();
  });

  it('shows words that no try sent, and changes nothing', async () => {
    there(made({ title: 'Theirs now' }));

    expect(await addCourse(LATER, KEY, [FIRST])).toMatchObject({
      kind: 'changed_meanwhile',
      now: { course: { title: 'Theirs now' } },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('does not take it for saved when the change is refused and nothing can be read', async () => {
    const refused = { ok: false as const, kind: 'conflict' as const, paths: ['title'] };
    vi.mocked(updateCourse).mockResolvedValue(refused);
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });

    expect(await addCourse(LATER, KEY, [FIRST])).toEqual({ kind: 'unreachable' });
  });

  it('takes what lessons open for no part of a form without an address', async () => {
    const content = { kind: 'link', url: 'https://example.com/a', completionRule: 'on_open' };
    there(made({ content: content as never, moduleCounts: { modules: 1, items: 1 } as never }));

    expect(await addCourse(FIRST, KEY)).toMatchObject({ kind: 'saved' });
    expect(updateCourse).not.toHaveBeenCalled();
  });
});

describe('a company with as many course categories as it can have', () => {
  const full = {
    ok: false as const,
    kind: 'conflict' as const,
    companyLimit: {
      kind: 'company_limit' as const,
      of: 'categories' as const,
      message: 'Choose a category that is there.',
    },
  };
  const atCategory = { kind: 'invalid', errors: { category: full.companyLimit.message } };

  it('is told so at the category of a course sent with a key, not that it was deleted', async () => {
    vi.mocked(createCourse).mockResolvedValue(full);

    expect(await addCourse({ ...FIRST, category: 'New' }, KEY, [])).toEqual(atCategory);
  });

  it('is told so when the words typed since bring a new category', async () => {
    vi.mocked(updateCourse).mockResolvedValue(full);

    expect(await addCourse({ ...LATER, category: 'New' }, KEY, [FIRST])).toEqual(atCategory);
  });
});

describe('a new course whose category is stored in the spelling that was there', () => {
  it('is as the form says, so nothing more is written', async () => {
    there(made({ category: 'Field Work' }));

    const typed = { ...FIRST, category: 'field   work' };

    expect(await addCourse(typed, KEY, [])).toMatchObject({ kind: 'saved' });
    expect(updateCourse).not.toHaveBeenCalled();
  });
});
