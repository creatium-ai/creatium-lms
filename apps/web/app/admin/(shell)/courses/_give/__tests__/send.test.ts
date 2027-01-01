// @vitest-environment node
import { GIVE_COURSES_CHANGED_SINCE } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkGiveCourses, giveCourses } from '../../../../../_api/give-courses';
import { countChoice, saveChoice } from '../send';

vi.mock('../../../../../_api/give-courses', () => ({
  checkGiveCourses: vi.fn(),
  giveCourses: vi.fn(),
}));
vi.mock('../../../../../_api/course-modules', () => ({ WAS_PUBLISHED: 'body.wasPublished' }));

const ID = '11111111-1111-4111-8111-111111111111';
const CHOICE = { userIds: [ID], courseIds: [ID] };
const SEEN = { ...CHOICE, seen: 'a'.repeat(64) };
const no = (failure: object) => ({ ok: false, ...failure }) as never;

beforeEach(() => vi.resetAllMocks());

describe('counting', () => {
  it('sends the choice and gives the count back', async () => {
    const counts = { new: 1 };
    vi.mocked(checkGiveCourses).mockResolvedValue({ ok: true, data: counts } as never);
    expect(await countChoice(CHOICE)).toEqual({ kind: 'counted', counts });
    expect(checkGiveCourses).toHaveBeenCalledExactlyOnceWith(CHOICE);
  });

  it('asks nothing for what the API would refuse', async () => {
    expect(await countChoice({ ...CHOICE, userIds: [] })).toMatchObject({ kind: 'failed' });
    expect(await saveChoice(CHOICE)).toMatchObject({ kind: 'failed' });
    expect(checkGiveCourses).not.toHaveBeenCalled();
    expect(giveCourses).not.toHaveBeenCalled();
  });
});

describe('saving', () => {
  it.each([
    [{ kind: 'conflict', paths: [GIVE_COURSES_CHANGED_SINCE] }, 'changed_since'],
    [{ kind: 'conflict' }, 'conflict'],
    [{ kind: 'invalid', paths: ['body.due.at'] }, 'past'],
    [{ kind: 'forbidden' }, 'forbidden'],
    // These can come after everything was saved.
    [{ kind: 'error', requestId: 'r1' }, 'unreachable'],
    [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
    [{ kind: 'unreadable', requestId: null }, 'unreachable'],
  ])('reads %o as %s', async (failure, kind) => {
    vi.mocked(giveCourses).mockResolvedValue(no(failure));
    expect((await saveChoice(SEEN)).kind).toBe(kind);
  });
});
