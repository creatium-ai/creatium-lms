// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import { saveModules } from '../../../../../_api/course-modules';
import { notInLibrary, toolRefused, toolsOff } from '../../_copy/reasons';
import { saveCourseModules } from '../modules';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/course-modules', () => ({
  fetchModules: vi.fn(),
  saveModules: vi.fn(),
}));

const NOW = '2026-11-02T10:20:00.000Z';
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date(NOW) });
});
afterEach(() => vi.useRealTimers());

describe('saving the modules', () => {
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

  it('names the item that the library no longer offers', async () => {
    const path = 'modules.0.items.1.libraryItemId';
    vi.mocked(saveModules).mockResolvedValue({ ok: false, kind: 'not_in_library', path });
    const items = ['Guide', 'Old talk'].map((title) => ({ title, libraryItemId: COURSE_ID }));
    const sent = { revision: 4, modules: [{ title: 'One', items }] };
    const result = await saveCourseModules(COURSE_ID, sent);
    expect(result).toEqual({ kind: 'not_in_library', title: 'Old talk' });
    expect(notInLibrary('Old talk')).toContain('“Old talk” is no longer in the library');
  });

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
