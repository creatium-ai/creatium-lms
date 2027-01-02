import type { CourseEntries } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import { fetchCourseEntries } from '../../../../../_api/course-entries';
import { abilitiesOf } from '../../_course/abilities';
import type { ModulesView } from '../../_modules/load';
import { loadEntries } from '../load';

vi.mock('server-only', () => ({}));
vi.mock('../../../../../_api/course-entries', () => ({ fetchCourseEntries: vi.fn() }));

const ADMIN = abilitiesOf(['courses.manage', 'progress.read']);
const ID = '6e6e6e6e-0000-4000-8000-000000000001';
const DAY = '2026-12-14T09:00:00.000Z';
const NONE: CourseEntries = { items: [], nextCursor: null, canChange: true };
const SOME: CourseEntries = {
  items: [
    {
      id: ID,
      person: null,
      answers: [],
      addedAt: DAY,
      changedAt: DAY,
      lesson: { id: ID, title: 'Plants' },
    },
  ],
  nextCursor: null,
  canChange: true,
};

function withCollection(): ModulesView {
  const modules = theModules();
  const [first, ...rest] = modules.modules;
  const content = {
    kind: 'collection' as const,
    fields: [{ id: ID, label: 'Plant', type: 'short_text' as const, required: true }],
    seenBy: 'everyone' as const,
    approval: true,
    entriesNeeded: 1,
  };
  const item = { id: ID, title: 'Plants', description: null, content, started: false };
  return {
    kind: 'modules',
    modules: { ...modules, modules: [{ ...first!, items: [item] }, ...rest] },
  };
}

beforeEach(() => void vi.mocked(fetchCourseEntries).mockReset());

describe('the entries that a course page shows first', () => {
  it('are not asked for where the course has no collection', async () => {
    const view: ModulesView = { kind: 'modules', modules: theModules() };
    expect(await loadEntries(COURSE_ID, view, ADMIN)).toBeUndefined();
    expect(fetchCourseEntries).not.toHaveBeenCalled();
  });

  it.each([[['courses.manage']], [['progress.read']]])(
    'are neither asked for nor shown with %j alone',
    async (permissions) => {
      const abilities = abilitiesOf(permissions);
      expect(await loadEntries(COURSE_ID, withCollection(), abilities)).toBeUndefined();
      expect(fetchCourseEntries).not.toHaveBeenCalled();
    },
  );

  it('are those that wait, when there are any', async () => {
    vi.mocked(fetchCourseEntries).mockResolvedValue({ ok: true, data: SOME });
    const found = await loadEntries(COURSE_ID, withCollection(), ADMIN);
    expect(found).toEqual({ show: 'waiting', page: SOME });
  });

  it('are those in the list when nothing waits', async () => {
    vi.mocked(fetchCourseEntries)
      .mockResolvedValueOnce({ ok: true, data: NONE })
      .mockResolvedValueOnce({ ok: true, data: SOME });
    const found = await loadEntries(COURSE_ID, withCollection(), ADMIN);
    expect(found).toEqual({ show: 'shown', page: SOME });
  });

  it('say that they could not be read', async () => {
    vi.mocked(fetchCourseEntries).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
    const found = await loadEntries(COURSE_ID, withCollection(), ADMIN);
    expect(found).toEqual({ show: 'shown', page: null });
  });
});
