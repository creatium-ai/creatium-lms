// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import type { Course } from '../../../../../_api/course-shape';
import { saveModules } from '../../../../../_api/course-modules';
import { fetchCourses } from '../../../../../_api/courses';
import { fileGone, notInLibrary, pageChanged, toolRefused, toolsOff } from '../../_copy/reasons';
import { contentFailure } from '../../_modules/content-copy';
import { findUnanswered, saveCourseModules } from '../modules';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/course-modules', () => ({
  fetchModules: vi.fn(),
  saveModules: vi.fn(),
}));
vi.mock('../../../../../_api/courses', () => ({ fetchCourses: vi.fn() }));

const NOW = '2026-11-02T10:20:00.000Z';
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date(NOW) });
});
afterEach(() => vi.useRealTimers());

describe('saving the modules', () => {
  it('explains why the last required lesson must stay', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['modules'] });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    assert(result.kind === 'required_lesson');
    expect(contentFailure(result, true)).toContain('at least one required lesson');
  });

  it('explains that learners must see a lesson of a published course', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['hidden'] });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    assert(result.kind === 'nothing_shown');
    expect(contentFailure(result, true)).toContain('Show at least one');
  });

  it('explains that lessons would wait for each other', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['opens'] });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    assert(result.kind === 'waits_in_circle');
    expect(contentFailure(result, true)).toContain('wait for each other');
  });

  it('explains that the people a lesson is for cannot be chosen', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['opensFor'] });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    assert(result.kind === 'people_gone');
    expect(contentFailure(result, true)).toContain('a group or field that was removed');
  });

  it('drops what the pages kept once they are saved', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: true, data: theModules() });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    expect(result.kind).toBe('modules');
    expect(vi.mocked(revalidatePath).mock.calls.flat()).toContain(`/admin/courses/${COURSE_ID}`);
  });

  it('sends nothing that is not a list of modules', async () => {
    expect(await saveCourseModules(COURSE_ID, { modules: 'all' })).toEqual({ kind: 'conflict' });
    expect(saveModules).not.toHaveBeenCalled();
  });

  it('asks the author to check skills when a selected skill was removed', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['skillIds'] });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    assert(result.kind === 'no_such_skill');
    expect(contentFailure(result, false)).toBe(
      'A skill was removed. Check the skills and save again.',
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('names the item that the library no longer offers', async () => {
    const path = 'modules.0.items.1.libraryItemId';
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'not_in_library', path });
    const items = ['Guide', 'Old talk'].map((title) => ({ title, libraryItemId: COURSE_ID }));
    const sent = { revision: 4, modules: [{ title: 'One', items }] };
    const result = await saveCourseModules(COURSE_ID, sent);
    expect(result).toEqual({ kind: 'not_in_library', title: 'Old talk' });
    expect(notInLibrary('Old talk')).toContain('“Old talk” is no longer in the library');
  });

  it('names the lesson whose file is no longer kept', async () => {
    const paths = ['modules.0.items.1.content.fileId'];
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'not_found', paths });
    const content = { kind: 'file', fileId: COURSE_ID };
    const items = ['Guide', 'Price list'].map((title) => ({ title, content }));
    const sent = { revision: 4, modules: [{ title: 'One', items }] };
    const result = await saveCourseModules(COURSE_ID, sent);
    expect(result).toEqual({ kind: 'file_gone', title: 'Price list' });
    expect(fileGone('Price list')).toContain('“Price list”');
  });

  it('names the page that was changed since the file for it was uploaded', async () => {
    const path = 'modules.0.items.0.content.fileId';
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'page_changed', path });
    const items = [{ title: 'Price list', content: { kind: 'file', fileId: COURSE_ID } }];
    const sent = { revision: 4, modules: [{ title: 'One', items }] };
    const answer = await saveCourseModules(COURSE_ID, sent);
    expect(answer).toEqual({ kind: 'page_changed', title: 'Price list' });
    const said = contentFailure({ kind: 'page_changed', title: 'Price list' }, false);
    expect(said).toBe(`Nothing was saved. ${pageChanged('Price list')}`);
    expect(said).toContain('upload it again');
  });

  it('says that the course is gone when nothing else is named', async () => {
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'not_found' });
    const result = await saveCourseModules(COURSE_ID, { revision: 4, modules: [] });
    expect(result).toEqual({ kind: 'gone' });
  });
});

describe('saving lessons that open outside tools', () => {
  it.each([
    ['content.toolId', { content: { kind: 'lti', toolId: COURSE_ID } }],
    ['content.url', { content: { kind: 'lti', toolId: COURSE_ID, url: 'http://t.example/' } }],
    ['libraryItemId', { libraryItemId: COURSE_ID }],
  ] as const)('names the lesson whose tool was refused at %s', async (field, opens) => {
    const paths = [`modules.0.items.1.${field}`];
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'invalid', paths });
    const items = [
      { title: 'Guide', libraryItemId: COURSE_ID },
      { title: 'First call', ...opens },
    ];
    const result = await saveCourseModules(COURSE_ID, {
      revision: 4,
      modules: [{ title: 'One', items }],
    });
    expect(result).toEqual({ kind: 'tool_refused', title: 'First call' });
    expect(toolRefused('First call')).toContain('“First call”');
  });

  it('names the lesson that opens a tool while tools are off', async () => {
    const path = 'modules.0.items.0.content.toolId';
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'tools_off', path });
    const items = [{ title: 'First call', content: { kind: 'lti', toolId: COURSE_ID } }];
    const sent = { revision: 4, modules: [{ title: 'One', items }] };
    expect(await saveCourseModules(COURSE_ID, sent)).toEqual({
      kind: 'tools_off',
      title: 'First call',
    });
    expect(toolsOff('First call')).toContain('“First call”');
  });
});

describe('saving after someone else changed the course', () => {
  it.each(['modules_changed', 'published_meanwhile'] as const)(
    'passes on %s, and drops nothing',
    async (kind) => {
      vi.mocked(saveModules).mockResolvedValue({ ok: false, kind });
      const sent = { revision: 4, modules: [], wasPublished: false };
      expect(await saveCourseModules(COURSE_ID, sent)).toEqual({ kind });
      expect(saveModules).toHaveBeenCalledWith(COURSE_ID, sent);
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );
});

describe('the course a lost answer was about', () => {
  const find = async (changes: Partial<Course>) => {
    const fresh = aCourse({ title: 'Price talk', published: false, content: null, ...changes });
    vi.mocked(fetchCourses).mockResolvedValue({
      ok: true,
      data: { items: [fresh], nextCursor: null },
    });
    return findUnanswered(' Price talk ', 25 * 60 * 1000);
  };

  it('is an untouched draft of that name, made since it was sent', async () => {
    expect(await find({})).toEqual({ kind: 'found', id: COURSE_ID });
    const query = new URLSearchParams(vi.mocked(fetchCourses).mock.calls[0]?.[0]);
    expect(query.get('search')).toBe('Price talk');
    // A colleague may have made a draft of the same name at that time.
    expect(query.get('mine')).toBe('true');
  });

  it.each<[string, Partial<Course>]>([
    ['of another name', { title: 'Price talk two' }],
    ['published', { published: true }],
    ['with something in it', { content: { kind: 'scorm' } }],
    ['made of modules', { moduleCounts: { modules: 1, items: 0 } }],
    ['changed since', { updatedAt: '2026-11-02T10:05:00.000Z' }],
    [
      'from before it was sent',
      { createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' },
    ],
  ])('is not one %s', async (_what, changes) => {
    expect(await find(changes)).toEqual({ kind: 'found', id: null });
  });
});
