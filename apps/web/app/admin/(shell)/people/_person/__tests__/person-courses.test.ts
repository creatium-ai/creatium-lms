// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { PERSON_ID } from '../../../../../../test/people';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadPersonCourses } from '../person-courses';

vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const answer = (result: object) => vi.mocked(callAdminApi).mockResolvedValue(result as never);
const course = (id: string) => ({ id, title: `Course ${id}`, published: true });
const NEW = { course: course('a'), attempt: null, completedAt: null, removedAt: null };
const BEGUN = { ...NEW, course: course('b'), attempt: { progress: 0.4 } };
const DONE = { ...BEGUN, course: course('c'), completedAt: '2026-12-01T10:00:00.000Z' };
const TAKEN_AWAY = { ...NEW, course: course('d'), removedAt: '2026-12-02T10:00:00.000Z' };
const load = (viewer = personWith('admin'), id: unknown = PERSON_ID) =>
  loadPersonCourses(viewer, id);

beforeEach(() => vi.mocked(callAdminApi).mockReset());

describe('the courses of a person', () => {
  it('are those they have now, with how far they are', async () => {
    answer({ ok: true, data: { items: [NEW, BEGUN, DONE, TAKEN_AWAY], nextCursor: null } });
    expect(await load()).toEqual({
      kind: 'given',
      courses: [
        { id: 'a', title: 'Course a', state: 'not_started', share: 0 },
        { id: 'b', title: 'Course b', state: 'in_progress', share: 0.4 },
        { id: 'c', title: 'Course c', state: 'completed', share: 1 },
      ],
      more: false,
    });
  });

  it('are not asked for by a viewer who may not see progress, or for an address that is no person\u2019s', async () => {
    expect(await load({ ...personWith(), permissions: [] })).toBeNull();
    expect(await load(personWith('admin'), 'not-an-id')).toBeNull();
    expect(callAdminApi).not.toHaveBeenCalled();
  });

  it('are left out when the API keeps them back', async () => {
    answer({ ok: false, kind: 'forbidden' });
    expect(await load()).toBeNull();
  });

  it('are a problem to say, not a reason to lose the page, when they cannot be read', async () => {
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await load()).toEqual({ kind: 'problem' });
  });
});
