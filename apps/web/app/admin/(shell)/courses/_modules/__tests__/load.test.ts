import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import { fetchModules, type ModulesResult } from '../../../../../_api/course-modules';
import { loadModules } from '../load';

vi.mock('../../../../../_api/course-modules', async (original) => ({
  ...(await original<object>()),
  fetchModules: vi.fn(),
}));

const NEVER_DIVIDED = { id: COURSE_ID };
const DIVIDED = { id: COURSE_ID, moduleCounts: { modules: 1, items: 1 } };
const NOT_THERE = { ok: false, kind: 'not_found' } as const;
const answers = (result: ModulesResult) => vi.mocked(fetchModules).mockResolvedValue(result);

beforeEach(() => vi.mocked(fetchModules).mockReset());

describe('what a course is made of', () => {
  it.each([NEVER_DIVIDED, DIVIDED])('is what was read of it', async (course) => {
    const modules = theModules();
    answers({ ok: true, data: modules });
    expect(await loadModules(course)).toEqual({ kind: 'modules', modules });
  });

  it.each([NEVER_DIVIDED, DIVIDED])('is a problem when it could not be read', async (course) => {
    answers({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await loadModules(course)).toEqual({
      kind: 'problem',
      problem: { kind: 'unavailable', reason: 'network' },
    });
    answers({ ok: false, kind: 'error', requestId: 'req-1' });
    expect(await loadModules(course)).toMatchObject({ kind: 'problem' });
  });

  it('is the course itself for an older LMS without modules, unless it was divided', async () => {
    answers(NOT_THERE);
    expect(await loadModules(NEVER_DIVIDED)).toEqual({ kind: 'whole' });
    expect(await loadModules(DIVIDED)).toMatchObject({ kind: 'problem' });
  });
});
