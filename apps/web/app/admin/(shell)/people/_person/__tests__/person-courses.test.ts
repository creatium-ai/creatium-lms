// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { PERSON_ID } from '../../../../../../test/people';
import { aScore } from '../../../../../../test/scores';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadPersonCourses } from '../person-courses';

vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const answer = (result: object) => vi.mocked(callAdminApi).mockResolvedValue(result as never);
const NO_COVER = { coverPhoto: null, coverVersion: null };
const course = (id: string) => ({ id, title: `Course ${id}`, published: true, ...NO_COVER });
const LIVE = { ...NO_COVER, draft: false };
const NOTHING = { attempt: null, completedAt: null, removedAt: null, scores: [] };
const NEW = { course: course('a'), ...NOTHING };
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
        { id: 'a', title: 'Course a', ...LIVE, state: 'not_started', share: 0, scores: [] },
        { id: 'b', title: 'Course b', ...LIVE, state: 'in_progress', share: 0.4, scores: [] },
        { id: 'c', title: 'Course c', ...LIVE, state: 'completed', share: 1, scores: [] },
      ],
      more: false,
    });
  });

  it('say which are taken again for a new certificate', async () => {
    const again = { ...DONE, renewing: true };
    answer({ ok: true, data: { items: [again, DONE], nextCursor: null } });
    const view = await load();
    expect(view).toMatchObject({ courses: [{ state: 'completed', renewing: true }, {}] });
    expect(view?.kind === 'given' && view.courses[1]?.renewing).toBeUndefined();
  });

  it('say which are not published now', async () => {
    const hidden = { ...DONE, course: { ...course('e'), published: false } };
    answer({ ok: true, data: { items: [hidden, NEW], nextCursor: null } });
    expect(await load()).toMatchObject({ courses: [{ draft: true }, { draft: false }] });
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

it('gives the scores of a course as they are read', async () => {
  const tried = { ...BEGUN, scores: [aScore({ raw: 17, final: false })] };
  answer({ ok: true, data: { items: [tried], nextCursor: null } });
  expect(await load()).toMatchObject({ courses: [{ scores: [{ amount: '17 points' }] }] });
});

describe('a person whose newest courses were all taken away', () => {
  it('still has the older one', async () => {
    const removed = Array.from({ length: 50 }, (_, at) => ({
      ...TAKEN_AWAY,
      course: course(`removed-${at}`),
    }));
    vi.mocked(callAdminApi)
      .mockResolvedValueOnce({ ok: true, data: { items: removed, nextCursor: 'more' } } as never)
      .mockResolvedValueOnce({ ok: true, data: { items: [BEGUN], nextCursor: null } } as never);
    expect(await load()).toMatchObject({ kind: 'given', courses: [{ id: 'b' }] });
    expect(vi.mocked(callAdminApi).mock.calls[1]?.[0].path).toMatch(/limit=50&cursor=more$/);
  });

  it('is not said to have none when the reading stops before the end', async () => {
    answer({ ok: true, data: { items: [TAKEN_AWAY], nextCursor: 'more' } });
    expect(await load()).toEqual({ kind: 'given', courses: [], more: true });
    expect(callAdminApi).toHaveBeenCalledTimes(10);
  });

  it('is not said to have none when a later page cannot be read', async () => {
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    vi.mocked(callAdminApi).mockResolvedValueOnce({
      ok: true,
      data: { items: [TAKEN_AWAY], nextCursor: 'more' },
    } as never);
    expect(await load()).toEqual({ kind: 'problem' });
  });
});

describe('a later page after some current courses', () => {
  beforeEach(() => {
    vi.mocked(callAdminApi).mockResolvedValueOnce({
      ok: true,
      data: { items: [BEGUN, TAKEN_AWAY], nextCursor: 'older' },
    } as never);
  });

  it('keeps the current rows and reports an interruption when the next request fails', async () => {
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await load()).toMatchObject({
      kind: 'given',
      courses: [{ id: 'b' }],
      more: true,
      interrupted: true,
    });
  });

  it.each(['not_found', 'forbidden'])('still omits the section after %s', async (kind) => {
    answer({ ok: false, kind });
    expect(await load()).toBeNull();
  });
});
