// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aCoach,
  aCourse,
  anOtherCourse,
  aPackageCourse,
  aRoleplay,
  aToolCourse,
  aVideo,
  COURSE_ID,
} from '../../../../../../test/courses';
import {
  createCourse,
  createToolCourse,
  fetchCourse,
  setCoursePublished,
  updateCourse,
} from '../../../../../_api/courses';
import { saveCoursePicture } from '../../../../../_api/course-pictures';
import { defaultPhotoOf } from '../../_cover/picture';
import { EMPTY_FORM } from '../../_form/course-form';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { addCourse, addToolCourse } from '../add-course';
import { changeCourse, sendPicture } from '../change';
import { publishCourse } from '../publish';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  createCourse: vi.fn(),
  createToolCourse: vi.fn(),
  fetchCourse: vi.fn(),
  setCoursePublished: vi.fn(),
  updateCourse: vi.fn(),
}));

vi.mock('../../../../../_api/course-pictures', () => ({ saveCoursePicture: vi.fn() }));

const VALUES = { ...EMPTY_FORM, title: 'Price talk', url: 'https://learn.example.org/p' };
// The photo that goes with this name when nobody chose one.
const PHOTO = defaultPhotoOf(VALUES.title)?.name;
const VIDEO = { ...VALUES, kind: 'video' as const, url: 'https://media.example.org/a.mp4' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aCourse() });
});

describe('adding a course that opens an outside tool', () => {
  const TOOL_ID = '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a11';
  const refuse = (paths: string[]) =>
    vi.mocked(createToolCourse).mockResolvedValue({ ok: false, kind: 'invalid', paths });

  it('creates it with the tool, whatever address the form held', async () => {
    vi.mocked(createToolCourse).mockResolvedValue({ ok: true, data: aToolCourse() });
    expect(await addToolCourse(VALUES, TOOL_ID)).toEqual({ kind: 'saved', id: aToolCourse().id });
    expect(createToolCourse).toHaveBeenCalledWith({
      coverPhoto: PHOTO,
      coverIsDefault: true,
      title: 'Price talk',
      description: null,
      objectives: [],
      category: null,
      content: { kind: 'lti', toolId: TOOL_ID },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
  });

  it('sends nothing without a name or a tool', async () => {
    const unnamed = await addToolCourse({ ...VALUES, title: ' ' }, TOOL_ID);
    expect(unnamed).toEqual({ kind: 'invalid', errors: { title: FIELD_ERRORS.titleNeeded } });
    for (const tool of [null, 'coach', '../me']) {
      expect(await addToolCourse(VALUES, tool)).toEqual({ kind: 'failed', requestId: null });
    }
    expect(createToolCourse).not.toHaveBeenCalled();
  });

  it('passes the chosen activity through and reports an expired choice', async () => {
    const content = {
      kind: 'lti',
      toolId: TOOL_ID,
      choiceId: 'c1879d31-d319-45d5-b45c-7b433a27116c',
      url: 'https://tool.example.org/launch',
    };
    vi.mocked(createToolCourse).mockResolvedValueOnce({ ok: true, data: aToolCourse() });
    expect(await addToolCourse(VALUES, content)).toEqual({ kind: 'saved', id: aToolCourse().id });
    expect(createToolCourse).toHaveBeenCalledWith(expect.objectContaining({ content }));

    vi.mocked(createToolCourse).mockResolvedValueOnce({
      ok: false,
      kind: 'invalid',
      paths: ['body.content.choiceId'],
    });
    expect(await addToolCourse(VALUES, content)).toEqual({ kind: 'choice_expired' });
  });

  it('tells a tool that is gone from a field that is wrong', async () => {
    refuse(['content.url']);
    const link = { kind: 'lti', toolId: TOOL_ID, url: 'http://tool.example.org/' };
    expect(await addToolCourse(VALUES, link)).toEqual({
      kind: 'invalid',
      errors: { url: 'Enter a full web address that starts with https://.' },
    });
    refuse(['content.toolId']);
    expect(await addToolCourse(VALUES, TOOL_ID)).toEqual({ kind: 'conflict' });
    refuse(['body.title']);
    expect(await addToolCourse(VALUES, TOOL_ID)).toEqual({
      kind: 'invalid',
      errors: { title: FIELD_ERRORS.title },
    });
  });

  it('says that this server opens no tools', async () => {
    vi.mocked(createToolCourse).mockResolvedValue({ ok: false, kind: 'tools_off' });
    expect(await addToolCourse(VALUES, TOOL_ID)).toEqual({ kind: 'tools_off', title: null });
  });
});

describe('adding a course', () => {
  it('sends the key of the try, and takes a deleted one for a course that is gone', async () => {
    const key = crypto.randomUUID();
    vi.mocked(createCourse).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await addCourse(VALUES, key)).toEqual({ kind: 'gone' });
    expect(createCourse).toHaveBeenCalledWith(expect.objectContaining({ key }));
  });

  const KEY = crypto.randomUUID();
  const made = (changes: Parameters<typeof aCourse>[0] = {}) =>
    aCourse({
      title: 'Price talk',
      description: null,
      content: { kind: 'link', url: 'https://learn.example.org/p', completionRule: 'on_confirm' },
      ...changes,
    });

  it('says a course sent with a key is saved when it has what was sent', async () => {
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: made() });
    expect(await addCourse(VALUES, KEY)).toEqual({ kind: 'saved', id: COURSE_ID });
  });

  it.each([
    ['name', { title: 'Theirs now' }],
    ['description', { description: 'Their line.' }],
    ['category', { category: 'Sales' }],
    ['content', { content: null }],
  ])('says it changed meanwhile when the %s is not what was sent', async (_name, changes) => {
    const data = made(changes);
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data });
    expect(await addCourse(VALUES, KEY)).toMatchObject({
      kind: 'changed_meanwhile',
      now: { course: { id: COURSE_ID, title: data.title } },
    });
  });

  it('creates it as the form says and goes to it', async () => {
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: aCourse() });
    expect(await addCourse(VALUES)).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(createCourse).toHaveBeenCalledWith({
      coverPhoto: PHOTO,
      coverIsDefault: true,
      title: 'Price talk',
      description: null,
      objectives: [],
      category: null,
      content: { kind: 'link', url: 'https://learn.example.org/p', completionRule: 'on_confirm' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
  });

  it('checks the form again on the server and sends nothing when it is wrong', async () => {
    expect(await addCourse({ ...VALUES, url: 'javascript:alert(1)' })).toEqual({
      kind: 'invalid',
      errors: { url: FIELD_ERRORS.url },
    });
    expect(createCourse).not.toHaveBeenCalled();
  });

  it('saves a course that has nothing to open yet', async () => {
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: aCourse({ content: null }) });
    expect(await addCourse({ ...VALUES, url: '' })).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(createCourse).toHaveBeenCalledWith({
      coverPhoto: PHOTO,
      coverIsDefault: true,
      title: 'Price talk',
      description: null,
      objectives: [],
      category: null,
    });
  });

  it('refuses input that is not the form', async () => {
    expect(await addCourse({ title: 'x' })).toEqual({ kind: 'failed', requestId: null });
    expect(await addCourse({ ...VALUES, extra: 1 })).toMatchObject({ kind: 'failed' });
  });

  it.each(['title', 'description'] as const)(
    'puts the API refusal on the %s field',
    async (field) => {
      vi.mocked(createCourse).mockResolvedValue({
        ok: false,
        kind: 'invalid',
        paths: [`body.${field}`],
      });
      expect(await addCourse({ ...VALUES, description: 'How to talk about price.' })).toEqual({
        kind: 'invalid',
        errors: { [field]: FIELD_ERRORS[field] },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it('says a role taken away is a refusal, and no answer may have saved it', async () => {
    vi.mocked(createCourse).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await addCourse(VALUES)).toEqual({ kind: 'forbidden' });
    vi.mocked(createCourse).mockResolvedValueOnce({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    expect(await addCourse(VALUES)).toEqual({ kind: 'unreachable' });
  });
});

describe('the picture of a course', () => {
  const PICTURE = { contentType: 'image/png', data: 'iVBORw0KGgo=' };

  it('is stored for a new course, as chosen or as it goes with the name', async () => {
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: aCourse() });
    await addCourse({ ...VALUES, coverPhoto: 'team-table' });
    await addCourse(VALUES);
    const sent = vi.mocked(createCourse).mock.calls.map(([body]) => body.coverPhoto);
    expect(sent).toEqual(['team-table', PHOTO]);
  });

  it('is told to be the default, which may be replaced, only when nobody chose it', async () => {
    vi.mocked(createCourse).mockResolvedValue({ ok: true, data: aCourse() });
    await addCourse({ ...VALUES, coverPhoto: 'team-table' });
    await addCourse(VALUES);
    const told = vi.mocked(createCourse).mock.calls.map(([body]) => body.coverIsDefault);
    expect(told).toEqual([undefined, true]);
  });

  it('is changed only when one was chosen', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
    await changeCourse(COURSE_ID, { values: VALUES, rules: {} });
    await changeCourse(COURSE_ID, { values: { ...VALUES, coverPhoto: 'team-table' }, rules: {} });
    const sent = vi.mocked(updateCourse).mock.calls.map(([, body]) => body.coverPhoto);
    expect(sent).toEqual([undefined, 'team-table']);
  });

  it('keeps the photo that was shown only while the course has no picture', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
    const renamed = { values: VALUES, rules: { contentFixed: true }, shownPhoto: 'team-table' };
    await changeCourse(COURSE_ID, renamed);
    // Somebody uploaded a picture after the page was opened.
    const data = { ...aCourse(), coverPhoto: null, coverVersion: 'v1' };
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data });
    await changeCourse(COURSE_ID, renamed);
    const sent = vi.mocked(updateCourse).mock.calls.map(([, body]) => body.coverPhoto);
    expect(sent).toEqual(['team-table', undefined]);
  });

  it('cannot be a photo there is not', async () => {
    expect(await addCourse({ ...VALUES, coverPhoto: 'no-such' })).toMatchObject({ kind: 'failed' });
    expect(createCourse).not.toHaveBeenCalled();
  });

  it('says why when the company has no room for it', async () => {
    const companyLimit = { kind: 'company_limit', message: 'Full.' } as const;
    vi.mocked(saveCoursePicture).mockResolvedValue({ ok: false, kind: 'conflict', companyLimit });
    expect(await sendPicture(COURSE_ID, PICTURE)).toEqual({ kind: 'no_picture', why: 'Full.' });
  });

  it('reads the saved course after a picture conflict', async () => {
    const picture = { ...PICTURE, coverVersion: null };
    vi.mocked(saveCoursePicture).mockResolvedValue({
      ok: false,
      kind: 'conflict',
      paths: ['coverVersion'],
    });
    const data = aCourse({ coverVersion: crypto.randomUUID() });
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data });
    expect(await sendPicture(COURSE_ID, picture)).toMatchObject({
      kind: 'changed_meanwhile',
      now: { course: { coverVersion: data.coverVersion } },
    });
    expect(saveCoursePicture).toHaveBeenCalledWith(COURSE_ID, picture, undefined);
  });

  it('is sent as a file, unless it is not a picture', async () => {
    vi.mocked(saveCoursePicture).mockResolvedValue({ ok: true, data: aCourse() });
    expect(await sendPicture(COURSE_ID, PICTURE)).toEqual({ kind: 'saved', id: COURSE_ID });
    expect(saveCoursePicture).toHaveBeenCalledExactlyOnceWith(COURSE_ID, PICTURE, undefined);
    const svg = { ...PICTURE, contentType: 'image/svg+xml' };
    expect(await sendPicture(COURSE_ID, svg)).toMatchObject({ kind: 'failed' });
    expect(await sendPicture('../x', PICTURE)).toMatchObject({ kind: 'failed' });
    expect(await sendPicture(COURSE_ID, PICTURE, 'no')).toMatchObject({ kind: 'failed' });
    expect(saveCoursePicture).toHaveBeenCalledOnce();
  });

  it('says that the draft was published meanwhile, and passes on that the page knows', async () => {
    const paths = ['wasPublished'];
    vi.mocked(saveCoursePicture).mockResolvedValueOnce({ ok: false, kind: 'conflict', paths });
    expect(await sendPicture(COURSE_ID, PICTURE, false)).toEqual({ kind: 'published_meanwhile' });
    vi.mocked(saveCoursePicture).mockResolvedValueOnce({ ok: true, data: aCourse() });
    expect(await sendPicture(COURSE_ID, PICTURE, true)).toMatchObject({ kind: 'saved' });
    const sent = vi.mocked(saveCoursePicture).mock.calls.map(([, , wasPublished]) => wasPublished);
    expect(sent).toEqual([false, true]);
  });
});

describe('a new category when there are as many as there can be', () => {
  const companyLimit = { kind: 'company_limit', message: 'Full.', of: 'categories' } as const;
  const refused = { ok: false, kind: 'conflict', companyLimit } as const;
  const atTheField = { kind: 'invalid', errors: { category: 'Full.' } };
  const values = { ...VALUES, category: 'One too many' };

  it('is refused at its field, for each way to save a course', async () => {
    vi.mocked(createCourse).mockResolvedValue(refused);
    expect(await addCourse(values)).toEqual(atTheField);
    vi.mocked(createToolCourse).mockResolvedValue(refused);
    expect(await addToolCourse(values, COURSE_ID)).toEqual(atTheField);
    vi.mocked(updateCourse).mockResolvedValue(refused);
    expect(await changeCourse(COURSE_ID, { values, rules: {} })).toEqual(atTheField);
  });

  it('is not what a move of the company says', async () => {
    const { of: _of, ...moving } = companyLimit;
    vi.mocked(createCourse).mockResolvedValue({ ...refused, companyLimit: moving });
    expect(await addCourse(values)).toEqual({ kind: 'conflict' });
  });
});

describe('changing a course', () => {
  it('sends the title, description and content as a whole', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
    await changeCourse(COURSE_ID, { values: VALUES, rules: {} });
    expect(updateCourse).toHaveBeenCalledWith(COURSE_ID, {
      title: 'Price talk',
      description: null,
      objectives: [],
      category: null,
      content: { kind: 'link', url: 'https://learn.example.org/p', completionRule: 'on_confirm' },
    });
  });

  it.each([
    ['Sales', 'Sales', undefined],
    ['', '', undefined],
    ['Safety', 'Sales', 'Safety'],
    ['', 'Sales', null],
  ])(
    'sends the category (%j) only when it is not the one the form opened with (%j): someone may have renamed that',
    async (category, shownCategory, sent) => {
      vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
      await changeCourse(COURSE_ID, { values: { ...VALUES, category }, rules: {}, shownCategory });
      expect(vi.mocked(updateCourse).mock.calls[0]?.[1].category).toBe(sent);
    },
  );

  describe('after a save of another category that got no answer', () => {
    const OPENED_AT = '2026-12-01T08:00:00.000Z';
    const LATER = '2026-12-01T09:00:00.000Z';
    const again = async (
      category: string,
      stored: { category: string | null; updatedAt: string; coverVersion?: string },
      coverBefore?: string,
      shownCategory = 'Sales',
    ) => {
      vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
      vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: { ...aCourse(), ...stored } });
      const result = await changeCourse(COURSE_ID, {
        values: { ...VALUES, category },
        rules: { contentFixed: true },
        shownCategory,
        unansweredSince: OPENED_AT,
        opened: {
          values: { ...VALUES, title: 'Before', category: shownCategory },
          videoId: null,
          updatedAt: OPENED_AT,
          unanswered: [],
          coverBefore,
        },
      });
      return { result, sent: vi.mocked(updateCourse).mock.calls[0]?.[1] };
    };

    it.each([
      ['it never arrived', 'Safety', { category: 'Sales', updatedAt: OPENED_AT }, 'Safety'],
      ['it had arrived', 'Safety', { category: 'Safety', updatedAt: LATER }, undefined],
      [
        'it had arrived and is stored with one space',
        'Fire  safety',
        { category: 'Fire safety', updatedAt: LATER },
        undefined,
      ],
      [
        'it had arrived in a category that reads the same',
        'fire safety',
        { category: 'Fire  Safety', updatedAt: LATER },
        undefined,
      ],
      [
        'it never arrived and changes only a capital',
        'sales',
        { category: 'Sales', updatedAt: OPENED_AT },
        'sales',
      ],
      [
        'it never arrived and was put back',
        'Sales',
        { category: 'Sales', updatedAt: OPENED_AT },
        undefined,
      ],
    ])('saves the rest, and the category if needed: %s', async (_why, wanted, stored, category) => {
      const { result, sent } = await again(wanted, stored);
      expect(result).toMatchObject({ kind: 'saved' });
      expect(sent).toMatchObject({ title: VALUES.title });
      expect(sent?.category).toBe(category);
    });

    it.each([
      ['renamed since', 'Safety', { category: 'Compliance', updatedAt: LATER }, 'Compliance'],
      ['renamed to what it had before', 'Safety', { category: 'Sales', updatedAt: LATER }, 'Sales'],
      ['taken away since', 'Safety', { category: null, updatedAt: LATER }, ''],
      [
        'renamed since, and put back here',
        'Sales',
        { category: 'Compliance', updatedAt: LATER },
        'Compliance',
      ],
    ])(
      'asks and saves nothing when the category was %s',
      async (_why, wanted, stored, category) => {
        const { result, sent } = await again(wanted, stored);
        expect(result).toEqual({ kind: 'category_moved', category });
        expect(sent).toBeUndefined();
      },
    );

    describe('and the other category looks the same as the one it had', () => {
      it('sends it when nothing was saved since', async () => {
        const stored = { category: 'Sales EU', updatedAt: OPENED_AT };
        const { result, sent } = await again('Sales  EU', stored, undefined, 'Sales EU');
        expect(result).toMatchObject({ kind: 'saved' });
        expect(sent?.category).toBe('Sales  EU');
      });

      it('asks when somebody changed the course since', async () => {
        const stored = { category: 'Sales EU', updatedAt: LATER };
        const { result, sent } = await again('Sales  EU', stored, undefined, 'Sales EU');
        expect(result).toEqual({ kind: 'category_moved', category: 'Sales EU' });
        expect(sent).toBeUndefined();
      });

      it('knows it when it is there', async () => {
        const stored = { category: 'Sales  EU', updatedAt: LATER };
        const { result, sent } = await again('Sales  EU', stored, undefined, 'Sales EU');
        expect(result).toMatchObject({ kind: 'saved' });
        expect(sent?.category).toBeUndefined();
      });
    });

    describe('and one of a picture that got none either', () => {
      it('sends it when that picture is all that was stored since', async () => {
        const stored = { category: 'Sales', updatedAt: LATER, coverVersion: 'mine' };
        const { result, sent } = await again('Safety', stored, 'before');
        expect(result).toMatchObject({ kind: 'saved' });
        expect(sent?.category).toBe('Safety');
      });

      it.each([
        ['someone renamed it beside my picture', 'Compliance', 'mine'],
        ['the picture is the one from before', 'Sales', 'before'],
      ])('asks when %s', async (_why, category, coverVersion) => {
        const stored = { category, updatedAt: LATER, coverVersion };
        const { result, sent } = await again('Safety', stored, 'before');
        expect(result).toEqual({ kind: 'category_moved', category });
        expect(sent).toBeUndefined();
      });
    });

    it('saves nothing when the course cannot be read', async () => {
      vi.mocked(fetchCourse).mockResolvedValue({
        ok: false,
        kind: 'unavailable',
        reason: 'network',
      });
      const values = { ...VALUES, category: 'Safety' };
      const input = {
        values,
        rules: { contentFixed: true },
        shownCategory: 'Sales',
        unansweredSince: OPENED_AT,
      };
      expect(await changeCourse(COURSE_ID, input)).toEqual({ kind: 'unreachable' });
      expect(updateCourse).not.toHaveBeenCalled();
    });
  });

  it('asks for the length of a published video before sending', async () => {
    expect(await changeCourse(COURSE_ID, { values: VIDEO, rules: { needsLength: true } })).toEqual({
      kind: 'invalid',
      errors: { length: FIELD_ERRORS.lengthNeeded },
    });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('says a refused change is a conflict, and a removed course is gone', async () => {
    vi.mocked(updateCourse).mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    expect(await changeCourse(COURSE_ID, { values: VALUES, rules: {} })).toEqual({
      kind: 'conflict',
    });
    vi.mocked(updateCourse).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    expect(await changeCourse(COURSE_ID, { values: VALUES, rules: {} })).toEqual({
      kind: 'gone',
    });
  });

  it('says that a draft was published meanwhile, and passes on that the page knows', async () => {
    const paths = ['wasPublished'];
    vi.mocked(updateCourse).mockResolvedValueOnce({ ok: false, kind: 'conflict', paths });
    const input = { values: VALUES, rules: {} };
    expect(await changeCourse(COURSE_ID, { ...input, wasPublished: false })).toEqual({
      kind: 'published_meanwhile',
    });
    vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCourse() });
    expect(await changeCourse(COURSE_ID, { ...input, wasPublished: true })).toMatchObject({
      kind: 'saved',
    });
    const sent = vi.mocked(updateCourse).mock.calls.map(([, body]) => body.wasPublished);
    expect(sent).toEqual([false, true]);
  });

  it('refuses an id that is not one', async () => {
    expect(await changeCourse('../x', { values: VALUES, rules: {} })).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('a form opened before the course became something else', () => {
  it.each([
    ['a coach', aCoach()],
    ['an outside tool', aToolCourse()],
    ['a roleplay', aRoleplay()],
    ['a package', aPackageCourse('scorm')],
    ['a type it does not know', anOtherCourse()],
  ])('does not turn %s back into a link', async (_name, course) => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: course });
    const saved = await changeCourse(COURSE_ID, { values: VALUES, rules: {} });
    expect(saved).toEqual({ kind: 'conflict' });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('sends nothing when it cannot tell what the course is now', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
    const saved = await changeCourse(COURSE_ID, { values: VALUES, rules: {} });
    expect(saved).toEqual({ kind: 'gone' });
    expect(updateCourse).not.toHaveBeenCalled();
  });

  it('still changes the name, which leaves the content alone', async () => {
    vi.mocked(updateCourse).mockResolvedValue({ ok: true, data: aCoach() });
    await changeCourse(COURSE_ID, { values: VALUES, rules: { contentFixed: true } });
    expect(updateCourse).toHaveBeenCalledWith(COURSE_ID, {
      title: 'Price talk',
      description: null,
      objectives: [],
      category: null,
      content: undefined,
    });
  });
});

// The form makes a link or a video: any other kind would be sent on as a video.
describe('a kind the form cannot make', () => {
  it.each(['coach', 'roleplay', 'lti'])('is not added as a %s', async (kind) => {
    expect(await addCourse({ ...VIDEO, kind })).toEqual({ kind: 'failed', requestId: null });
    expect(createCourse).not.toHaveBeenCalled();
  });

  it.each(['coach', 'roleplay', 'lti'])('does not change a course as a %s', async (kind) => {
    const values = { ...VIDEO, kind };
    expect(await changeCourse(COURSE_ID, { values, rules: {} })).toMatchObject({ kind: 'failed' });
    expect(updateCourse).not.toHaveBeenCalled();
  });
});

describe('publishing', () => {
  it('publishes and answers where the course stands now', async () => {
    vi.mocked(setCoursePublished).mockResolvedValue({ ok: true, data: aVideo() });
    expect(await publishCourse(COURSE_ID, true, 4)).toEqual({ kind: 'done', state: 'published' });
    expect(setCoursePublished).toHaveBeenCalledWith(COURSE_ID, true, 4);
  });

  it.each(['conflict', 'modules_changed'] as const)('says it was refused: %s', async (kind) => {
    vi.mocked(setCoursePublished).mockResolvedValue({ ok: false, kind });
    expect(await publishCourse(COURSE_ID, true, 4)).toEqual({ kind });
  });

  it('says that learners would see no lesson', async () => {
    const paths = ['hidden'];
    vi.mocked(setCoursePublished).mockResolvedValue({ ok: false, kind: 'conflict', paths });
    expect(await publishCourse(COURSE_ID, true, 4)).toEqual({ kind: 'nothing_shown' });
  });

  it('refuses anything but yes or no, and a revision that is none', async () => {
    expect(await publishCourse(COURSE_ID, 'yes')).toMatchObject({ kind: 'failed' });
    expect(await publishCourse(COURSE_ID, true, 'latest')).toMatchObject({ kind: 'failed' });
    expect(setCoursePublished).not.toHaveBeenCalled();
  });
});

it('passes on whether the lessons open in order, and says nothing where the form does not', async () => {
  vi.mocked(updateCourse).mockReset().mockResolvedValue({ ok: true, data: aCourse() });
  await changeCourse(COURSE_ID, { values: { ...VALUES, inOrder: true }, rules: {} });
  await changeCourse(COURSE_ID, { values: VALUES, rules: {} });
  const sent = vi.mocked(updateCourse).mock.calls.map(([, body]) => body.inOrder);
  expect(sent).toEqual([true, undefined]);
});
